/**
 * notifications.js — in-app staff notifications + clinic WhatsApp config
 * lookup. Was GymApp's notifications.js. The member-notification path
 * (insertMemberNotification, sendMemberWhatsApp) does NOT carry over —
 * patients never have a profile or a notifications inbox, so there is
 * no "notify the patient in-app" concept in ClinicBot. Only staff
 * notifications exist (staff_notifications table, clinic_id + optional
 * recipient_id for a specific staff member).
 */
const supabase = require('./supabase');

/**
 * Insert an in-app notification for clinic staff. recipientId is
 * optional — omit it for a clinic-wide notification (visible to all
 * staff at that clinic), or pass a specific profile id to target one
 * staff member.
 */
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
 * Get a clinic's WhatsApp config. UNLIKE GymApp, this does NOT fall back
 * to a shared Zenvik number — per product decision, every clinic must
 * configure its own WhatsApp Business number before WhatsApp features
 * work. Returns null (not a half-configured object) if the clinic has no
 * credentials, so callers can clearly skip rather than silently send
 * from the wrong number.
 */
async function getClinicWhatsAppConfig(clinicId) {
  const { data: clinic } = await supabase
    .from('clinics')
    .select('id, name, clinic_type, whatsapp_number, whatsapp_phone_id, whatsapp_token, owner_phone, auto_reply_message')
    .eq('id', clinicId)
    .single();

  if (!clinic) return null;
  if (!clinic.whatsapp_phone_id || !clinic.whatsapp_token) {
    console.warn(`⚠️ Clinic ${clinic.name} has no WhatsApp credentials configured — skipping`);
    return null;
  }
  return clinic;
}

module.exports = { insertStaffNotification, getClinicWhatsAppConfig };
