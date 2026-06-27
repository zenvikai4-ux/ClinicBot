# ClinicBot Backend Contract

> **Status: implemented.** This document was originally written as a spec
> for a backend that didn't exist yet. It now describes the backend that
> actually exists — see the `clinicbot-backend/` folder (`webhook-server/`
> + `cron-server/`), ported from GymApp's `zenvik-root-server` and
> `zenvik-gym-server`. Read `clinicbot-backend/README.md` for what changed
> in the port and why. The sections below remain accurate as the
> interface contract between the app and these two services.

This document specifies what the ClinicBot app expects from the backend server you're building (the equivalent of GymApp's `zenvik-gym-server` / `zenvik-root-server`). The app never talks to Meta's WhatsApp Business API directly — every WhatsApp send goes through this server. This doc is the interface between the two; build the server to match it and the app needs no further changes.

## 1. Scope — what the backend owns

- Sending WhatsApp messages via Meta's Cloud API (using each clinic's `whatsapp_phone_id` / `whatsapp_token` stored in `clinics`)
- The AI conversational layer for patient enquiries (`patient_enquiries` / `enquiry_conversations`) and the existing-patient query bot
- All scheduled/cron-driven sends: appointment reminders, reactivation triggers, review requests, recall reminders, chronic care follow-ups, subscription reminders, and scheduled campaigns
- Reading `clinic_knowledge_base` and `clinic_automation_config` to decide *what* to send and *whether* a given automation is enabled for a clinic
- Reading `whatsapp_templates` for the actual message text per trigger type

The app's role is limited to: writing rows that represent intent (an appointment was booked, a campaign was scheduled, a doctor wants to send a care instruction now), and displaying whatever the backend writes back (logs, conversation history, delivery status).

## 2. Environment variable the app needs from you

Set this in `app.json` → `expo.extra.clinicBotServerUrl`, or as `EXPO_PUBLIC_CLINICBOT_SERVER_URL` if you prefer env-based config — `lib/hooks.ts` currently reads `process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL`. Pick one and keep it consistent; if you use the `app.json extra` approach instead, update the three call sites listed in section 4.

## 3. Per-clinic WABA credentials (already modeled, just consume them)

Each row in `clinics` has:

| Column | Purpose |
|---|---|
| `whatsapp_number` | Display only |
| `whatsapp_phone_id` | Meta Phone Number ID — required for the Cloud API send call |
| `whatsapp_token` | Permanent access token from a Meta System User |

Super Admin sets these via the app's WhatsApp Admin section (`app/(tabs)/more.tsx` → `WhatsAppAdminSection`). Your server should look up the calling clinic's row by `clinic_id` on every send and use that clinic's own credentials — never a shared/global token.

## 4. Endpoints the app calls

All three are plain `fetch` POST calls from `lib/hooks.ts`, fire-and-forget where noted (the app doesn't block on the response other than to show a success/error toast).

### `POST {SERVER_URL}/send-message`
Single message to one phone number. Called by:
- `useSendWhatsAppMessage` (generic)
- `useInsertPatient` (welcome message — see `/patient/welcome` below, used in parallel)
- `useSendCareInstruction` (Skin)
- `useSendExerciseProgram` (Physio)
- `useSendPrescription` (GP)
- Recall Board's "send reminder" action (Dental)

**Request body:**
```json
{ "phone": "+919876543210", "message": "Hi Priya, your care instructions...", "clinic_id": "uuid" }
```
**Expected behavior:** look up `clinic_id` → `clinics.whatsapp_phone_id` / `whatsapp_token`, call Meta's `/messages` endpoint, optionally insert a row into `whatsapp_logs` (clinic_id, phone, message, status). The app does not currently read the response body — a 200 vs non-200 is sufficient signal.

### `POST {SERVER_URL}/patient/welcome`
Called once when a new patient is created (`useInsertPatient`), fire-and-forget — the app doesn't wait for or check the response.

**Request body:**
```json
{ "patient_id": "uuid", "clinic_id": "uuid" }
```
**Expected behavior:** look up the patient and clinic, send a welcome message templated from `clinic_knowledge_base` (clinic name, tagline, hours) or a `whatsapp_templates` row with no specific trigger_type reserved for this — you can add `patient_welcome` as a new trigger_type key if you want it editable from the app's Triggers tab (see section 6).

### `POST {SERVER_URL}/broadcast`
Sends one message to a list of patients. Called by `useBroadcastWhatsApp` (the generic "Patient Campaign" modal under More) and indirectly expected by the Wellness Campaign Scheduler's eventual cron-fired send (see section 5).

**Request body:**
```json
{
  "clinic_id": "uuid",
  "message": "Dear Patients, tomorrow is a holiday...",
  "recipients": [{ "name": "Priya Nair", "phone": "+919876543210" }, ...]
}
```
**Expected response body** (the app reads this one):
```json
{ "success": true, "sent": 42, "failed": 1, "total": 43 }
```
The app uses `sent`/`failed`/`total` to show a result banner and writes its own `whatsapp_logs` row afterward — your server doesn't need to write that row for this endpoint specifically (it does for the others, see above), but it's harmless if you do.

## 5. What the app expects your CRON/scheduler to do (no endpoint — read the DB directly)

These are not triggered by the app calling your server; they're time-based and your server should poll Supabase directly on whatever schedule you choose (every few minutes is reasonable for all of these).

| Job | Read from | Logic |
|---|---|---|
| Appointment reminders | `appointments` + `clinic_automation_config` | For each clinic with `appointment_reminders_enabled = true`, find appointments where `scheduled_at` is ~24h or ~2h away (per `reminder_24h_time` / `reminder_2h_enabled`), send using the `reminder_24h` / `reminder_2h` template from `whatsapp_templates` |
| Reactivation trigger | `patients` + `visit_logs` + `clinic_automation_config` | Find patients with no `visit_logs` row in the last `reactivation_days_inactive` days, send the `reactivation` template |
| Review requests | `visit_logs` + `clinic_automation_config` | `review_request_delay_hours` after a visit_logs row is created, send the `review_request` template |
| Recall reminders (Dental) | `recall_schedule` | Where `next_recall_date <= today` and `reminder_sent = false`, send a recall message, then set `reminder_sent = true` |
| Chronic care follow-ups (GP) | `chronic_care_plans` | Where `diagnosed_date + any(follow_up_days)` has passed and that day isn't in `completed_follow_ups`, send the `chronic_care_followup` template |
| Scheduled campaigns (Wellness) | `campaigns` | Where `status = 'scheduled'` and `send_at <= now()`, broadcast to all patients in that clinic (same logic as `/broadcast`), then set `status = 'sent'` and `sent_count` |
| Subscription reminders | `clinic_subscriptions` + `clinic_automation_config` | Near `end_date`, notify the clinic admin (via `staff_notifications` insert, or WhatsApp to the admin's own number if you prefer) |

All of the above should respect the relevant boolean in `clinic_automation_config` before sending anything — the app's Automation Settings screen is the on/off switch for each of these, and it writes directly to that table.

## 6. WhatsApp templates — where the message text comes from

`whatsapp_templates` rows have `trigger_type` and `message` (with `{patient_name}`, `{clinic_name}`, `{appointment_time}` placeholders) plus an optional `clinic_type` scope. The app's Triggers tab (`WhatsAppOwnerSection`) lets a Clinic Admin edit these and toggle `is_enabled`. Your scheduler should:

1. Look up the clinic's `clinic_type`
2. Query `whatsapp_templates` where `trigger_type = '<the trigger>'` AND (`clinic_type = '<this clinic's type>'` OR `clinic_type IS NULL`)
3. Skip sending if `is_enabled = false`
4. Substitute placeholders and send

Trigger type keys currently seeded in the UI (`constants` are in `app/(tabs)/more.tsx` → `TRIGGER_LABEL`): `appointment_confirmation`, `reminder_24h`, `reminder_2h`, `reschedule_cancel`, `reactivation`, `review_request`, `patch_test_reminder` (Skin), `recall_6month` (Dental), `membership_expiry` (Wellness), `drop_off_reengagement` (Physio), `chronic_care_followup` (GP). The `MIGRATIONS_CLINICBOT.sql` file does not seed any actual template rows — you'll want to insert defaults per clinic at onboarding time (when Super Admin creates a clinic), or add a step in your server that seeds them the first time a clinic is created.

## 7. AI conversational layer (patient enquiries + existing-patient queries)

Not modeled as endpoints because GymApp's equivalent logic ran entirely server-side and wrote results directly to Supabase — the app only ever reads/displays. Your server should:

- Watch for inbound WhatsApp messages (via Meta's webhook, which only your server receives)
- On a new phone number messaging a clinic for the first time → create a `patient_enquiries` row (`status: 'new'`), then drive the conversation via `enquiry_conversations` rows (`role: 'ai'` / `'lead'`), advancing `status` through `ai_chatting → interested → handoff` per your own logic
- Once `status = 'handoff'`, stop auto-replying — the app's Patient Enquiries screen lets a human take over by inserting `role: 'owner'` rows, which should be the actual outbound send (your server still has to perform the Meta API call when a human staff member replies — that's the `/send-message` flow, with an `enquiry_conversations` insert alongside it, mirroring what `EnquiryDetailModal` already does client-side via `useInsertEnquiryConversation` + `useSendWhatsAppMessage`)
- For an existing patient (phone matches a `patients` row) asking a question, use `clinic_knowledge_base` to answer directly via `/send-message`-equivalent logic, respecting `clinic_automation_config.patient_query_enabled`

## 8. Storage buckets (not SQL — set up manually in Supabase dashboard)

| Bucket | Used by | Notes |
|---|---|---|
| `clinic-photos` | Skin → Photo Gallery | Private bucket; app generates signed URLs for display |
| `lab-reports` | GP → Lab Reports (future) | Not yet wired to a screen upload flow — `lab_reports.storage_path` exists in schema for when you add it |

## 9. Auth RPCs already in the schema (no backend work needed)

`confirm_user_email` and `set_user_password` (defined in `MIGRATIONS_CLINICBOT.sql` section 21) are called directly by the app via `supabase.rpc(...)` for staff account creation — these run as Postgres functions, not backend endpoints. Nothing for you to build here.

---

**Summary of what to build:** 3 HTTP endpoints (`/send-message`, `/patient/welcome`, `/broadcast`), one scheduler process polling 7 time-based jobs, and a webhook receiver + AI layer for inbound WhatsApp/Instagram messages. Everything else — UI, schema, role gating, per-clinic-type screens — is done on the app side.
