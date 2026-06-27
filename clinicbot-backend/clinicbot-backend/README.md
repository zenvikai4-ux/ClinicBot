# ClinicBot Backend

Two services, deployed separately on Railway — mirrors the GymApp backend
architecture (`zenvik-root-server` + `zenvik-gym-server`), ported and
rebuilt for ClinicBot. See `BACKEND_CONTRACT.md` (in the main ClinicBot
app repo) for the full frontend↔backend interface this implements.

## Services

### `webhook-server/`
Receives Meta WhatsApp + Instagram webhooks, routes incoming messages to
the right clinic, and runs the AI conversation engine (patient enquiries,
existing-patient query answering). This is the rebuilt
`zenvik-root-server` — Zenvik's own marketing chatbot, demo-lead capture,
Google Sheets/Calendar integration, and Respond.io forwarding were all
dropped since they're specific to Zenvik's own business, not ClinicBot.

### `cron-server/`
Scheduled automation (appointment reminders, reactivation, review
requests, recall, chronic care follow-ups, subscription reminders,
scheduled campaigns) plus the three HTTP endpoints the ClinicBot app
calls directly: `/send-message`, `/broadcast`, `/patient/welcome`. This is
the rebuilt `zenvik-gym-server` — the diet-plan endpoint (`/diet/assigned`)
and the patient-side push notification path were dropped, since neither
has a ClinicBot equivalent (no diet plans, no patient logins/devices).

## What changed from GymApp, and why

- **No shared-number fallback.** GymApp let a gym without its own
  WhatsApp number fall back to Zenvik's shared number. ClinicBot
  deliberately does not — every clinic must configure its own WABA
  credentials before any WhatsApp feature activates. If a clinic has no
  credentials, the relevant job/endpoint logs a warning and skips that
  clinic rather than sending from a shared number.
- **No "Lead Management module" gate.** GymApp only started the AI
  conversation pipeline for a brand-new contact if the gym had a paid
  "Lead Management" module enabled. ClinicBot's enquiry pipeline is a
  core feature for every clinic type — there is no module gate on it.
- **Clinic-type-aware AI prompts.** `webhook-server/src/prompts.js` gives
  each of the 5 clinic types its own tone and behavioral rules — most
  importantly, the GP clinic type has a hard-coded safety rule that the
  AI must never assess medical urgency or diagnose, and must escalate
  (advise emergency services + human handoff) for anything that could
  possibly be serious.
- **Broadcasts require an approved Meta template.** Both `/broadcast`
  (cron-server) and the scheduled-campaign sender use
  `CLINICBOT_BROADCAST_TEMPLATE_NAME` — set this once you have a template
  approved in Meta Business Manager. There is no free-form broadcast
  fallback, since Meta will silently fail sends to anyone outside the
  24-hour window.
- **More automation jobs than GymApp had.** GymApp only had member-expiry
  and diet reminders. ClinicBot's spec defines appointment reminders
  (24h + 2h), reactivation, review requests, Dental recall, GP chronic
  care follow-ups, and Wellness scheduled campaigns — all implemented in
  `cron-server/src/cron.js`, each respecting its own toggle in
  `clinic_automation_config`.

## Required schema additions

Both services depend on columns added to `MIGRATIONS_CLINICBOT.sql`
section 21g (in the main app repo) *after* the original frontend build:
`clinics.owner_phone`, `clinics.auto_reply_message`,
`clinics.instagram_page_id`, `whatsapp_logs.sent_count` /`fail_count`,
`visit_logs.review_request_sent`, `patients.reactivation_sent_at`. Run
the updated migration file before deploying either service.

## Deploy

Each folder is a separate Railway project/service, same as GymApp:
1. Connect each folder as its own GitHub repo (or Railway monorepo path) to Railway
2. Copy `.env.example` → set real values in Railway's environment variables UI
3. Railway auto-deploys on push (`railway.json` is already configured for both)
4. Point your Meta App's webhook URL at `webhook-server`'s `/webhook` endpoint
5. Set `EXPO_PUBLIC_CLINICBOT_SERVER_URL` in the ClinicBot app to `cron-server`'s URL — that's the one the frontend calls directly

## Testing without waiting for cron schedules

`cron-server` exposes manual trigger endpoints for every job:
`POST /trigger/appointment-reminders-24h`, `/trigger/appointment-reminders-2h`,
`/trigger/subscription-reminders`, `/trigger/review-requests`,
`/trigger/reactivation`, `/trigger/recall`, `/trigger/chronic-care`,
`/trigger/campaigns`. Each responds immediately and runs the job
asynchronously — check server logs for results.
