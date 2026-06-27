/**
 * index.js — ClinicBot Cron Server
 *
 * Rebuilt from zenvik-gym-server's src/index.js. Implements exactly the
 * 3 HTTP endpoints the ClinicBot frontend calls (see lib/hooks.ts and
 * BACKEND_CONTRACT.md section 4) plus manual /trigger/* endpoints for
 * testing each cron job without waiting for its schedule.
 *
 * Dropped from the original:
 *   - /diet/assigned — gym/diet-plan specific, no ClinicBot equivalent.
 *   - The patient-push-notification path inside /member/welcome — there
 *     is no patient login, so there is no patient device to push to.
 *     The push call here only ever targets clinic STAFF.
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const {
  startAllCrons,
  runAppointmentReminders24h,
  runAppointmentReminders2h,
  runSubscriptionReminders,
  runScheduledCampaigns,
  runReviewRequests,
  runReactivationTriggers,
  runRecallReminders,
  runChronicCareFollowUps,
} = require('./src/cron');
const supabase = require('./src/supabase');
const { insertStaffNotification, getClinicWhatsAppConfig } = require('./src/notifications');
const { sendPushToClinic } = require('./src/push');

const app = express();
app.use(cors({ origin: '*' }));
app.use(express.json());

const PORT = process.env.PORT || 3001;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function formatPhone(phone) {
  let e164 = String(phone).replace(/[\s\-()]/g, '');
  if (!e164.startsWith('+')) e164 = '+91' + e164.replace(/^0/, '');
  return e164.replace('+', '');
}

// ── Health check ────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'ClinicBot Cron Server',
    timestamp: new Date().toISOString(),
    timezone: 'Asia/Kolkata',
    jobs: [
      'appointment_reminders_24h', 'appointment_reminders_2h', 'subscription_reminders',
      'review_requests', 'reactivation_triggers', 'recall_reminders',
      'chronic_care_followups', 'scheduled_campaigns',
    ],
    endpoints: ['/send-message', '/broadcast', '/patient/welcome'],
  });
});

// ── Manual trigger endpoints (for testing — mirrors GymApp's pattern) ───
app.post('/trigger/appointment-reminders-24h', async (req, res) => {
  res.json({ message: 'Triggered — check logs' });
  const { data: clinics } = await supabase.from('clinics').select('id');
  runAppointmentReminders24h((clinics || []).map(c => c.id));
});
app.post('/trigger/appointment-reminders-2h', async (req, res) => {
  res.json({ message: 'Triggered — check logs' });
  const { data: clinics } = await supabase.from('clinics').select('id');
  runAppointmentReminders2h((clinics || []).map(c => c.id));
});
app.post('/trigger/subscription-reminders', async (req, res) => {
  res.json({ message: 'Triggered — check logs' });
  const { data: clinics } = await supabase.from('clinics').select('id');
  runSubscriptionReminders((clinics || []).map(c => c.id));
});
app.post('/trigger/review-requests', async (req, res) => { res.json({ message: 'Triggered — check logs' }); runReviewRequests(); });
app.post('/trigger/reactivation', async (req, res) => { res.json({ message: 'Triggered — check logs' }); runReactivationTriggers(); });
app.post('/trigger/recall', async (req, res) => { res.json({ message: 'Triggered — check logs' }); runRecallReminders(); });
app.post('/trigger/chronic-care', async (req, res) => { res.json({ message: 'Triggered — check logs' }); runChronicCareFollowUps(); });
app.post('/trigger/campaigns', async (req, res) => { res.json({ message: 'Triggered — check logs' }); runScheduledCampaigns(); });

/**
 * POST /patient/welcome
 * Called once when a new patient is created in the app.
 * Body: { patient_id, clinic_id }
 */
app.post('/patient/welcome', async (req, res) => {
  const { patient_id, clinic_id } = req.body;
  if (!patient_id || !clinic_id) {
    return res.status(400).json({ error: 'patient_id and clinic_id are required' });
  }
  res.json({ message: 'Welcome message triggered' });

  try {
    const { data: patient } = await supabase.from('patients').select('id, name, phone').eq('id', patient_id).single();
    if (!patient?.phone) { console.warn(`⚠️ No phone for patient ${patient_id}`); return; }

    const clinic = await getClinicWhatsAppConfig(clinic_id);
    if (!clinic) return; // already logged inside getClinicWhatsAppConfig if missing creds

    const welcomeMsg = clinic.auto_reply_message
      || `Welcome to ${clinic.name}, ${patient.name}! 🎉\n\nWe're glad to have you with us. If you have any questions, just reply to this message anytime.`;

    const r = await fetch(`https://graph.facebook.com/v19.0/${clinic.whatsapp_phone_id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clinic.whatsapp_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: formatPhone(patient.phone),
        type: 'text',
        text: { body: welcomeMsg },
      }),
    });

    if (r.ok) {
      console.log(`✅ Welcome message sent to ${patient.name}`);
    } else {
      const d = await r.json();
      console.error('❌ Welcome message failed:', JSON.stringify(d.error));
    }

    await insertStaffNotification(clinic_id, `🎉 New Patient — ${patient.name}`, `${patient.name} has been added and welcomed.`, 'general');
  } catch (err) {
    console.error('Welcome message error:', err.message);
  }
});

/**
 * POST /send-message
 * Free-form WhatsApp send — only works if the recipient has messaged
 * this clinic's number within the last 24 hours.
 * Body: { phone, message, clinic_id }
 */
app.post('/send-message', async (req, res) => {
  const { phone, message, clinic_id } = req.body;
  if (!phone || !message || !clinic_id) {
    return res.status(400).json({ error: 'phone, message and clinic_id are required' });
  }

  try {
    const clinic = await getClinicWhatsAppConfig(clinic_id);
    if (!clinic) {
      return res.status(404).json({ error: 'Clinic WhatsApp not configured. Set up WhatsApp credentials before sending messages.' });
    }

    const r = await fetch(`https://graph.facebook.com/v19.0/${clinic.whatsapp_phone_id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clinic.whatsapp_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: formatPhone(phone),
        type: 'text',
        text: { body: message },
      }),
    });

    const d = await r.json();
    if (!r.ok) {
      const metaMsg = d.error?.message || 'Failed to send';
      const metaCode = d.error?.code;
      console.error('Send message error:', metaCode, metaMsg);
      const isWindowError = metaCode === 131047 || metaCode === 470 || /24.?hour|re-?engagement|outside.*window/i.test(metaMsg);
      return res.status(400).json({
        error: isWindowError
          ? 'This person has not messaged you in the last 24 hours, so WhatsApp blocks free-form replies. Ask them to send any message first.'
          : metaMsg,
        meta_code: metaCode,
      });
    }

    const tenDigit = phone.replace(/\D/g, '').slice(-10);
    try {
      await supabase.from('direct_messages').insert({ clinic_id, to_phone: tenDigit, message, direction: 'outbound' });
    } catch (e) {
      console.warn('direct_messages insert failed:', e.message);
    }

    console.log(`✅ Message sent to ${phone}`);
    res.json({ success: true, message_id: d.messages?.[0]?.id });
  } catch (err) {
    console.error('send-message error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /broadcast
 * Sends a message to multiple recipients using an APPROVED Meta template
 * (set via CLINICBOT_BROADCAST_TEMPLATE_NAME) — required because a
 * broadcast goes to patients regardless of whether they've messaged
 * recently, so it must work outside the 24h free-form window.
 *
 * {{1}} = recipient's OWN name, {{2}} = the campaign message,
 * {{3}} = clinic name — mirrors GymApp's gym_broadcast template shape so
 * the same template structure can be re-approved for ClinicBot under a
 * new name if needed, rather than designing a new parameter layout.
 *
 * Body: { clinic_id, message, recipients: { name, phone }[] }
 */
app.post('/broadcast', async (req, res) => {
  const { clinic_id, message, recipients } = req.body;
  if (!clinic_id || !message || !recipients?.length) {
    return res.status(400).json({ error: 'clinic_id, message and recipients are required' });
  }

  const templateName = process.env.CLINICBOT_BROADCAST_TEMPLATE_NAME;
  if (!templateName) {
    return res.status(500).json({ error: 'CLINICBOT_BROADCAST_TEMPLATE_NAME is not configured on the server. An approved Meta template is required for broadcasts.' });
  }

  try {
    const clinic = await getClinicWhatsAppConfig(clinic_id);
    if (!clinic) {
      return res.status(404).json({ error: 'Clinic WhatsApp not configured' });
    }

    let sent = 0;
    let failed = 0;
    const failures = [];
    const BROADCAST_DELAY_MS = 250;

    for (let i = 0; i < recipients.length; i++) {
      const recipient = recipients[i];
      const name = recipient?.name;
      const phone = recipient?.phone;
      if (!phone) { failed++; continue; }

      try {
        const r = await fetch(`https://graph.facebook.com/v19.0/${clinic.whatsapp_phone_id}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${clinic.whatsapp_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: formatPhone(phone),
            type: 'template',
            template: {
              name: templateName,
              language: { code: 'en' },
              components: [{
                type: 'body',
                parameters: [
                  { type: 'text', text: name || 'Patient' }, // {{1}} THIS recipient's own name
                  { type: 'text', text: message },            // {{2}} broadcast message
                  { type: 'text', text: clinic.name },         // {{3}} clinic name
                ],
              }],
            },
          }),
        });

        if (r.ok) {
          sent++;
        } else {
          const d = await r.json();
          const metaMsg = d.error?.message || 'unknown error';
          console.error(`❌ Broadcast failed to ${phone} (${name}): ${metaMsg}`);
          failed++;
          failures.push({ phone, name, error: metaMsg });
        }
      } catch (e) {
        console.error(`❌ Broadcast error to ${phone} (${name}):`, e.message);
        failed++;
        failures.push({ phone, name, error: e.message });
      }

      if (i < recipients.length - 1) await sleep(BROADCAST_DELAY_MS);
    }

    console.log(`✅ Broadcast: ${sent} sent, ${failed} failed`);
    res.json({ success: true, sent, failed, total: recipients.length, failures });
  } catch (err) {
    console.error('Broadcast error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 ClinicBot Cron Server running on port ${PORT}`);
  startAllCrons();
});
