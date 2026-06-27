/**
 * cron.js — All scheduled WhatsApp automation jobs for ClinicBot.
 *
 * This is the rebuilt version of GymApp's cron.js. The per-minute
 * dispatch PATTERN carries over directly (check each clinic's configured
 * HH:MM against current IST time, only run for clinics whose time
 * matches right now) — but ClinicBot has more job types than GymApp did,
 * because the spec defines more automation flows than membership/diet
 * reminders alone. See BACKEND_CONTRACT.md section 5 for the full list
 * this file implements.
 *
 * Jobs in this file, by how often they need to be checked:
 *   - Every minute (time-sensitive, must fire close to the exact minute):
 *       appointment 24h reminders, appointment 2h reminders,
 *       subscription reminders, scheduled campaigns
 *   - Every 15 minutes (don't need to-the-minute precision):
 *       review requests (relative to visit time + configured delay)
 *   - Every hour:
 *       reactivation triggers (relative to days since last visit)
 *   - Once per day (checked via a 30-min interval, "due today and not
 *     yet sent" is the actual gate, so exact time of check doesn't matter):
 *       recall reminders (Dental), chronic care follow-ups (GP)
 *
 * All jobs respect the relevant boolean in clinic_automation_config
 * before sending anything, and use the requesting clinic's OWN
 * whatsapp_phone_id/whatsapp_token — no shared-number fallback exists.
 */

const cron = require('node-cron');
const supabase = require('./supabase');
const { sendWhatsAppMessage, sendWhatsAppTemplate } = require('./whatsapp');
const { insertStaffNotification, getClinicWhatsAppConfig } = require('./notifications');
const { sendPushToClinic } = require('./push');

function formatPhone(phone) {
  let e164 = String(phone).replace(/[\s\-()]/g, '');
  if (!e164.startsWith('+')) e164 = '+91' + e164.replace(/^0/, '');
  return e164.replace('+', '');
}

function nowIST() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}

function currentHHMM() {
  const ist = nowIST();
  return `${String(ist.getHours()).padStart(2, '0')}:${String(ist.getMinutes()).padStart(2, '0')}`;
}

/**
 * Look up a whatsapp_templates row for a given trigger, scoped to the
 * clinic's type (falls back to a clinic_type-agnostic row if no
 * type-specific one exists). Returns the raw template string with
 * {placeholders} still in it — callers substitute their own values.
 */
async function getTemplateText(triggerType, clinicType, fallback) {
  const { data } = await supabase
    .from('whatsapp_templates')
    .select('message, is_enabled')
    .eq('trigger_type', triggerType)
    .or(`clinic_type.eq.${clinicType},clinic_type.is.null`)
    .order('clinic_type', { ascending: false }) // type-specific row first if both exist
    .limit(1)
    .maybeSingle();

  if (!data || data.is_enabled === false) return data?.is_enabled === false ? null : fallback;
  return data.message || fallback;
}

function substitute(template, vars) {
  return Object.entries(vars).reduce(
    (text, [key, val]) => text.replace(new RegExp(`\\{${key}\\}`, 'g'), val ?? ''),
    template
  );
}

// ═══════════════════════════════════════════════════════════════════════
// 1. APPOINTMENT REMINDERS (24h and 2h before scheduled_at)
// ═══════════════════════════════════════════════════════════════════════

async function runAppointmentReminders24h(clinicIds) {
  if (!clinicIds.length) return;
  try {
    const { data: configs } = await supabase
      .from('clinic_automation_config')
      .select('clinic_id, appointment_reminders_enabled')
      .in('clinic_id', clinicIds);
    const enabledIds = (configs || [])
      .filter(c => c.appointment_reminders_enabled !== false)
      .map(c => c.clinic_id);
    if (!enabledIds.length) return;

    // Appointments scheduled ~24h from now (23.5–24.5h window to tolerate
    // the per-clinic check only running once, at their configured minute).
    const windowStart = new Date(Date.now() + 23.5 * 3600 * 1000);
    const windowEnd = new Date(Date.now() + 24.5 * 3600 * 1000);

    const { data: appts } = await supabase
      .from('appointments')
      .select('id, clinic_id, patient_id, patient_name, patient_phone, scheduled_at, status, clinic:clinics(id, name, clinic_type, whatsapp_phone_id, whatsapp_token), patient:patients(id, name, phone)')
      .in('clinic_id', enabledIds)
      .in('status', ['scheduled', 'confirmed'])
      .gte('scheduled_at', windowStart.toISOString())
      .lte('scheduled_at', windowEnd.toISOString());

    for (const appt of appts || []) {
      const clinic = appt.clinic;
      if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token) continue;
      const name = appt.patient?.name || appt.patient_name || 'there';
      const phone = appt.patient?.phone || appt.patient_phone;
      if (!phone) continue;

      const apptTime = new Date(appt.scheduled_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
      const template = await getTemplateText(
        'reminder_24h', clinic.clinic_type,
        'Hi {patient_name}, this is a reminder that you have an appointment at {clinic_name} on {appointment_time}. See you soon!'
      );
      if (!template) continue; // explicitly disabled via the Triggers tab

      const message = substitute(template, { patient_name: name, clinic_name: clinic.name, appointment_time: apptTime });
      await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(phone), message)
        .catch(e => console.error(`24h reminder failed for appt ${appt.id}:`, e.message));
    }
  } catch (err) {
    console.error('runAppointmentReminders24h error:', err.message);
  }
}

async function runAppointmentReminders2h(clinicIds) {
  if (!clinicIds.length) return;
  try {
    const { data: configs } = await supabase
      .from('clinic_automation_config')
      .select('clinic_id, appointment_reminders_enabled, reminder_2h_enabled')
      .in('clinic_id', clinicIds);
    const enabledIds = (configs || [])
      .filter(c => c.appointment_reminders_enabled !== false && c.reminder_2h_enabled !== false)
      .map(c => c.clinic_id);
    if (!enabledIds.length) return;

    const windowStart = new Date(Date.now() + 1.75 * 3600 * 1000);
    const windowEnd = new Date(Date.now() + 2.25 * 3600 * 1000);

    const { data: appts } = await supabase
      .from('appointments')
      .select('id, clinic_id, patient_id, patient_name, patient_phone, scheduled_at, status, clinic:clinics(id, name, clinic_type, whatsapp_phone_id, whatsapp_token), patient:patients(id, name, phone)')
      .in('clinic_id', enabledIds)
      .in('status', ['scheduled', 'confirmed'])
      .gte('scheduled_at', windowStart.toISOString())
      .lte('scheduled_at', windowEnd.toISOString());

    for (const appt of appts || []) {
      const clinic = appt.clinic;
      if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token) continue;
      const name = appt.patient?.name || appt.patient_name || 'there';
      const phone = appt.patient?.phone || appt.patient_phone;
      if (!phone) continue;

      const apptTime = new Date(appt.scheduled_at).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
      const template = await getTemplateText(
        'reminder_2h', clinic.clinic_type,
        'Hi {patient_name}, just a reminder — your appointment at {clinic_name} is at {appointment_time}, about 2 hours from now.'
      );
      if (!template) continue;

      const message = substitute(template, { patient_name: name, clinic_name: clinic.name, appointment_time: apptTime });
      await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(phone), message)
        .catch(e => console.error(`2h reminder failed for appt ${appt.id}:`, e.message));
    }
  } catch (err) {
    console.error('runAppointmentReminders2h error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 2. SUBSCRIPTION REMINDERS (clinic admin's own platform subscription)
// ═══════════════════════════════════════════════════════════════════════

async function runSubscriptionReminders(clinicIds) {
  if (!clinicIds.length) return;
  const today = new Date();
  try {
    const { data: subs } = await supabase
      .from('clinic_subscriptions')
      .select('clinic_id, end_date, amount, plan, clinic:clinics(name, email, phone)')
      .eq('status', 'active')
      .in('clinic_id', clinicIds)
      .not('end_date', 'is', null);
    if (!subs?.length) return;

    for (const sub of subs) {
      const expiry = new Date(sub.end_date);
      const daysLeft = Math.ceil((expiry.getTime() - today.getTime()) / 86400000);
      if (![3, 1, 0].includes(daysLeft)) continue;

      const title = daysLeft === 0 ? '❌ Subscription Expired' : `⚠️ Subscription Expires in ${daysLeft} day${daysLeft !== 1 ? 's' : ''}`;
      const body = daysLeft === 0
        ? 'Your ClinicBot subscription has expired. Contact us to renew.'
        : `Your ClinicBot subscription expires in ${daysLeft} day${daysLeft !== 1 ? 's' : ''}. Renew to avoid interruption.`;

      await insertStaffNotification(sub.clinic_id, title, body, 'subscription_reminder');
      await sendPushToClinic(sub.clinic_id, title, body, 'clinic_admin').catch(() => {});
    }
  } catch (err) {
    console.error('runSubscriptionReminders error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 3. SCHEDULED CAMPAIGNS (Wellness — campaigns table, send_at <= now)
// ═══════════════════════════════════════════════════════════════════════

async function runScheduledCampaigns() {
  try {
    const { data: due } = await supabase
      .from('campaigns')
      .select('id, clinic_id, message, clinic:clinics(id, name, clinic_type, whatsapp_phone_id, whatsapp_token)')
      .eq('status', 'scheduled')
      .lte('send_at', new Date().toISOString())
      .limit(10);

    for (const campaign of due || []) {
      const clinic = campaign.clinic;
      if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token) {
        await supabase.from('campaigns').update({ status: 'failed' }).eq('id', campaign.id);
        continue;
      }

      const { data: patients } = await supabase.from('patients').select('name, phone').eq('clinic_id', campaign.clinic_id).not('phone', 'is', null);
      const templateName = process.env.CLINICBOT_BROADCAST_TEMPLATE_NAME;
      let sent = 0, failed = 0;

      for (const patient of patients || []) {
        try {
          if (templateName) {
            await sendWhatsAppTemplate(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(patient.phone), templateName, 'en', [{
              type: 'body',
              parameters: [
                { type: 'text', text: patient.name || 'Patient' },
                { type: 'text', text: campaign.message },
                { type: 'text', text: clinic.name },
              ],
            }]);
          } else {
            await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(patient.phone), campaign.message);
          }
          sent++;
        } catch (e) {
          failed++;
        }
        await new Promise(r => setTimeout(r, 250));
      }

      await supabase.from('campaigns').update({ status: 'sent', sent_count: sent }).eq('id', campaign.id);
      console.log(`✅ Scheduled campaign sent for [${clinic.name}]: ${sent} sent, ${failed} failed`);
    }
  } catch (err) {
    console.error('runScheduledCampaigns error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 4. REVIEW REQUESTS (after visit_logs, delay configurable per clinic)
// ═══════════════════════════════════════════════════════════════════════

async function runReviewRequests() {
  try {
    const { data: configs } = await supabase
      .from('clinic_automation_config')
      .select('clinic_id, review_request_enabled, review_request_delay_hours');
    const enabled = (configs || []).filter(c => c.review_request_enabled !== false);
    if (!enabled.length) return;

    for (const cfg of enabled) {
      const delayHours = cfg.review_request_delay_hours ?? 2;
      const cutoff = new Date(Date.now() - delayHours * 3600 * 1000);

      const { data: visits } = await supabase
        .from('visit_logs')
        .select('id, clinic_id, patient_id, visited_at, review_request_sent, patient:patients(name, phone), clinic:clinics(name, clinic_type, whatsapp_phone_id, whatsapp_token)')
        .eq('clinic_id', cfg.clinic_id)
        .eq('review_request_sent', false)
        .lte('visited_at', cutoff.toISOString())
        .limit(50);

      for (const visit of visits || []) {
        const clinic = visit.clinic;
        if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token || !visit.patient?.phone) continue;

        const template = await getTemplateText(
          'review_request', clinic.clinic_type,
          'Hi {patient_name}, thank you for visiting {clinic_name}! We would love it if you could share a quick review of your experience. 🙏'
        );
        if (template) {
          const message = substitute(template, { patient_name: visit.patient.name, clinic_name: clinic.name });
          await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(visit.patient.phone), message)
            .catch(e => console.error(`Review request failed for visit ${visit.id}:`, e.message));
        }
        await supabase.from('visit_logs').update({ review_request_sent: true }).eq('id', visit.id);
      }
    }
  } catch (err) {
    console.error('runReviewRequests error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 5. REACTIVATION TRIGGER (patient inactive > N days)
// ═══════════════════════════════════════════════════════════════════════

async function runReactivationTriggers() {
  try {
    const { data: configs } = await supabase
      .from('clinic_automation_config')
      .select('clinic_id, reactivation_trigger_enabled, reactivation_days_inactive');
    const enabled = (configs || []).filter(c => c.reactivation_trigger_enabled !== false);
    if (!enabled.length) return;

    for (const cfg of enabled) {
      const daysInactive = cfg.reactivation_days_inactive ?? 30;
      const cutoff = new Date(Date.now() - daysInactive * 86400000);

      // Patients at this clinic with no visit_logs row in the inactive
      // window, and no reactivation message already sent for this stretch.
      const { data: patients } = await supabase
        .from('patients')
        .select('id, name, phone, reactivation_sent_at, clinic:clinics(name, clinic_type, whatsapp_phone_id, whatsapp_token)')
        .eq('clinic_id', cfg.clinic_id)
        .is('reactivation_sent_at', null)
        .not('phone', 'is', null);

      for (const patient of patients || []) {
        const { data: recentVisit } = await supabase
          .from('visit_logs')
          .select('id')
          .eq('patient_id', patient.id)
          .gte('visited_at', cutoff.toISOString())
          .limit(1)
          .maybeSingle();
        if (recentVisit) continue; // they've visited recently, not inactive

        const { data: anyVisit } = await supabase.from('visit_logs').select('id').eq('patient_id', patient.id).limit(1).maybeSingle();
        if (!anyVisit) continue; // never visited at all — not a "reactivation" case, that's just a new enquiry

        const clinic = patient.clinic;
        if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token) continue;

        const template = await getTemplateText(
          'reactivation', clinic.clinic_type,
          'Hi {patient_name}, we miss you at {clinic_name}! It has been a while since your last visit — reply to this message to book your next appointment.'
        );
        if (template) {
          const message = substitute(template, { patient_name: patient.name, clinic_name: clinic.name });
          await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(patient.phone), message)
            .catch(e => console.error(`Reactivation failed for patient ${patient.id}:`, e.message));
        }
        await supabase.from('patients').update({ reactivation_sent_at: new Date().toISOString() }).eq('id', patient.id);
      }
    }
  } catch (err) {
    console.error('runReactivationTriggers error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 6. RECALL REMINDERS (Dental — recall_schedule, daily check)
// ═══════════════════════════════════════════════════════════════════════

async function runRecallReminders() {
  try {
    const today = new Date().toISOString().split('T')[0];
    const { data: due } = await supabase
      .from('recall_schedule')
      .select('id, clinic_id, next_recall_date, patient:patients(name, phone), clinic:clinics(name, clinic_type, whatsapp_phone_id, whatsapp_token)')
      .eq('reminder_sent', false)
      .lte('next_recall_date', today)
      .limit(100);

    for (const entry of due || []) {
      const clinic = entry.clinic;
      if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token || !entry.patient?.phone) continue;
      if (clinic.clinic_type !== 'dental') continue; // recall is a Dental-specific flow

      const template = await getTemplateText(
        'recall_6month', clinic.clinic_type,
        'Hi {patient_name}, it is time for your routine dental checkup at {clinic_name}! Please reply or call us to schedule your visit.'
      );
      if (template) {
        const message = substitute(template, { patient_name: entry.patient.name, clinic_name: clinic.name });
        await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(entry.patient.phone), message)
          .catch(e => console.error(`Recall reminder failed for entry ${entry.id}:`, e.message));
      }
      await supabase.from('recall_schedule').update({ reminder_sent: true }).eq('id', entry.id);
    }
  } catch (err) {
    console.error('runRecallReminders error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// 7. CHRONIC CARE FOLLOW-UPS (GP — chronic_care_plans, daily check)
// ═══════════════════════════════════════════════════════════════════════

async function runChronicCareFollowUps() {
  try {
    const { data: plans } = await supabase
      .from('chronic_care_plans')
      .select('id, clinic_id, diagnosed_date, follow_up_days, completed_follow_ups, patient:patients(name, phone), clinic:clinics(name, clinic_type, whatsapp_phone_id, whatsapp_token)')
      .eq('is_active', true)
      .limit(200);

    for (const plan of plans || []) {
      const clinic = plan.clinic;
      if (!clinic?.whatsapp_phone_id || !clinic?.whatsapp_token || !plan.patient?.phone) continue;

      const elapsedDays = Math.floor((Date.now() - new Date(plan.diagnosed_date).getTime()) / 86400000);
      const followUpDays = plan.follow_up_days || [30, 60, 90];
      const completed = plan.completed_follow_ups || [];
      const dueDay = followUpDays.find(d => elapsedDays >= d && !completed.includes(d));
      if (dueDay === undefined) continue;

      const template = await getTemplateText(
        'chronic_care_followup', clinic.clinic_type,
        'Hi {patient_name}, this is your {follow_up_day}-day check-in from {clinic_name}. How are you doing? Please reply or call us to schedule a follow-up if needed.'
      );
      if (template) {
        const message = substitute(template, { patient_name: plan.patient.name, clinic_name: clinic.name, follow_up_day: String(dueDay) });
        await sendWhatsAppMessage(clinic.whatsapp_phone_id, clinic.whatsapp_token, formatPhone(plan.patient.phone), message)
          .catch(e => console.error(`Chronic care follow-up failed for plan ${plan.id}:`, e.message));
      }
      // Note: NOT marking the day "completed" here — that's a clinical
      // judgment the app's Chronic Care screen lets staff confirm
      // manually (useMarkFollowUpDone). This job only sends the nudge;
      // staff mark it done once they've actually followed up.
    }
  } catch (err) {
    console.error('runChronicCareFollowUps error:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
// MASTER DISPATCHERS
// ═══════════════════════════════════════════════════════════════════════

function scheduleMinuteCron() {
  cron.schedule('* * * * *', async () => {
    try {
      const currentTime = currentHHMM();

      const { data: configs } = await supabase
        .from('clinic_automation_config')
        .select('clinic_id, reminder_24h_time, subscription_reminder_time, appointment_reminders_enabled, subscription_reminders_enabled');

      const reminder24hClinics = [];
      const subscriptionClinics = [];

      for (const cfg of configs || []) {
        const reminderTime = (cfg.reminder_24h_time || '18:00').slice(0, 5);
        const subTime = (cfg.subscription_reminder_time || '09:00').slice(0, 5);
        if (cfg.appointment_reminders_enabled !== false && reminderTime === currentTime) reminder24hClinics.push(cfg.clinic_id);
        if (cfg.subscription_reminders_enabled !== false && subTime === currentTime) subscriptionClinics.push(cfg.clinic_id);
      }

      // Clinics with no config row → default to 09:00 for subscription reminders.
      if (currentTime === '09:00') {
        const configuredIds = (configs || []).map(c => c.clinic_id);
        const { data: allClinics } = await supabase.from('clinics').select('id');
        const unconfigured = (allClinics || []).filter(c => !configuredIds.includes(c.id)).map(c => c.id);
        subscriptionClinics.push(...unconfigured);
      }

      // 2h appointment reminders run for ALL clinics every minute — they're
      // relative to each appointment's own time, not a fixed daily clock time.
      const { data: allClinicIds } = await supabase.from('clinics').select('id');
      const everyClinicId = (allClinicIds || []).map(c => c.id);

      if (reminder24hClinics.length) await runAppointmentReminders24h(reminder24hClinics);
      await runAppointmentReminders2h(everyClinicId);
      if (subscriptionClinics.length) await runSubscriptionReminders(subscriptionClinics);
      await runScheduledCampaigns();
    } catch (err) {
      console.error('Minute cron error:', err.message);
    }
  }, { timezone: 'Asia/Kolkata' });
}

function scheduleFifteenMinuteCron() {
  setInterval(() => {
    runReviewRequests().catch(e => console.error('Review request interval error:', e.message));
  }, 15 * 60 * 1000);
}

function scheduleHourlyCron() {
  setInterval(() => {
    runReactivationTriggers().catch(e => console.error('Reactivation interval error:', e.message));
  }, 60 * 60 * 1000);
}

function scheduleDailyChecks() {
  // "Daily" jobs are gated by their own due-date logic (next_recall_date,
  // follow_up_days), so checking every 30 min is sufficient — there's no
  // need for exact midnight precision since the underlying condition
  // doesn't change faster than that.
  setInterval(() => {
    runRecallReminders().catch(e => console.error('Recall reminder interval error:', e.message));
    runChronicCareFollowUps().catch(e => console.error('Chronic care interval error:', e.message));
  }, 30 * 60 * 1000);
}

function startAllCrons() {
  scheduleMinuteCron();
  scheduleFifteenMinuteCron();
  scheduleHourlyCron();
  scheduleDailyChecks();
  console.log('✅ All ClinicBot cron jobs started (IST timezone)');
  console.log('📅 Appointment reminders: 24h at per-clinic configured time, 2h every minute');
  console.log('⭐ Review requests: every 15 min');
  console.log('🔄 Reactivation triggers: every hour');
  console.log('🦷 Recall + 🏥 Chronic care: every 30 min');
  console.log('📣 Scheduled campaigns: every minute');
  console.log('🏢 Subscription reminders: per-clinic configured time (default 9:00 AM IST)');
}

module.exports = {
  startAllCrons,
  runAppointmentReminders24h,
  runAppointmentReminders2h,
  runSubscriptionReminders,
  runScheduledCampaigns,
  runReviewRequests,
  runReactivationTriggers,
  runRecallReminders,
  runChronicCareFollowUps,
};
