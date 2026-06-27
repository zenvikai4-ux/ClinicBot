/**
 * notifications.js — in-app staff notifications + clinic WhatsApp config
 * lookup, for the cron server. Mirrors webhook-server/src/notifications.js
 * exactly (kept as a separate copy since the two servers deploy
 * independently and shouldn't share a module across repos).
 *
 * No patient-notification or patient-push path exists — patients never
 * have a profile to notify in-app, by design.
 */
const supabase = require('./supabase');

async function insertStaffNotification(clinicId, title, body, type = 'general', recipientId = null) {
  const { error } = await supabase.from('staff_notifications').insert({
    clinic_id: clinicId,
    recipient_id: recipientId,
    title,
    body,
    type,
    is_read: false,
  });
  if (error) console.error('Staff notification insert failed:', error.message);
}

/**
 * Get a clinic's WhatsApp config. Returns null if the clinic has no
 * credentials configured — callers must skip that clinic rather than
 * fall back to a shared number (product decision: every clinic must
 * set up its own WABA before WhatsApp features activate).
 */
async function getClinicWhatsAppConfig(clinicId) {
  const { data: clinic } = await supabase
    .from('clinics')
    .select('id, name, clinic_type, whatsapp_number, whatsapp_phone_id, whatsapp_token, owner_phone, email, phone')
    .eq('id', clinicId)
    .single();

  if (!clinic) return null;
  if (!clinic.whatsapp_phone_id || !clinic.whatsapp_token) {
    console.warn(`⚠️ Clinic ${clinic.name} has no WhatsApp credentials — skipping send`);
    return null;
  }
  return clinic;
}

module.exports = { insertStaffNotification, getClinicWhatsAppConfig };
