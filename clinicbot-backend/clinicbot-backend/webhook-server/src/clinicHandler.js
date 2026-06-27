/**
 * clinicHandler.js
 * Handles all incoming WhatsApp/Instagram messages for clinic numbers.
 * This is the rebuilt version of GymApp's gymHandler.js — the pipeline
 * mechanics (stages, 2hr silence rule, handoff detection) are unchanged,
 * because patient-enquiries.tsx on the frontend already expects exactly
 * this state machine. What's rebuilt: entity names (patient not member,
 * clinic not gym, enquiry not lead), the system prompts are clinic-type-
 * aware (see prompts.js), and the "Lead Management module" gate on new
 * contacts is REMOVED — per the product spec, the enquiry pipeline is a
 * core feature for every clinic type, never a paid add-on.
 *
 * Flow:
 *   Incoming message
 *     → Is existing patient?  → Answer query using clinic knowledge base
 *     → Is existing enquiry?  → Continue AI pipeline conversation
 *     → New number?           → Create enquiry, start AI pipeline
 *
 * Pipeline stages (auto):   new → ai_chatting → interested → handoff
 * Pipeline stages (manual): handoff → visit_scheduled → visited → converted → lost
 *
 * Handoff: AI detects intent to visit/speak to staff → notifies clinic
 *          staff via in-app notification + WhatsApp alert to the
 *          clinic's own owner_phone.
 *
 * 2hr silence rule: If staff replied within 2hrs AND enquiry is in an AI
 *          stage → AI stays silent (avoids the AI talking over a human).
 * Manual stage rule: If enquiry is in handoff+ stage → AI never responds,
 *          just saves the message and notifies staff.
 */

const Groq = require('groq-sdk');
const supabase = require('./supabase');
const { insertStaffNotification, getClinicWhatsAppConfig } = require('./notifications');
const { buildClinicSystemPrompt, buildPatientSystemPrompt } = require('./prompts');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// ── Send WhatsApp message (free-form — only valid within the 24h window) ──
async function sendWhatsAppMessage(phoneId, token, to, message) {
  const r = await fetch(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: String(to).replace(/\D/g, ''),
      type: 'text',
      text: { body: message },
    }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || 'WA send failed');
  return d;
}

// ── Helpers ────────────────────────────────────────────────────────────────
function normalizePhone(phone) {
  let p = String(phone).replace(/[^0-9]/g, '');
  if (p.length === 10) p = '91' + p;
  if (p.startsWith('0')) p = '91' + p.slice(1);
  return p;
}

async function sendClinicWA(clinic, to, message) {
  if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token) {
    console.warn(`⚠️ No WhatsApp credentials for clinic ${clinic?.name} — cannot send`);
    return;
  }
  const formatted = normalizePhone(to);
  await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatted, message);
}

async function saveConversation(enquiryId, clinicId, role, message) {
  const { error } = await supabase.from('enquiry_conversations').insert({
    enquiry_id: enquiryId,
    clinic_id: clinicId,
    role,
    message,
  });
  if (error) console.error('Conversation save error:', error.message);
}

async function getConversationHistory(enquiryId, limit = 10) {
  const { data } = await supabase
    .from('enquiry_conversations')
    .select('role, message')
    .eq('enquiry_id', enquiryId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data || []).reverse();
}

async function getClinicKnowledge(clinicId) {
  const { data } = await supabase
    .from('clinic_knowledge_base')
    .select('*')
    .eq('clinic_id', clinicId)
    .single();
  return data || null;
}

async function getClinicAutomationConfig(clinicId) {
  const { data } = await supabase
    .from('clinic_automation_config')
    .select('*')
    .eq('clinic_id', clinicId)
    .single();
  return data || null;
}

function shouldHandoff(message, config) {
  const defaultKeywords = [
    'price', 'pricing', 'fees', 'cost', 'want to book', 'visit', 'come in',
    'talk to someone', 'doctor', 'reception', 'call me', 'speak to', 'appointment',
  ];
  const keywords = config?.handoff_keywords || defaultKeywords;
  const lower = message.toLowerCase();
  return keywords.some(k => lower.includes(String(k).toLowerCase()));
}

async function detectInterest(message) {
  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.1-8b-instant',
      max_tokens: 5,
      messages: [
        {
          role: 'system',
          content: 'Reply only "yes" or "no". Is the person showing genuine interest in booking an appointment or treatment (asking about fees, timings, availability, or expressing intent to visit)?',
        },
        { role: 'user', content: message },
      ],
    });
    return completion.choices[0].message.content.toLowerCase().includes('yes');
  } catch {
    return false;
  }
}

async function generateEnquiryReply(message, conversationHistory, systemPrompt) {
  try {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...conversationHistory.map(c => ({
        role: c.role === 'ai' ? 'assistant' : 'user',
        content: c.message,
      })),
      { role: 'user', content: message },
    ];
    const completion = await groq.chat.completions.create({
      model: 'llama-3.1-8b-instant',
      max_tokens: 250,
      temperature: 0.7,
      messages,
    });
    return completion.choices[0].message.content;
  } catch (err) {
    console.error('Groq enquiry reply error:', err.message);
    return null;
  }
}

async function generatePatientReply(message, systemPrompt) {
  try {
    const completion = await groq.chat.completions.create({
      model: 'llama-3.1-8b-instant',
      max_tokens: 200,
      temperature: 0.6,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: message },
      ],
    });
    return completion.choices[0].message.content;
  } catch (err) {
    console.error('Groq patient reply error:', err.message);
    return null;
  }
}

// ── Stage constants (identical to patient-enquiries.tsx on the frontend) ──
const AI_STAGES = ['new', 'ai_chatting', 'interested'];
const MANUAL_STAGES = ['handoff', 'visit_scheduled', 'visited', 'converted', 'lost'];
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

// ── Main handler ────────────────────────────────────────────────────────────
async function handleClinicMessage(from, text, name, clinicHandler, source = 'whatsapp') {
  const { clinicId } = clinicHandler;

  try {
    const [clinicRow, knowledge, automationConfig] = await Promise.all([
      supabase
        .from('clinics')
        .select('id, name, clinic_type, whatsapp_phone_id, whatsapp_token, whatsapp_number, owner_phone')
        .eq('id', clinicId)
        .single()
        .then(r => r.data),
      getClinicKnowledge(clinicId),
      getClinicAutomationConfig(clinicId),
    ]);

    if (!clinicRow) {
      console.warn(`⚠️ Clinic not found: ${clinicId}`);
      return;
    }

    if (source === 'whatsapp' && automationConfig?.whatsapp_automation_enabled === false) {
      console.log(`ℹ️ WhatsApp automation disabled for clinic ${clinicRow.name}`);
      return;
    }
    if (source === 'instagram' && automationConfig?.instagram_automation_enabled === false) {
      console.log(`ℹ️ Instagram automation disabled for clinic ${clinicRow.name}`);
      return;
    }

    const normalizedFrom = normalizePhone(from);
    const tenDigit = normalizedFrom.length === 12 ? normalizedFrom.slice(2) : normalizedFrom;
    const phoneFilter = `phone.eq.${normalizedFrom},phone.eq.${tenDigit},phone.eq.${from}`;

    // ── 1. Check if existing patient ──────────────────────────────────────
    if (automationConfig?.patient_query_enabled !== false) {
      const { data: patient } = await supabase
        .from('patients')
        .select('id, name, phone')
        .eq('clinic_id', clinicId)
        .or(phoneFilter)
        .maybeSingle();

      if (patient) {
        console.log(`👤 Existing patient: ${patient.name} (${clinicRow.name})`);
        const patientPrompt = buildPatientSystemPrompt(clinicRow, knowledge, patient);
        const reply = await generatePatientReply(text, patientPrompt)
          || `Hi ${patient.name}! 👋 For any queries, please contact our clinic team directly.`;
        await sendClinicWA(clinicRow, from, reply);
        console.log(`✅ Patient reply sent to ${patient.name}`);
        return;
      }
    }

    // ── 2. Check if existing enquiry ──────────────────────────────────────
    if (automationConfig?.enquiry_pipeline_enabled !== false) {
      const { data: existingEnquiry } = await supabase
        .from('patient_enquiries')
        .select('id, name, status, phone, owner_last_replied_at')
        .eq('clinic_id', clinicId)
        .or(phoneFilter)
        .not('status', 'in', '("converted","lost")')
        .maybeSingle();

      if (existingEnquiry) {
        console.log(`🔄 Existing enquiry: ${existingEnquiry.name} — stage: ${existingEnquiry.status}`);

        // ── MANUAL STAGE: AI never responds, just saves + notifies staff ──
        if (MANUAL_STAGES.includes(existingEnquiry.status)) {
          console.log(`👤 Enquiry in manual stage (${existingEnquiry.status}) — AI not responding`);
          await saveConversation(existingEnquiry.id, clinicId, 'lead', text);
          await insertStaffNotification(
            clinicId,
            `💬 New message from ${existingEnquiry.name}`,
            `"${text.slice(0, 100)}"`,
            'enquiry'
          );
          return;
        }

        // ── 2HR SILENCE RULE: Staff replied recently → AI stays silent ───
        if (existingEnquiry.owner_last_replied_at) {
          const staffRepliedAt = new Date(existingEnquiry.owner_last_replied_at).getTime();
          const timeSinceStaffReply = Date.now() - staffRepliedAt;
          if (timeSinceStaffReply < TWO_HOURS_MS && AI_STAGES.includes(existingEnquiry.status)) {
            console.log(`🤫 Staff replied ${Math.round(timeSinceStaffReply / 60000)}min ago — AI staying silent for ${existingEnquiry.name}`);
            await saveConversation(existingEnquiry.id, clinicId, 'lead', text);
            return;
          }
        }

        // ── AI STAGE: Continue conversation ───────────────────────────────
        const history = await getConversationHistory(existingEnquiry.id);
        const systemPrompt = buildClinicSystemPrompt(clinicRow, knowledge);
        const aiReply = await generateEnquiryReply(text, history, systemPrompt)
          || `Hi! Thanks for your message. Our team will get back to you shortly. 😊`;

        await saveConversation(existingEnquiry.id, clinicId, 'lead', text);
        await saveConversation(existingEnquiry.id, clinicId, 'ai', aiReply);
        await sendClinicWA(clinicRow, from, aiReply);

        // Detect pipeline advancement
        const isHandoff = shouldHandoff(text, automationConfig);
        const isInterested = !isHandoff && await detectInterest(text);

        if (isHandoff && existingEnquiry.status !== 'handoff') {
          await supabase.from('patient_enquiries').update({ status: 'handoff' }).eq('id', existingEnquiry.id);
          console.log(`🔔 Enquiry ${existingEnquiry.name} → handoff`);

          await insertStaffNotification(
            clinicId,
            `🔔 Enquiry Ready — ${existingEnquiry.name}`,
            `${existingEnquiry.name} is interested and ready to speak with you. Message: "${text.slice(0, 80)}"`,
            'handoff'
          );

          const ownerPhone = clinicRow.owner_phone;
          if (ownerPhone) {
            const ownerMsg = `🔔 *Enquiry Handoff — ${clinicRow.name}*\n\n👤 *${existingEnquiry.name}*\n📱 +${normalizedFrom}\n💬 "${text.slice(0, 100)}"\n\n✅ AI has handed off — this enquiry is ready for a human reply!`;
            await sendClinicWA(clinicRow, ownerPhone, ownerMsg).catch(e => console.error('Owner WA alert failed:', e.message));
          }
        } else if (isInterested && existingEnquiry.status === 'ai_chatting') {
          await supabase.from('patient_enquiries').update({ status: 'interested' }).eq('id', existingEnquiry.id);
          console.log(`⭐ Enquiry ${existingEnquiry.name} → interested`);
        } else if (existingEnquiry.status === 'new') {
          await supabase.from('patient_enquiries').update({ status: 'ai_chatting' }).eq('id', existingEnquiry.id);
          console.log(`💬 Enquiry ${existingEnquiry.name} → ai_chatting`);
        }

        return;
      }

      // ── 3. Brand new contact — NO module gate (core feature, always on) ──
      console.log(`🆕 New contact from ${from} (${clinicRow.name})`);

      const systemPrompt = buildClinicSystemPrompt(clinicRow, knowledge);
      const aiReply = await generateEnquiryReply(text, [], systemPrompt)
        || `Hi! 👋 Welcome to *${clinicRow.name}*! How can we help you today?`;

      const { data: newEnquiry, error: enquiryError } = await supabase
        .from('patient_enquiries')
        .insert({
          clinic_id: clinicId,
          name: name || 'Unknown',
          phone: tenDigit,
          source,
          status: 'ai_chatting',
          goal: text.slice(0, 200),
        })
        .select()
        .single();

      if (enquiryError) {
        console.error('Enquiry insert error:', enquiryError.message);
        await sendClinicWA(clinicRow, from, aiReply);
        return;
      }

      await saveConversation(newEnquiry.id, clinicId, 'lead', text);
      await saveConversation(newEnquiry.id, clinicId, 'ai', aiReply);
      await sendClinicWA(clinicRow, from, aiReply);

      await insertStaffNotification(
        clinicId,
        `🆕 New Enquiry — ${name || 'Unknown'}`,
        `${name || 'Someone'} messaged via ${source}: "${text.slice(0, 80)}"`,
        'enquiry'
      );

      console.log(`✅ New enquiry created and AI reply sent: ${name}`);
    }
  } catch (err) {
    console.error(`❌ handleClinicMessage error (clinic: ${clinicId}):`, err.message);
  }
}

async function handleClinicInstagram(senderId, text, clinicId) {
  const fakeHandler = { clinicId };
  await handleClinicMessage(senderId, text, 'Instagram User', fakeHandler, 'instagram');
}

module.exports = { handleClinicMessage, handleClinicInstagram };
