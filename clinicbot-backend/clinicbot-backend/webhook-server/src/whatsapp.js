/**
 * whatsapp.js — thin Meta WhatsApp Cloud API wrapper.
 * Direct port of GymApp's src/whatsapp.js — no clinic-specific logic here,
 * this is pure Meta API plumbing.
 */
const axios = require('axios');

const META_API = 'https://graph.facebook.com/v19.0';

/**
 * Send a free-form WhatsApp text message. Only works if the recipient
 * has messaged this number within the last 24 hours — otherwise Meta
 * will reject it (error code 131047 / 470).
 */
async function sendWhatsAppMessage(phoneId, token, to, message) {
  try {
    const res = await axios.post(
      `${META_API}/${phoneId}/messages`,
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { body: message },
      },
      { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
    );
    console.log(`✅ WA sent to ${to}: ${message.substring(0, 50)}...`);
    return res.data;
  } catch (err) {
    console.error(`❌ WA failed to ${to}:`, err.response?.data || err.message);
    throw err;
  }
}

/**
 * Send an approved template message. Required for any business-initiated
 * message outside the 24-hour customer-service window (scheduled
 * reminders, broadcasts, welcome messages to brand-new patients).
 */
async function sendWhatsAppTemplate(phoneId, token, to, templateName, languageCode = 'en', components = []) {
  try {
    const res = await axios.post(
      `${META_API}/${phoneId}/messages`,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: { name: templateName, language: { code: languageCode }, components },
      },
      { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
    );
    return res.data;
  } catch (err) {
    console.error('❌ Template failed:', err.response?.data || err.message);
    throw err;
  }
}

module.exports = { sendWhatsAppMessage, sendWhatsAppTemplate };
