const axios = require('axios');

const META_API = 'https://graph.facebook.com/v19.0';

async function sendWhatsAppMessage(phoneId, token, to, message) {
  try {
    const res = await axios.post(
      `${META_API}/${phoneId}/messages`,
      { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { body: message } },
      { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
    );
    console.log(`✅ WA sent to ${to}: ${message.substring(0, 50)}...`);
    return res.data;
  } catch (err) {
    console.error(`❌ WA failed to ${to}:`, err.response?.data || err.message);
    throw err;
  }
}

async function sendWhatsAppTemplate(phoneId, token, to, templateName, languageCode = 'en', components = []) {
  try {
    const res = await axios.post(
      `${META_API}/${phoneId}/messages`,
      { messaging_product: 'whatsapp', to, type: 'template', template: { name: templateName, language: { code: languageCode }, components } },
      { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }
    );
    return res.data;
  } catch (err) {
    console.error('❌ Template failed:', err.response?.data || err.message);
    throw err;
  }
}

module.exports = { sendWhatsAppMessage, sendWhatsAppTemplate };
