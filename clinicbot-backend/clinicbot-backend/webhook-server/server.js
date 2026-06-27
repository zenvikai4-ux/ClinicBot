/**
 * server.js — ClinicBot Webhook Server
 *
 * Rebuilt from zenvik-root-server's server.js. This version keeps only
 * what ClinicBot needs: Meta webhook verification + receipt, routing
 * incoming messages to the right clinic by whatsapp_phone_id, and
 * dispatching to clinicHandler.js (the AI conversation engine).
 *
 * Deliberately DROPPED from the original:
 *   - The Zenvik marketing chatbot (/chat) and demo-lead capture (/lead)
 *     — that's Zenvik's own website, not a ClinicBot product concern.
 *   - Respond.io forwarding, Google Sheets/Calendar demo booking — same
 *     reason, those were Zenvik-business-specific integrations.
 *   - The async broadcast queue poller — superseded by the cron server's
 *     synchronous /broadcast endpoint, which is what the ClinicBot
 *     frontend actually calls (see BACKEND_CONTRACT.md section 4).
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const { handleClinicMessage, handleClinicInstagram } = require('./src/clinicHandler');

const app = express();
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.options('*', cors());
app.use(express.json());

// ── ENV ─────────────────────────────────────────────────────────────────
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'clinicbot2026';
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ SUPABASE_URL and SUPABASE_SERVICE_KEY are required — set them in your environment.');
}

const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

// ── CLINIC REGISTRY — keyed by whatsapp_phone_id, refreshed periodically ──
const CLINIC_HANDLERS = {};

async function loadClinicNumbers() {
  if (!supabase) return;
  try {
    const { data, error } = await supabase
      .from('clinics')
      .select('id, name, clinic_type, whatsapp_phone_id, whatsapp_token')
      .not('whatsapp_phone_id', 'is', null);
    if (error) { console.error('loadClinicNumbers error:', error.message); return; }
    if (!data) return;

    // Rebuild fresh each time so removed/deactivated clinics drop out.
    for (const key of Object.keys(CLINIC_HANDLERS)) delete CLINIC_HANDLERS[key];

    for (const clinic of data) {
      CLINIC_HANDLERS[clinic.whatsapp_phone_id] = {
        clinicId: clinic.id,
        name: clinic.name,
        clinicType: clinic.clinic_type,
      };
    }
    console.log(`✅ Loaded ${data.length} clinic WhatsApp number(s)`);
  } catch (e) {
    console.error('loadClinicNumbers:', e.message);
  }
}

// ── ROUTES ──────────────────────────────────────────────────────────────
app.get('/', (req, res) => res.json({ status: 'ClinicBot Webhook Server', version: '1.0', clinics_loaded: Object.keys(CLINIC_HANDLERS).length }));

app.get('/webhook', (req, res) => {
  if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === VERIFY_TOKEN) {
    console.log('✅ Webhook verified');
    return res.status(200).send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

app.post('/webhook', async (req, res) => {
  // Acknowledge immediately — Meta expects a fast 200, processing happens
  // asynchronously after this response is sent.
  res.sendStatus(200);
  const body = req.body;
  if (!body?.object) return;

  if (body.object === 'whatsapp_business_account') {
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== 'messages') continue;
        const val = change.value;
        const phoneId = val.metadata?.phone_number_id;
        for (const msg of val.messages || []) {
          if (msg.type !== 'text') continue;
          const from = msg.from;
          const text = msg.text?.body || '';
          const name = val.contacts?.[0]?.profile?.name || 'Patient';

          const handler = CLINIC_HANDLERS[phoneId];
          if (handler) {
            handleClinicMessage(from, text, name, handler, 'whatsapp').catch(e => console.error(e.message));
          } else {
            console.log(`⚠️ Unknown phoneId (no matching clinic): ${phoneId}`);
          }
        }
      }
    }
  }

  if (body.object === 'instagram') {
    for (const entry of body.entry || []) {
      for (const m of entry.messaging || []) {
        const text = m.message?.text;
        if (!text) continue;
        const senderId = m.sender?.id;
        if (supabase) {
          const { data: clinic } = await supabase
            .from('clinics')
            .select('id, name')
            .eq('instagram_page_id', entry.id)
            .maybeSingle();
          if (clinic) {
            handleClinicInstagram(senderId, text, clinic.id).catch(e => console.error('Instagram handler error:', e.message));
          } else {
            console.log(`⚠️ No clinic found for Instagram page ${entry.id}`);
          }
        }
      }
    }
  }
});

// ── START ───────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`🚀 ClinicBot Webhook Server v1.0 on port ${PORT}`);
  await loadClinicNumbers();
  setInterval(loadClinicNumbers, 5 * 60 * 1000);
});
