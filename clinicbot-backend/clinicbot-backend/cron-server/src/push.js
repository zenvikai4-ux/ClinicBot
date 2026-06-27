/**
 * push.js — Expo push notifications for clinic STAFF only. GymApp's
 * push.js had a sendPushToMember() path (push notifications to a
 * logged-in member's device) — that has no ClinicBot equivalent and is
 * not carried over, since patients never log in to any app and
 * therefore never have a push_token to send to.
 */
const supabase = require('./supabase');

/**
 * Send a push notification to clinic staff (optionally filtered by role:
 * 'clinic_admin', 'doctor', or 'receptionist'). Pass role=null for all
 * staff at that clinic.
 */
async function sendPushToClinic(clinicId, title, body, role = null) {
  try {
    let query = supabase
      .from('profiles')
      .select('push_token')
      .eq('clinic_id', clinicId)
      .not('push_token', 'is', null);

    if (role) query = query.eq('role', role);

    const { data: profiles } = await query;
    if (!profiles?.length) return;

    const tokens = profiles.map(p => p.push_token).filter(Boolean);
    if (!tokens.length) return;

    await sendExpoPush(tokens, title, body);
  } catch (e) {
    console.error('sendPushToClinic error:', e.message);
  }
}

async function sendExpoPush(tokens, title, body) {
  const messages = tokens.map(token => ({ to: token, sound: 'default', title, body, data: {} }));

  const r = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  });

  if (!r.ok) {
    const d = await r.json();
    console.error('Expo push error:', d);
  } else {
    console.log(`✅ Push sent to ${tokens.length} device(s): ${title}`);
  }
}

module.exports = { sendPushToClinic, sendExpoPush };
