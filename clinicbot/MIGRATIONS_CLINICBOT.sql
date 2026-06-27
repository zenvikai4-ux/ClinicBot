-- =============================================================================
-- ClinicBot Database Schema — Full Migration
-- Run in Supabase SQL Editor, on a NEW ClinicBot Supabase project
-- (do NOT run this against the GymApp database)
-- Run sections IN ORDER — later sections reference earlier tables.
-- =============================================================================

-- ─── 0. EXTENSIONS ────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ─── 1. CLINICS (tenant table — was "gyms") ───────────────────────────────────
-- Every clinic has exactly one clinic_type, set once at onboarding by the
-- Super Admin (Service version) and not changed without reconfiguration.
-- Branches are additional rows with parent_clinic_id pointing at the main
-- clinic — same multi-tenant pattern GymApp used for gym chains, renamed.
CREATE TABLE IF NOT EXISTS clinics (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                text        NOT NULL,
  clinic_type         text        NOT NULL CHECK (clinic_type IN ('skin', 'dental', 'wellness', 'physio', 'gp')),
  parent_clinic_id    uuid        REFERENCES clinics(id) ON DELETE SET NULL, -- branch -> main clinic
  email               text,
  phone               text,
  address             text,
  is_active           boolean     DEFAULT true,
  capacity             integer     DEFAULT 50,

  -- WhatsApp / Meta WABA credentials (per clinic — each branch can have its
  -- own WhatsApp number per spec "Technical Infrastructure" section)
  whatsapp_number     text,
  whatsapp_phone_id   text,
  whatsapp_token      text,

  -- Billing (Super Admin -> Clinic subscription, Service version)
  broadcasts_per_month integer    DEFAULT 1,
  plan                text        DEFAULT 'base',

  created_at          timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clinics_parent_idx ON clinics(parent_clinic_id);
CREATE INDEX IF NOT EXISTS clinics_type_idx ON clinics(clinic_type);

ALTER TABLE clinics ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinics_all" ON clinics;
CREATE POLICY "clinics_all" ON clinics FOR ALL USING (true);

-- ─── 2. PROFILES (staff accounts — Admin / Doctor / Receptionist only) ───────
-- There is NO patient role. This table only ever holds staff accounts.
-- Patients are never inserted here and never receive auth.users rows.
CREATE TABLE IF NOT EXISTS profiles (
  id              uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name            text        NOT NULL,
  email           text        NOT NULL,
  role            text        NOT NULL CHECK (role IN ('super_admin', 'clinic_admin', 'doctor', 'receptionist')),
  clinic_id       uuid        REFERENCES clinics(id) ON DELETE SET NULL,
  branch_id       uuid        REFERENCES clinics(id) ON DELETE SET NULL, -- optional: staff pinned to a specific branch
  phone           text,
  specialization  text,       -- doctor's specialty, shown in Doctors list
  push_token      text,
  created_at      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS profiles_clinic_id_idx ON profiles(clinic_id);
CREATE INDEX IF NOT EXISTS profiles_role_idx ON profiles(role);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_all" ON profiles;
CREATE POLICY "profiles_all" ON profiles FOR ALL USING (true);

-- ─── 3. PATIENTS (was "members") ──────────────────────────────────────────────
-- Core universal entity. No login fields exist on this table at all —
-- there is no email/password/auth_user_id column here, by design.
CREATE TABLE IF NOT EXISTS patients (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL, -- primary/assigned doctor
  name            text        NOT NULL,
  phone           text        NOT NULL,
  date_of_birth   date,
  gender          text,
  address         text,
  notes           text,       -- general notes, visible to staff
  created_at      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS patients_clinic_id_idx ON patients(clinic_id);
CREATE INDEX IF NOT EXISTS patients_doctor_id_idx ON patients(doctor_id);
CREATE INDEX IF NOT EXISTS patients_phone_idx ON patients(phone);

ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "patients_all" ON patients;
CREATE POLICY "patients_all" ON patients FOR ALL USING (true);

-- ─── 4. VISIT LOGS (was the spec's "Attendance" -> "Visit/Consultation Log") ──
-- New table — GymApp had no real attendance feature to rename; this is a
-- genuinely new universal core record: one row per patient visit.
CREATE TABLE IF NOT EXISTS visit_logs (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id  uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id   uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  notes       text,
  visited_at  timestamptz DEFAULT now(),
  created_at  timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS visit_logs_clinic_id_idx ON visit_logs(clinic_id);
CREATE INDEX IF NOT EXISTS visit_logs_patient_id_idx ON visit_logs(patient_id);
CREATE INDEX IF NOT EXISTS visit_logs_visited_at_idx ON visit_logs(visited_at DESC);

ALTER TABLE visit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "visit_logs_all" ON visit_logs;
CREATE POLICY "visit_logs_all" ON visit_logs FOR ALL USING (true);

-- ─── 5. APPOINTMENTS (NEW — core screen "Appointments board") ────────────────
-- GymApp had no scheduling concept at all. This is new.
CREATE TABLE IF NOT EXISTS appointments (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        REFERENCES patients(id) ON DELETE CASCADE, -- nullable: walk-in before patient record exists
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  patient_name    text,       -- denormalized, for walk-ins not yet linked to a patient row
  patient_phone   text,
  scheduled_at    timestamptz NOT NULL,
  duration_minutes integer    DEFAULT 30,
  status          text        DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')),
  appointment_type text       DEFAULT 'in_clinic' CHECK (appointment_type IN ('in_clinic', 'home_visit')), -- Physio/GP home visit support
  notes           text,
  created_at      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS appointments_clinic_id_idx ON appointments(clinic_id);
CREATE INDEX IF NOT EXISTS appointments_patient_id_idx ON appointments(patient_id);
CREATE INDEX IF NOT EXISTS appointments_scheduled_at_idx ON appointments(scheduled_at);

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "appointments_all" ON appointments;
CREATE POLICY "appointments_all" ON appointments FOR ALL USING (true);

-- ─── 6. PATIENT INVOICES (NEW — core screen "Billing and payments") ──────────
-- GymApp only billed the gym owner for the platform subscription; it never
-- billed members for anything. This is new and distinct from `invoices`
-- below, which remains the Super-Admin -> Clinic subscription invoice.
CREATE TABLE IF NOT EXISTS patient_invoices (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id     uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id    uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  amount        numeric     NOT NULL DEFAULT 0,
  description   text,
  status        text        DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  paid_at       timestamptz,
  created_at    timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS patient_invoices_clinic_id_idx ON patient_invoices(clinic_id);
CREATE INDEX IF NOT EXISTS patient_invoices_patient_id_idx ON patient_invoices(patient_id);

ALTER TABLE patient_invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "patient_invoices_all" ON patient_invoices;
CREATE POLICY "patient_invoices_all" ON patient_invoices FOR ALL USING (true);

-- ─── 7. CLINIC SUBSCRIPTION INVOICES (was "invoices") ─────────────────────────
-- Super Admin billing the clinic for the platform — unchanged from GymApp,
-- just clarified in naming/comments to avoid confusion with patient_invoices.
CREATE TABLE IF NOT EXISTS invoices (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        REFERENCES clinics(id) ON DELETE CASCADE,
  amount      numeric     NOT NULL DEFAULT 0,
  status      text        NOT NULL DEFAULT 'pending',
  description text,
  due_date    date,
  paid_at     timestamptz,
  created_at  timestamptz DEFAULT now()
);

ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "invoices_all" ON invoices;
CREATE POLICY "invoices_all" ON invoices FOR ALL USING (true);

-- ─── 8. CLINIC SUBSCRIPTIONS (was "gym_subscriptions") ────────────────────────
CREATE TABLE IF NOT EXISTS clinic_subscriptions (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        NOT NULL UNIQUE REFERENCES clinics(id) ON DELETE CASCADE,
  plan        text,
  amount      numeric     DEFAULT 0,
  status      text        DEFAULT 'active',
  start_date  date,
  end_date    date,
  created_at  timestamptz DEFAULT now()
);

ALTER TABLE clinic_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_subscriptions_all" ON clinic_subscriptions;
CREATE POLICY "clinic_subscriptions_all" ON clinic_subscriptions FOR ALL USING (true);

-- ─── 9. MODULES (global catalog — unchanged) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS modules (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL UNIQUE,
  description text,
  price       numeric     DEFAULT 0,
  created_at  timestamptz DEFAULT now()
);

ALTER TABLE modules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "modules_all" ON modules;
CREATE POLICY "modules_all" ON modules FOR ALL USING (true);

-- ─── 10. CLINIC MODULES (was "gym_modules") ───────────────────────────────────
-- Service version: Super Admin assigns/toggles. Clinic Admin reads only —
-- enforced in the app layer (My Modules screen has no toggle control),
-- not at the DB level, matching the existing GymApp pattern exactly.
CREATE TABLE IF NOT EXISTS clinic_modules (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  module_id   uuid        NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  is_enabled  boolean     DEFAULT false,
  created_at  timestamptz DEFAULT now(),
  UNIQUE (clinic_id, module_id)
);

CREATE INDEX IF NOT EXISTS clinic_modules_clinic_id_idx ON clinic_modules(clinic_id);

ALTER TABLE clinic_modules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_modules_all" ON clinic_modules;
CREATE POLICY "clinic_modules_all" ON clinic_modules FOR ALL USING (true);

-- ─── 11. PATIENT ENQUIRIES (was "leads") ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS patient_enquiries (
  id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id               uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name                    text        NOT NULL,
  phone                   text        NOT NULL,
  source                  text        DEFAULT 'manual' CHECK (source IN ('whatsapp', 'instagram', 'website', 'missed_call', 'manual')),
  status                  text        NOT NULL DEFAULT 'new' CHECK (status IN (
                            'new', 'ai_chatting', 'interested', 'handoff',
                            'visit_scheduled', 'visited', 'converted', 'lost'
                          )),
  goal                    text,       -- what the enquiry is about (treatment of interest)
  owner_last_replied_at   timestamptz,
  created_at              timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS patient_enquiries_clinic_id_idx ON patient_enquiries(clinic_id);
CREATE INDEX IF NOT EXISTS patient_enquiries_status_idx ON patient_enquiries(status);

ALTER TABLE patient_enquiries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "patient_enquiries_all" ON patient_enquiries;
CREATE POLICY "patient_enquiries_all" ON patient_enquiries FOR ALL USING (true);

-- ─── 12. ENQUIRY CONVERSATIONS (was "lead_conversations") ─────────────────────
CREATE TABLE IF NOT EXISTS enquiry_conversations (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id  uuid        NOT NULL REFERENCES patient_enquiries(id) ON DELETE CASCADE,
  clinic_id   uuid        REFERENCES clinics(id) ON DELETE CASCADE,
  role        text        NOT NULL CHECK (role IN ('ai', 'lead', 'owner')),
  message     text        NOT NULL,
  created_at  timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS enquiry_conversations_enquiry_id_idx ON enquiry_conversations(enquiry_id);
CREATE INDEX IF NOT EXISTS enquiry_conversations_clinic_id_idx ON enquiry_conversations(clinic_id);
CREATE INDEX IF NOT EXISTS enquiry_conversations_created_at_idx ON enquiry_conversations(created_at ASC);

ALTER TABLE enquiry_conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "enquiry_conversations_all" ON enquiry_conversations;
CREATE POLICY "enquiry_conversations_all" ON enquiry_conversations FOR ALL USING (true);

-- ─── 13. DIRECT MESSAGES (receptionist <-> patient WhatsApp inbox) ────────────
CREATE TABLE IF NOT EXISTS direct_messages (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  from_id     uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  to_phone    text        NOT NULL,
  message     text        NOT NULL,
  direction   text        NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  created_at  timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS direct_messages_clinic_id_idx ON direct_messages(clinic_id);
CREATE INDEX IF NOT EXISTS direct_messages_to_phone_idx ON direct_messages(to_phone);

ALTER TABLE direct_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "direct_messages_all" ON direct_messages;
CREATE POLICY "direct_messages_all" ON direct_messages FOR ALL USING (true);

-- ─── 14. CLINIC KNOWLEDGE BASE (was "gym_knowledge_base") ─────────────────────
-- Per-clinic info the AI backend uses to answer patient enquiries on
-- WhatsApp. Content here is consumed by your separate backend server.
CREATE TABLE IF NOT EXISTS clinic_knowledge_base (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id           uuid        NOT NULL UNIQUE REFERENCES clinics(id) ON DELETE CASCADE,

  clinic_name         text,
  tagline             text,
  description         text,
  location_address    text,
  location_maps_url   text,
  phone               text,
  email               text,
  website_url         text,

  weekday_open        text,
  weekday_close       text,
  weekend_open        text,
  weekend_close       text,
  is_open_sundays     boolean DEFAULT true,

  -- Treatment/service menu (JSON array of {name, duration, price, description})
  -- Replaces GymApp's membership_plans — same JSON shape, clinic-relevant fields.
  services            jsonb   DEFAULT '[]',

  facilities          jsonb   DEFAULT '[]',
  current_offers      text,
  doctor_info         text,   -- brief summary of doctors/specialists
  instagram_id        text,
  additional_info     text,

  updated_at          timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clinic_knowledge_base_clinic_id_idx ON clinic_knowledge_base(clinic_id);

ALTER TABLE clinic_knowledge_base ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_knowledge_base_all" ON clinic_knowledge_base;
CREATE POLICY "clinic_knowledge_base_all" ON clinic_knowledge_base FOR ALL USING (true);

-- ─── 15. CLINIC AUTOMATION CONFIG (was "gym_automation_config") ───────────────
-- Per-clinic automation toggles + timing, consumed by your backend server's
-- scheduler/cron and AI reply logic. App only reads/writes these rows;
-- the actual sending and scheduling logic lives in your backend.
CREATE TABLE IF NOT EXISTS clinic_automation_config (
  id                              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id                       uuid        NOT NULL UNIQUE REFERENCES clinics(id) ON DELETE CASCADE,

  whatsapp_automation_enabled     boolean DEFAULT true,
  instagram_automation_enabled    boolean DEFAULT false,
  enquiry_pipeline_enabled        boolean DEFAULT true,
  patient_query_enabled           boolean DEFAULT true,
  appointment_reminders_enabled   boolean DEFAULT true,
  review_request_enabled         boolean DEFAULT true,
  reactivation_trigger_enabled    boolean DEFAULT true,
  subscription_reminders_enabled  boolean DEFAULT true,

  -- Timing config (24hr format strings e.g. "07:00")
  reminder_24h_time               text    DEFAULT '18:00', -- 24h-before appointment reminder
  reminder_2h_enabled              boolean DEFAULT true,    -- 2h-before reminder per spec
  review_request_delay_hours      integer DEFAULT 2,        -- send review request N hours post-visit
  reactivation_days_inactive       integer DEFAULT 30,       -- patient inactive N days -> re-engagement msg
  subscription_reminder_time       text    DEFAULT '09:00',

  -- AI handoff triggers (keywords that cause AI to hand off to staff)
  handoff_keywords                jsonb   DEFAULT '["price", "pricing", "fees", "book", "appointment", "talk to someone", "doctor", "reception"]',

  updated_at                      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clinic_automation_config_clinic_id_idx ON clinic_automation_config(clinic_id);

ALTER TABLE clinic_automation_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_automation_config_all" ON clinic_automation_config;
CREATE POLICY "clinic_automation_config_all" ON clinic_automation_config FOR ALL USING (true);

-- ─── 16. WHATSAPP LOGS (unchanged structurally, clinic_id instead of gym_id) ──
CREATE TABLE IF NOT EXISTS whatsapp_logs (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        REFERENCES clinics(id) ON DELETE CASCADE,
  phone           text,
  message         text        NOT NULL,
  status          text        DEFAULT 'pending',
  recipient_type  text        DEFAULT 'patients',
  sender_name     text,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  created_at      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_logs_clinic_id_idx ON whatsapp_logs(clinic_id);
CREATE INDEX IF NOT EXISTS whatsapp_logs_created_at_idx ON whatsapp_logs(created_at DESC);

ALTER TABLE whatsapp_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "whatsapp_logs_all" ON whatsapp_logs;
CREATE POLICY "whatsapp_logs_all" ON whatsapp_logs FOR ALL USING (true);

-- ─── 17. WHATSAPP TEMPLATES (per clinic-type trigger templates) ──────────────
-- clinic_type = NULL means the template applies to all clinic types
-- (e.g. generic appointment confirmation). A non-null clinic_type scopes
-- the template to that one clinic type (e.g. "patch_test_reminder" only
-- exists for clinic_type = 'skin').
CREATE TABLE IF NOT EXISTS whatsapp_templates (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_type   text        CHECK (clinic_type IN ('skin', 'dental', 'wellness', 'physio', 'gp') OR clinic_type IS NULL),
  trigger_type  text        NOT NULL, -- e.g. 'appointment_confirmation', 'reminder_24h', 'reminder_2h',
                                       -- 'reactivation', 'review_request', 'patch_test_reminder', etc.
  message       text        NOT NULL, -- supports {patient_name}, {clinic_name}, {appointment_time} etc.
  is_enabled    boolean     DEFAULT true,
  created_at    timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_templates_clinic_type_idx ON whatsapp_templates(clinic_type);
CREATE INDEX IF NOT EXISTS whatsapp_templates_trigger_type_idx ON whatsapp_templates(trigger_type);

ALTER TABLE whatsapp_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "whatsapp_templates_all" ON whatsapp_templates;
CREATE POLICY "whatsapp_templates_all" ON whatsapp_templates FOR ALL USING (true);

-- ─── 18. STAFF NOTIFICATIONS (was "notifications" — patient/member_id gone) ──
CREATE TABLE IF NOT EXISTS staff_notifications (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id     uuid        REFERENCES clinics(id) ON DELETE CASCADE,
  recipient_id  uuid        REFERENCES profiles(id) ON DELETE CASCADE, -- NULL = clinic-wide
  title         text        NOT NULL,
  body          text        NOT NULL,
  type          text        DEFAULT 'general',
  is_read       boolean     DEFAULT false,
  created_at    timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_notifications_clinic_id_idx ON staff_notifications(clinic_id);
CREATE INDEX IF NOT EXISTS staff_notifications_recipient_id_idx ON staff_notifications(recipient_id);
CREATE INDEX IF NOT EXISTS staff_notifications_created_at_idx ON staff_notifications(created_at DESC);

ALTER TABLE staff_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_notifications_all" ON staff_notifications;
CREATE POLICY "staff_notifications_all" ON staff_notifications FOR ALL USING (true);

-- ─── 19. SUPPORT QUERIES (was "queries" — staff raising a question to admin) ──
CREATE TABLE IF NOT EXISTS support_queries (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id    uuid        REFERENCES clinics(id) ON DELETE CASCADE,
  sender_name  text        NOT NULL,
  sender_role  text        NOT NULL,
  message      text        NOT NULL,
  recipient    text        DEFAULT 'Admin',
  status       text        DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'closed')),
  created_at   timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_queries_clinic_id_idx ON support_queries(clinic_id);
CREATE INDEX IF NOT EXISTS support_queries_status_idx ON support_queries(status);

ALTER TABLE support_queries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "support_queries_all" ON support_queries;
CREATE POLICY "support_queries_all" ON support_queries FOR ALL USING (true);

-- ─── 20. ACTIVITY LOG (unchanged structurally, clinic_id instead of gym_id) ───
CREATE TABLE IF NOT EXISTS activity_log (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        REFERENCES clinics(id) ON DELETE CASCADE,
  actor_name  text        NOT NULL,
  action      text        NOT NULL,
  details     text,
  created_at  timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activity_log_clinic_id_idx ON activity_log(clinic_id);
CREATE INDEX IF NOT EXISTS activity_log_created_at_idx ON activity_log(created_at DESC);

ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "activity_log_all" ON activity_log;
CREATE POLICY "activity_log_all" ON activity_log FOR ALL USING (true);

-- ─── 21. AUTH HELPER FUNCTIONS (carried over from GymApp, staff-only use) ────
-- Used by useInsertStaff / useBulkImportStaff to auto-confirm new staff
-- emails so they can log in immediately without an email verification step.
-- NEVER called for patients — patients never go through signUp at all.
CREATE OR REPLACE FUNCTION confirm_user_email(user_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE auth.users SET email_confirmed_at = now()
  WHERE email = user_email AND email_confirmed_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION set_user_password(user_email text, new_password text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id FROM auth.users WHERE email = user_email LIMIT 1;
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User not found: %', user_email;
  END IF;
  UPDATE auth.users SET encrypted_password = crypt(new_password, gen_salt('bf'))
  WHERE id = v_user_id;
END;
$$;

-- ─── 21b. SKIN / AESTHETICS CLINIC TYPE TABLES ────────────────────────────────
-- Only relevant when clinics.clinic_type = 'skin'. Each clinic type gets its
-- own purpose-built tables rather than a shared generic "clinical record"
-- table, per the confirmed build decision.

CREATE TABLE IF NOT EXISTS treatment_packages (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  package_name    text        NOT NULL,
  total_sessions  integer     NOT NULL DEFAULT 1,
  sessions_used   integer     NOT NULL DEFAULT 0,
  amount_paid     numeric     DEFAULT 0,
  purchased_at    date        DEFAULT CURRENT_DATE,
  expires_at      date,
  notes           text,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS treatment_packages_clinic_id_idx ON treatment_packages(clinic_id);
CREATE INDEX IF NOT EXISTS treatment_packages_patient_id_idx ON treatment_packages(patient_id);
ALTER TABLE treatment_packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "treatment_packages_all" ON treatment_packages;
CREATE POLICY "treatment_packages_all" ON treatment_packages FOR ALL USING (true);

-- Photo gallery — references images stored in Supabase Storage; this table
-- holds metadata only (storage_path points at the bucket object).
CREATE TABLE IF NOT EXISTS photo_gallery (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  storage_path    text        NOT NULL,
  photo_type      text        NOT NULL DEFAULT 'before' CHECK (photo_type IN ('before', 'after')),
  visit_id        uuid        REFERENCES visit_logs(id) ON DELETE SET NULL,
  notes           text,
  taken_at        timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS photo_gallery_clinic_id_idx ON photo_gallery(clinic_id);
CREATE INDEX IF NOT EXISTS photo_gallery_patient_id_idx ON photo_gallery(patient_id);
ALTER TABLE photo_gallery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "photo_gallery_all" ON photo_gallery;
CREATE POLICY "photo_gallery_all" ON photo_gallery FOR ALL USING (true);

-- Care instructions — reusable templates (clinic_id, treatment_name=null
-- means a generic template) + a log of what was actually sent to each
-- patient after their visit.
CREATE TABLE IF NOT EXISTS care_instructions (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  treatment_name  text,
  instructions    text        NOT NULL,
  is_template     boolean     DEFAULT true,
  patient_id      uuid        REFERENCES patients(id) ON DELETE CASCADE,
  sent_at         timestamptz,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS care_instructions_clinic_id_idx ON care_instructions(clinic_id);
ALTER TABLE care_instructions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "care_instructions_all" ON care_instructions;
CREATE POLICY "care_instructions_all" ON care_instructions FOR ALL USING (true);

CREATE TABLE IF NOT EXISTS retail_sales (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        REFERENCES patients(id) ON DELETE SET NULL,
  product_name    text        NOT NULL,
  quantity        integer     NOT NULL DEFAULT 1,
  unit_price      numeric     NOT NULL DEFAULT 0,
  total_amount    numeric     NOT NULL DEFAULT 0,
  sold_by         uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  sold_at         timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS retail_sales_clinic_id_idx ON retail_sales(clinic_id);
ALTER TABLE retail_sales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "retail_sales_all" ON retail_sales;
CREATE POLICY "retail_sales_all" ON retail_sales FOR ALL USING (true);

-- ─── 21c. DENTAL CLINIC TYPE TABLES ───────────────────────────────────────────
-- Only relevant when clinics.clinic_type = 'dental'.

-- Tooth chart marks — one row per marked tooth per patient. tooth_number
-- uses FDI two-digit notation (11-18, 21-28, 31-38, 41-48) which is the
-- international dental numbering standard, not the table's own ID scheme.
CREATE TABLE IF NOT EXISTS tooth_chart_marks (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  tooth_number    integer     NOT NULL CHECK (tooth_number BETWEEN 11 AND 48),
  condition       text        NOT NULL DEFAULT 'healthy' CHECK (condition IN (
                    'healthy', 'cavity', 'filled', 'crown', 'root_canal',
                    'extracted', 'missing', 'implant', 'bridge'
                  )),
  notes           text,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  marked_at       timestamptz DEFAULT now(),
  UNIQUE (patient_id, tooth_number)
);
CREATE INDEX IF NOT EXISTS tooth_chart_marks_clinic_id_idx ON tooth_chart_marks(clinic_id);
CREATE INDEX IF NOT EXISTS tooth_chart_marks_patient_id_idx ON tooth_chart_marks(patient_id);
ALTER TABLE tooth_chart_marks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tooth_chart_marks_all" ON tooth_chart_marks;
CREATE POLICY "tooth_chart_marks_all" ON tooth_chart_marks FOR ALL USING (true);

-- Treatment plans — stages stored as jsonb array of
-- {name, status: 'pending'|'in_progress'|'completed', cost, completed_at}
CREATE TABLE IF NOT EXISTS treatment_plans (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  plan_name       text        NOT NULL,
  stages          jsonb       NOT NULL DEFAULT '[]',
  total_cost      numeric     DEFAULT 0,
  status          text        DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  notes           text,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS treatment_plans_clinic_id_idx ON treatment_plans(clinic_id);
CREATE INDEX IF NOT EXISTS treatment_plans_patient_id_idx ON treatment_plans(patient_id);
ALTER TABLE treatment_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "treatment_plans_all" ON treatment_plans;
CREATE POLICY "treatment_plans_all" ON treatment_plans FOR ALL USING (true);
-- NOTE: this table is reused by Physio (see section 21e) with the same
-- shape — "stages" becomes physio session milestones. Shared shape,
-- not a shared "generic clinical record" table — both clinic types
-- happen to need a staged-plan concept independently.

-- Lab work orders
CREATE TABLE IF NOT EXISTS lab_work_orders (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  lab_name        text,
  work_type       text        NOT NULL,
  sent_at         date        DEFAULT CURRENT_DATE,
  expected_return date,
  status          text        DEFAULT 'sent' CHECK (status IN ('sent', 'in_progress', 'received', 'fitted')),
  cost            numeric     DEFAULT 0,
  notes           text,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lab_work_orders_clinic_id_idx ON lab_work_orders(clinic_id);
ALTER TABLE lab_work_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lab_work_orders_all" ON lab_work_orders;
CREATE POLICY "lab_work_orders_all" ON lab_work_orders FOR ALL USING (true);

-- Recall schedule — one row per patient tracking last visit + computed
-- next recall date (default 6 months, per spec).
CREATE TABLE IF NOT EXISTS recall_schedule (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id         uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id        uuid        NOT NULL UNIQUE REFERENCES patients(id) ON DELETE CASCADE,
  last_visit_date   date,
  recall_months     integer     DEFAULT 6,
  next_recall_date  date,
  reminder_sent     boolean     DEFAULT false,
  updated_at        timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recall_schedule_clinic_id_idx ON recall_schedule(clinic_id);
CREATE INDEX IF NOT EXISTS recall_schedule_next_recall_idx ON recall_schedule(next_recall_date);
ALTER TABLE recall_schedule ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "recall_schedule_all" ON recall_schedule;
CREATE POLICY "recall_schedule_all" ON recall_schedule FOR ALL USING (true);

-- ─── 21d. WELLNESS / SPA CLINIC TYPE TABLES ───────────────────────────────────
-- Only relevant when clinics.clinic_type = 'wellness'.

-- Therapist roster — shift schedule per staff member per day. "Therapist"
-- in the spec maps to a profile with role='doctor' (the universal Doctor
-- role is used loosely here as the clinical/service-delivering staff
-- member, same pattern as GymApp's Trainer -> ClinicBot's Doctor rename).
CREATE TABLE IF NOT EXISTS therapist_roster_shifts (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  doctor_id       uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  shift_date      date        NOT NULL,
  start_time      text        NOT NULL,
  end_time        text        NOT NULL,
  notes           text,
  created_at      timestamptz DEFAULT now(),
  UNIQUE (doctor_id, shift_date)
);
CREATE INDEX IF NOT EXISTS therapist_roster_shifts_clinic_id_idx ON therapist_roster_shifts(clinic_id);
CREATE INDEX IF NOT EXISTS therapist_roster_shifts_shift_date_idx ON therapist_roster_shifts(shift_date);
ALTER TABLE therapist_roster_shifts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "therapist_roster_shifts_all" ON therapist_roster_shifts;
CREATE POLICY "therapist_roster_shifts_all" ON therapist_roster_shifts FOR ALL USING (true);

-- Rooms & bays — physical treatment room/bay inventory.
CREATE TABLE IF NOT EXISTS rooms_bays (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name            text        NOT NULL,
  room_type       text        DEFAULT 'treatment_room',
  is_active       boolean     DEFAULT true,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rooms_bays_clinic_id_idx ON rooms_bays(clinic_id);
ALTER TABLE rooms_bays ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rooms_bays_all" ON rooms_bays;
CREATE POLICY "rooms_bays_all" ON rooms_bays FOR ALL USING (true);

-- Room bookings — links a room to an appointment for a given time slot.
CREATE TABLE IF NOT EXISTS room_bookings (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  room_id         uuid        NOT NULL REFERENCES rooms_bays(id) ON DELETE CASCADE,
  appointment_id  uuid        REFERENCES appointments(id) ON DELETE CASCADE,
  booked_date     date        NOT NULL,
  start_time      text        NOT NULL,
  end_time        text        NOT NULL,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS room_bookings_clinic_id_idx ON room_bookings(clinic_id);
CREATE INDEX IF NOT EXISTS room_bookings_room_id_idx ON room_bookings(room_id);
CREATE INDEX IF NOT EXISTS room_bookings_booked_date_idx ON room_bookings(booked_date);
ALTER TABLE room_bookings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "room_bookings_all" ON room_bookings;
CREATE POLICY "room_bookings_all" ON room_bookings FOR ALL USING (true);

-- Wellness packages — DIFFERENT from Skin's treatment_packages: spec
-- explicitly calls out "packages WITH EXPIRY" for Wellness, so this
-- table adds an expires_at that actually matters operationally here
-- (skin's treatment_packages has expires_at too, but it's optional/soft;
-- here it's the defining feature — a separate table avoids overloading
-- one table's semantics across two different clinic types).
CREATE TABLE IF NOT EXISTS wellness_packages (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  package_name    text        NOT NULL,
  total_sessions  integer     NOT NULL DEFAULT 1,
  sessions_used   integer     NOT NULL DEFAULT 0,
  amount_paid     numeric     DEFAULT 0,
  purchased_at    date        DEFAULT CURRENT_DATE,
  expires_at      date        NOT NULL,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wellness_packages_clinic_id_idx ON wellness_packages(clinic_id);
CREATE INDEX IF NOT EXISTS wellness_packages_expires_at_idx ON wellness_packages(expires_at);
ALTER TABLE wellness_packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "wellness_packages_all" ON wellness_packages;
CREATE POLICY "wellness_packages_all" ON wellness_packages FOR ALL USING (true);

-- Campaigns — SCHEDULED WhatsApp campaigns (future send_at), distinct
-- from the generic "Patient Campaign" modal under More, which sends
-- immediately. This is the spec's "campaign scheduler" — plan a message
-- now, have it actually go out later. The send itself happens on your
-- backend server's cron, which reads rows here with status='scheduled'
-- and send_at <= now().
CREATE TABLE IF NOT EXISTS campaigns (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  message         text        NOT NULL,
  send_at         timestamptz NOT NULL,
  status          text        DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'sent', 'cancelled', 'failed')),
  created_by      uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  sent_count      integer     DEFAULT 0,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaigns_clinic_id_idx ON campaigns(clinic_id);
CREATE INDEX IF NOT EXISTS campaigns_send_at_idx ON campaigns(send_at);
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "campaigns_all" ON campaigns;
CREATE POLICY "campaigns_all" ON campaigns FOR ALL USING (true);

-- ─── 21e. PHYSIOTHERAPY CLINIC TYPE TABLES ────────────────────────────────────
-- Only relevant when clinics.clinic_type = 'physio'.
--
-- NOTE: Physio's "Treatment Plans" screen reuses the `treatment_plans`
-- table defined in section 21c (Dental) — same shape (staged plan with
-- per-stage cost/status) applies directly to physio session blocks, so
-- no separate table was created for it. Physio's "session packages"
-- likewise reuse Skin's `treatment_packages` table (section 21b) — a
-- session-count package with no defining expiry concept, same shape.

-- Body chart marks — tap-to-mark pain points on a body diagram. (x, y)
-- are normalized 0.0-1.0 coordinates relative to the diagram's bounding
-- box, side distinguishes front/back view of the body diagram.
CREATE TABLE IF NOT EXISTS body_chart_marks (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  visit_id        uuid        REFERENCES visit_logs(id) ON DELETE SET NULL,
  body_side       text        NOT NULL DEFAULT 'front' CHECK (body_side IN ('front', 'back')),
  x_position      numeric     NOT NULL CHECK (x_position BETWEEN 0 AND 1),
  y_position      numeric     NOT NULL CHECK (y_position BETWEEN 0 AND 1),
  pain_level      integer     CHECK (pain_level BETWEEN 1 AND 10),
  notes           text,
  marked_at       timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS body_chart_marks_clinic_id_idx ON body_chart_marks(clinic_id);
CREATE INDEX IF NOT EXISTS body_chart_marks_patient_id_idx ON body_chart_marks(patient_id);
ALTER TABLE body_chart_marks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "body_chart_marks_all" ON body_chart_marks;
CREATE POLICY "body_chart_marks_all" ON body_chart_marks FOR ALL USING (true);

-- Exercise programs — home exercise program assigned by the doctor.
-- exercises stored as jsonb array of {name, sets, reps, notes}.
CREATE TABLE IF NOT EXISTS exercise_programs (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  program_name    text        NOT NULL,
  exercises       jsonb       NOT NULL DEFAULT '[]',
  notes           text,
  sent_via_whatsapp boolean   DEFAULT false,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exercise_programs_clinic_id_idx ON exercise_programs(clinic_id);
CREATE INDEX IF NOT EXISTS exercise_programs_patient_id_idx ON exercise_programs(patient_id);
ALTER TABLE exercise_programs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "exercise_programs_all" ON exercise_programs;
CREATE POLICY "exercise_programs_all" ON exercise_programs FOR ALL USING (true);

-- ─── 21f. GENERAL / GP CLINIC TYPE TABLES ─────────────────────────────────────
-- Only relevant when clinics.clinic_type = 'gp'.

-- Token queue — live walk-in queue. token_number resets daily per clinic
-- (enforced in the app layer: query MAX(token_number) WHERE created date
-- = today, then +1 — simpler than a DB sequence reset and avoids needing
-- a cron job just to zero a counter).
CREATE TABLE IF NOT EXISTS token_queue (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        REFERENCES patients(id) ON DELETE SET NULL,
  patient_name    text,
  patient_phone   text,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  token_number    integer     NOT NULL,
  status          text        DEFAULT 'waiting' CHECK (status IN ('waiting', 'called', 'in_consultation', 'done', 'no_show')),
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS token_queue_clinic_id_idx ON token_queue(clinic_id);
CREATE INDEX IF NOT EXISTS token_queue_created_at_idx ON token_queue(created_at);
ALTER TABLE token_queue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "token_queue_all" ON token_queue;
CREATE POLICY "token_queue_all" ON token_queue FOR ALL USING (true);

-- Prescriptions — medicines stored as jsonb array of
-- {name, dosage, frequency, duration}.
CREATE TABLE IF NOT EXISTS prescriptions (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  diagnosis       text,
  medicines       jsonb       NOT NULL DEFAULT '[]',
  notes           text,
  sent_via_whatsapp boolean   DEFAULT false,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS prescriptions_clinic_id_idx ON prescriptions(clinic_id);
CREATE INDEX IF NOT EXISTS prescriptions_patient_id_idx ON prescriptions(patient_id);
ALTER TABLE prescriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "prescriptions_all" ON prescriptions;
CREATE POLICY "prescriptions_all" ON prescriptions FOR ALL USING (true);

-- Chronic care plans — condition tracking with 30/60/90-day follow-up
-- schedule (follow_up_days stored as jsonb array of day offsets, e.g.
-- [30, 60, 90]; completed_follow_ups tracks which have been done).
CREATE TABLE IF NOT EXISTS chronic_care_plans (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id             uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id            uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id             uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  condition_name        text        NOT NULL,
  diagnosed_date        date        DEFAULT CURRENT_DATE,
  follow_up_days        jsonb       NOT NULL DEFAULT '[30, 60, 90]',
  completed_follow_ups  jsonb       NOT NULL DEFAULT '[]',
  notes                 text,
  is_active             boolean     DEFAULT true,
  created_at            timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chronic_care_plans_clinic_id_idx ON chronic_care_plans(clinic_id);
CREATE INDEX IF NOT EXISTS chronic_care_plans_patient_id_idx ON chronic_care_plans(patient_id);
ALTER TABLE chronic_care_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "chronic_care_plans_all" ON chronic_care_plans;
CREATE POLICY "chronic_care_plans_all" ON chronic_care_plans FOR ALL USING (true);

-- Lab reports — tracking only; actual report files go through Supabase
-- Storage (a 'clinic-photos'-style private bucket — e.g. 'lab-reports'),
-- this table holds metadata + storage path, same pattern as photo_gallery.
CREATE TABLE IF NOT EXISTS lab_reports (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  report_name     text        NOT NULL,
  ordered_at      date        DEFAULT CURRENT_DATE,
  status          text        DEFAULT 'ordered' CHECK (status IN ('ordered', 'received', 'reviewed')),
  storage_path    text,
  notes           text,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lab_reports_clinic_id_idx ON lab_reports(clinic_id);
CREATE INDEX IF NOT EXISTS lab_reports_patient_id_idx ON lab_reports(patient_id);
ALTER TABLE lab_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "lab_reports_all" ON lab_reports;
CREATE POLICY "lab_reports_all" ON lab_reports FOR ALL USING (true);

-- ─── 21g. BACKEND-REQUIRED COLUMNS (added after backend port) ────────────────
-- These columns are needed by the webhook/cron server (see
-- BACKEND_CONTRACT.md) but weren't part of the original frontend-driven
-- schema. Added via ALTER so this migration file remains safe to re-run
-- on a clinic database created before this section existed.

ALTER TABLE clinics ADD COLUMN IF NOT EXISTS owner_phone text;
-- Used for the AI handoff WhatsApp alert (gymHandler.js's owner_phone
-- pattern) — the clinic admin's own number to ping when an enquiry
-- reaches the handoff stage and needs a human reply.

ALTER TABLE clinics ADD COLUMN IF NOT EXISTS auto_reply_message text;
-- Optional clinic-specific fallback line used if the AI call fails;
-- NULL means the server falls back to a generic message.

ALTER TABLE whatsapp_logs ADD COLUMN IF NOT EXISTS sent_count integer DEFAULT 0;
ALTER TABLE whatsapp_logs ADD COLUMN IF NOT EXISTS fail_count integer DEFAULT 0;
-- Populated by the /broadcast endpoint after sending to a recipient list.

ALTER TABLE clinics ADD COLUMN IF NOT EXISTS instagram_page_id text;
-- Meta Instagram Page ID — used by the webhook server to route an
-- incoming Instagram DM to the right clinic (parallel to whatsapp_phone_id
-- for WhatsApp). Distinct from clinic_knowledge_base.instagram_id, which
-- is just the @handle shown to the AI for display purposes.

ALTER TABLE visit_logs ADD COLUMN IF NOT EXISTS review_request_sent boolean DEFAULT false;
-- Set true by the cron server once a review-request WhatsApp message has
-- gone out for this visit, so the job doesn't re-send on every poll.

ALTER TABLE patients ADD COLUMN IF NOT EXISTS reactivation_sent_at timestamptz;
-- Set by the cron server when a reactivation message is sent, so the
-- job doesn't re-send to the same inactive patient every poll cycle.
-- Cleared (set back to NULL) automatically whenever a new visit_logs
-- row is created for that patient, so a returning patient becomes
-- eligible for reactivation again after their next inactive stretch.

-- ─── 21h. PRODUCTION COMPLETENESS PASS — additions per spec gap analysis ──────
-- These tables/columns close the gap between the original build (4 screens
-- per clinic type) and the spec's actual per-type tables (6 screens each).
-- See clinicbot-backend... no wait, see the app repo's own notes: this
-- section adds exactly what's needed for the missing/partial screens
-- identified in the post-launch gap analysis, nothing more.

-- SKIN: concern tags — a clinic-managed catalog (not free text), so
-- staff pick from a consistent list rather than typing variations of
-- the same concern ("acne" vs "Acne" vs "acne scarring").
CREATE TABLE IF NOT EXISTS skin_concern_tags (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name        text        NOT NULL,
  color       text        DEFAULT '#E07BAA',
  created_at  timestamptz DEFAULT now(),
  UNIQUE (clinic_id, name)
);
ALTER TABLE skin_concern_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "skin_concern_tags_all" ON skin_concern_tags;
CREATE POLICY "skin_concern_tags_all" ON skin_concern_tags FOR ALL USING (true);

ALTER TABLE patients ADD COLUMN IF NOT EXISTS tags text[] DEFAULT '{}';
-- Generic enough to be reused by other clinic types later if needed,
-- but populated/edited only via the Skin Concern Tags screen for now.

-- SKIN: tie a retail sale to the patient's running invoice, so product
-- sales actually show up in patient billing as the spec requires
-- ("tied to billing total"), not just as a separate sales log.
ALTER TABLE retail_sales ADD COLUMN IF NOT EXISTS patient_invoice_id uuid REFERENCES patient_invoices(id) ON DELETE SET NULL;

-- DENTAL: X-ray / image uploads — same metadata-only pattern as
-- photo_gallery (Skin), pointing at a separate Storage bucket since
-- X-rays are clinically sensitive and shouldn't share a bucket with
-- cosmetic before/after photos.
CREATE TABLE IF NOT EXISTS xray_images (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  storage_path    text        NOT NULL,
  description     text,
  visit_id        uuid        REFERENCES visit_logs(id) ON DELETE SET NULL,
  taken_at        timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS xray_images_clinic_id_idx ON xray_images(clinic_id);
CREATE INDEX IF NOT EXISTS xray_images_patient_id_idx ON xray_images(patient_id);
ALTER TABLE xray_images ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "xray_images_all" ON xray_images;
CREATE POLICY "xray_images_all" ON xray_images FOR ALL USING (true);

-- DENTAL: procedure cost estimator — a clinic-managed price list per
-- procedure name, separate from treatment_plans (which is the actual
-- committed plan) so staff can quote a quick estimate before committing
-- to a full plan.
CREATE TABLE IF NOT EXISTS procedure_price_list (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  procedure_name  text        NOT NULL,
  estimated_cost  numeric     NOT NULL DEFAULT 0,
  notes           text,
  created_at      timestamptz DEFAULT now(),
  UNIQUE (clinic_id, procedure_name)
);
ALTER TABLE procedure_price_list ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "procedure_price_list_all" ON procedure_price_list;
CREATE POLICY "procedure_price_list_all" ON procedure_price_list FOR ALL USING (true);

-- WELLNESS: service menu — was previously only a jsonb field inside
-- clinic_knowledge_base (fine for the AI prompt, not good enough for a
-- proper builder UI with per-service edit/delete). New proper table;
-- clinic_knowledge_base.services stays as-is for the AI prompt and can
-- be kept in sync or just deprecated in favor of reading from this
-- table directly when building the AI prompt server-side later.
CREATE TABLE IF NOT EXISTS clinic_services (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id   uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name        text        NOT NULL,
  duration    text,
  price       numeric     NOT NULL DEFAULT 0,
  description text,
  is_active   boolean     DEFAULT true,
  created_at  timestamptz DEFAULT now()
);
ALTER TABLE clinic_services ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_services_all" ON clinic_services;
CREATE POLICY "clinic_services_all" ON clinic_services FOR ALL USING (true);

-- PHYSIO: split from Dental's treatment_plans entirely (per confirmed
-- decision) — Physio needs a `goals` field and structured per-session
-- notes that Dental's version doesn't, so this is now its own table
-- rather than a shared one with an optional field bolted on.
CREATE TABLE IF NOT EXISTS physio_treatment_plans (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  plan_name       text        NOT NULL,
  goals           text,
  stages          jsonb       NOT NULL DEFAULT '[]', -- same {name, status, cost, completed_at} shape as Dental's
  total_cost      numeric     DEFAULT 0,
  status          text        DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled')),
  notes           text,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS physio_treatment_plans_clinic_id_idx ON physio_treatment_plans(clinic_id);
CREATE INDEX IF NOT EXISTS physio_treatment_plans_patient_id_idx ON physio_treatment_plans(patient_id);
ALTER TABLE physio_treatment_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "physio_treatment_plans_all" ON physio_treatment_plans;
CREATE POLICY "physio_treatment_plans_all" ON physio_treatment_plans FOR ALL USING (true);

-- Per-session structured progress notes, linked to a physio plan.
CREATE TABLE IF NOT EXISTS physio_session_notes (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id         uuid        NOT NULL REFERENCES physio_treatment_plans(id) ON DELETE CASCADE,
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id       uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  session_date    date        DEFAULT CURRENT_DATE,
  notes           text        NOT NULL,
  pain_level      integer     CHECK (pain_level BETWEEN 1 AND 10),
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS physio_session_notes_plan_id_idx ON physio_session_notes(plan_id);
ALTER TABLE physio_session_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "physio_session_notes_all" ON physio_session_notes;
CREATE POLICY "physio_session_notes_all" ON physio_session_notes FOR ALL USING (true);

-- PHYSIO: outcome and goal tracking — separate from the plan's own
-- `goals` text field; this tracks DISCRETE goals with their own status,
-- since the spec frames it as "mark treatment goals as achieved,
-- pending, or revised", which is a list of trackable items, not prose.
CREATE TABLE IF NOT EXISTS physio_outcome_goals (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  plan_id         uuid        NOT NULL REFERENCES physio_treatment_plans(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  goal_text       text        NOT NULL,
  status          text        DEFAULT 'pending' CHECK (status IN ('pending', 'achieved', 'revised')),
  notes           text,
  created_at      timestamptz DEFAULT now(),
  updated_at      timestamptz DEFAULT now()
);
ALTER TABLE physio_outcome_goals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "physio_outcome_goals_all" ON physio_outcome_goals;
CREATE POLICY "physio_outcome_goals_all" ON physio_outcome_goals FOR ALL USING (true);

-- PHYSIO: equipment & bay allocation — physical resource assigned to an
-- appointment slot (parallel to Wellness's rooms_bays/room_bookings
-- pattern, kept as its own table since Physio bays + equipment are a
-- distinct resource type from Wellness's treatment rooms).
CREATE TABLE IF NOT EXISTS physio_equipment_bays (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name            text        NOT NULL,
  resource_type   text        DEFAULT 'bay' CHECK (resource_type IN ('bay', 'equipment')),
  is_active       boolean     DEFAULT true,
  created_at      timestamptz DEFAULT now()
);
ALTER TABLE physio_equipment_bays ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "physio_equipment_bays_all" ON physio_equipment_bays;
CREATE POLICY "physio_equipment_bays_all" ON physio_equipment_bays FOR ALL USING (true);

CREATE TABLE IF NOT EXISTS physio_equipment_bookings (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  resource_id     uuid        NOT NULL REFERENCES physio_equipment_bays(id) ON DELETE CASCADE,
  appointment_id  uuid        REFERENCES appointments(id) ON DELETE CASCADE,
  booked_date     date        NOT NULL,
  start_time      text        NOT NULL,
  end_time        text        NOT NULL,
  created_at      timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS physio_equipment_bookings_clinic_id_idx ON physio_equipment_bookings(clinic_id);
CREATE INDEX IF NOT EXISTS physio_equipment_bookings_resource_id_idx ON physio_equipment_bookings(resource_id);
ALTER TABLE physio_equipment_bookings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "physio_equipment_bookings_all" ON physio_equipment_bookings;
CREATE POLICY "physio_equipment_bookings_all" ON physio_equipment_bookings FOR ALL USING (true);

-- GP: vitals log — per-visit measurements.
CREATE TABLE IF NOT EXISTS vitals_log (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id       uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id      uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  visit_id        uuid        REFERENCES visit_logs(id) ON DELETE SET NULL,
  recorded_by     uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  blood_pressure  text,       -- stored as "120/80" rather than two columns — matches how it's read/written everywhere
  weight_kg       numeric,
  temperature_c   numeric,
  spo2_percent    numeric,
  recorded_at     timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vitals_log_clinic_id_idx ON vitals_log(clinic_id);
CREATE INDEX IF NOT EXISTS vitals_log_patient_id_idx ON vitals_log(patient_id);
ALTER TABLE vitals_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "vitals_log_all" ON vitals_log;
CREATE POLICY "vitals_log_all" ON vitals_log FOR ALL USING (true);

-- GP: referral letters — structured referral, exportable as PDF or sent
-- via WhatsApp. Storage path is nullable since a referral can exist as
-- structured data and be rendered to PDF on-demand rather than always
-- having a pre-generated file.
CREATE TABLE IF NOT EXISTS referral_letters (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id           uuid        NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  patient_id          uuid        NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  doctor_id           uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  referred_to         text        NOT NULL, -- specialist/clinic name being referred to
  reason              text        NOT NULL,
  clinical_summary     text,
  storage_path        text,       -- set once a PDF has been generated/exported
  sent_via_whatsapp    boolean     DEFAULT false,
  created_at           timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS referral_letters_clinic_id_idx ON referral_letters(clinic_id);
ALTER TABLE referral_letters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "referral_letters_all" ON referral_letters;
CREATE POLICY "referral_letters_all" ON referral_letters FOR ALL USING (true);

-- PHYSIO + GP: session-limit alert thresholds — adds an explicit alert
-- flag pattern reusable wherever a session/package count needs an
-- 80%/100% threshold warning (spec requirement for Physio's Session
-- Limit Tracker). Implemented as a computed check in the app rather
-- than a stored column — sessions_used/total_sessions already exist on
-- treatment_packages, so 80%/100% is derived, not stored. No schema
-- change needed here; noted for clarity since it was flagged as a gap.

-- ─── 21i. UNIVERSAL SCREEN BRANCHING — additions ──────────────────────────────
-- Appointments needs one generic nullable column to support a
-- clinic-type-specific "what is this appointment for" field (Skin:
-- treatment service; Wellness: service from the menu; Dental: optional
-- free text or linked treatment plan stage). Kept generic rather than
-- type-specific columns, since the underlying concept — "what's being
-- done in this slot" — is the same idea everywhere, just sourced
-- differently per type in the UI layer.
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS service_name text;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS treatment_plan_id uuid; -- Dental: optional link to a treatment_plans row
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS room_booking_id uuid REFERENCES room_bookings(id) ON DELETE SET NULL; -- Wellness
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS equipment_booking_id uuid REFERENCES physio_equipment_bookings(id) ON DELETE SET NULL; -- Physio

-- ─── 22. SEED: BASE MODULE CATALOG ────────────────────────────────────────────
-- Optional add-on modules per spec sections 6.1–6.5. Base/core features are
-- never modules — they are always on for every clinic and are not toggled.
INSERT INTO modules (name, description, price) VALUES
  ('Digital consent form', 'Sent to patient via WhatsApp before visit, response stored on profile', 0),
  ('Patch test reminder flow', 'Auto WhatsApp reminder 48h before treatment if patch test required', 0),
  ('Membership and loyalty card', 'Track points or session credits per patient', 0),
  ('Referral tracking', 'Record which patient referred whom, track referral conversions', 0),
  ('Insurance and TPA billing', 'Link treatment to insurance policy, generate claim documents', 0),
  ('Aligner progress tracker', 'Stage-by-stage tracking with WhatsApp reminders per stage', 0),
  ('Sterilization log', 'Record sterilization cycles per instrument set per day', 0),
  ('Referral to specialist flow', 'Generate referral note and send to patient via WhatsApp', 0),
  ('Retail product sales', 'Log product sold per visit, track basic inventory', 0),
  ('Gift voucher management', 'Generate, track, and redeem gift vouchers', 0),
  ('Post-visit satisfaction survey', 'Auto WhatsApp with 1-5 rating prompt, response stored', 0),
  ('Corporate tie-up billing', 'Special rates for corporate accounts with consolidated monthly invoicing', 0),
  ('Referral from doctor flow', 'Capture referring doctor details, link referral to patient record', 0),
  ('Body chart', 'Tap to mark pain areas on a body diagram, stored per visit as part of notes', 0),
  ('Home visit scheduling', 'Separate appointment type with location field and travel time buffer', 0),
  ('Pharmacy and medicine stock', 'Basic dispensing inventory for clinics that sell medicines directly', 0),
  ('Multi-doctor slot management', 'Parallel queues for each doctor operating in the same clinic', 0),
  ('Health camp and drive management', 'Schedule and manage bulk vaccination or health screening drives', 0)
ON CONFLICT (name) DO NOTHING;

-- ─── 23. VERIFY EVERYTHING ────────────────────────────────────────────────────
SELECT 'clinics' AS tbl, COUNT(*) FROM clinics
UNION ALL SELECT 'profiles', COUNT(*) FROM profiles
UNION ALL SELECT 'patients', COUNT(*) FROM patients
UNION ALL SELECT 'visit_logs', COUNT(*) FROM visit_logs
UNION ALL SELECT 'appointments', COUNT(*) FROM appointments
UNION ALL SELECT 'patient_invoices', COUNT(*) FROM patient_invoices
UNION ALL SELECT 'invoices', COUNT(*) FROM invoices
UNION ALL SELECT 'clinic_subscriptions', COUNT(*) FROM clinic_subscriptions
UNION ALL SELECT 'modules', COUNT(*) FROM modules
UNION ALL SELECT 'clinic_modules', COUNT(*) FROM clinic_modules
UNION ALL SELECT 'patient_enquiries', COUNT(*) FROM patient_enquiries
UNION ALL SELECT 'enquiry_conversations', COUNT(*) FROM enquiry_conversations
UNION ALL SELECT 'direct_messages', COUNT(*) FROM direct_messages
UNION ALL SELECT 'clinic_knowledge_base', COUNT(*) FROM clinic_knowledge_base
UNION ALL SELECT 'clinic_automation_config', COUNT(*) FROM clinic_automation_config
UNION ALL SELECT 'whatsapp_logs', COUNT(*) FROM whatsapp_logs
UNION ALL SELECT 'whatsapp_templates', COUNT(*) FROM whatsapp_templates
UNION ALL SELECT 'staff_notifications', COUNT(*) FROM staff_notifications
UNION ALL SELECT 'support_queries', COUNT(*) FROM support_queries
UNION ALL SELECT 'activity_log', COUNT(*) FROM activity_log
UNION ALL SELECT 'treatment_packages', COUNT(*) FROM treatment_packages
UNION ALL SELECT 'photo_gallery', COUNT(*) FROM photo_gallery
UNION ALL SELECT 'care_instructions', COUNT(*) FROM care_instructions
UNION ALL SELECT 'retail_sales', COUNT(*) FROM retail_sales
UNION ALL SELECT 'tooth_chart_marks', COUNT(*) FROM tooth_chart_marks
UNION ALL SELECT 'treatment_plans', COUNT(*) FROM treatment_plans
UNION ALL SELECT 'lab_work_orders', COUNT(*) FROM lab_work_orders
UNION ALL SELECT 'recall_schedule', COUNT(*) FROM recall_schedule
UNION ALL SELECT 'therapist_roster_shifts', COUNT(*) FROM therapist_roster_shifts
UNION ALL SELECT 'rooms_bays', COUNT(*) FROM rooms_bays
UNION ALL SELECT 'room_bookings', COUNT(*) FROM room_bookings
UNION ALL SELECT 'wellness_packages', COUNT(*) FROM wellness_packages
UNION ALL SELECT 'campaigns', COUNT(*) FROM campaigns
UNION ALL SELECT 'body_chart_marks', COUNT(*) FROM body_chart_marks
UNION ALL SELECT 'exercise_programs', COUNT(*) FROM exercise_programs
UNION ALL SELECT 'token_queue', COUNT(*) FROM token_queue
UNION ALL SELECT 'prescriptions', COUNT(*) FROM prescriptions
UNION ALL SELECT 'chronic_care_plans', COUNT(*) FROM chronic_care_plans
UNION ALL SELECT 'lab_reports', COUNT(*) FROM lab_reports
UNION ALL SELECT 'skin_concern_tags', COUNT(*) FROM skin_concern_tags
UNION ALL SELECT 'xray_images', COUNT(*) FROM xray_images
UNION ALL SELECT 'procedure_price_list', COUNT(*) FROM procedure_price_list
UNION ALL SELECT 'clinic_services', COUNT(*) FROM clinic_services
UNION ALL SELECT 'physio_treatment_plans', COUNT(*) FROM physio_treatment_plans
UNION ALL SELECT 'physio_session_notes', COUNT(*) FROM physio_session_notes
UNION ALL SELECT 'physio_outcome_goals', COUNT(*) FROM physio_outcome_goals
UNION ALL SELECT 'physio_equipment_bays', COUNT(*) FROM physio_equipment_bays
UNION ALL SELECT 'physio_equipment_bookings', COUNT(*) FROM physio_equipment_bookings
UNION ALL SELECT 'vitals_log', COUNT(*) FROM vitals_log
UNION ALL SELECT 'referral_letters', COUNT(*) FROM referral_letters;

-- =============================================================================
-- TABLES INTENTIONALLY NOT CARRIED OVER FROM GYMAPP (and why):
--
-- members, gyms, leads, lead_conversations, gym_modules, gym_subscriptions,
-- gym_knowledge_base, gym_automation_config, notifications, queries
--   -> renamed above (see section headers), not separate tables.
--
-- client_profiles, diet_plans, weight_history, daily_goals, progress_log
--   -> DELETED. These held patient/member self-service data tied to a
--      logged-in Member role. ClinicBot has no patient login, so this
--      entire data model does not apply. Type-specific clinical records
--      (e.g. Physio exercise programs, Dental tooth chart) are built as
--      their own purpose-built tables per clinic type, not as a shared
--      generic "client profile" table.
--
-- branches
--   -> DELETED. This table existed in GymApp's schema but was never
--      actually used by any screen — multi-location chains were (and
--      still are, here, renamed) implemented via clinics.parent_clinic_id,
--      not this table.
-- =============================================================================
