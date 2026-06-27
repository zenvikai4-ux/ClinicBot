// ─────────────────────────────────────────────────────────────────────────
// ClinicBot — Clinic Type Configuration Registry
// This is the foundation runtime switch: every clinic is created with one
// clinic_type (set once at onboarding, per spec section 6). This file is
// the single source of truth for what that means — which extra screens
// load, what each type's core entities are called in the UI, and which
// optional add-on modules are typically relevant.
//
// Nothing here touches auth or roles. Roles are global (super_admin /
// clinic_admin / doctor / receptionist) across all clinic types. Only the
// EXTRA screens and copy change per type.
//
// SCREEN COUNT: each clinic type has exactly 6 screens, matching the
// spec's per-type "Key screens" tables exactly (one screen per spec line
// item). This is a deliberate increase from an earlier 4-per-type pass
// that didn't match the spec tables closely enough.
//
// NAVIGATION: with 6 screens per type, putting all of them as direct
// bottom tabs would overload the tab bar for some roles (up to 12 tabs
// total once combined with universal screens). Each screen instead
// declares `primary: true | false`:
//   - primary screens render as direct bottom tabs (one per role per
//     type, the single highest-frequency action for that role)
//   - non-primary screens render inside More -> Clinic Tools, using the
//     same modal-section pattern as Billing/Modules/etc.
// ─────────────────────────────────────────────────────────────────────────

export type ClinicType = 'skin' | 'dental' | 'wellness' | 'physio' | 'gp';

export const CLINIC_TYPES: ClinicType[] = ['skin', 'dental', 'wellness', 'physio', 'gp'];

export type StaffRole = 'clinic_admin' | 'doctor' | 'receptionist';

export interface ClinicTypeScreen {
  /** unique key, used as the React component lookup key in More > Clinic Tools and in primary-tab routing */
  key: string;
  label: string;
  icon: string; // Ionicons name
  /** which roles can see this screen at all */
  roles: StaffRole[];
  /**
   * Which of `roles` see this screen as a direct bottom tab rather than
   * inside More > Clinic Tools. A screen can be primary for one role and
   * non-primary (Clinic Tools only) for another — e.g. Token Queue is
   * primary for both clinic_admin and receptionist in a GP clinic, but
   * a screen could just as easily be primary for only one role.
   */
  primaryFor: StaffRole[];
}

export interface ClinicTypeConfig {
  type: ClinicType;
  label: string;
  shortLabel: string;
  icon: string;
  accentColor: string;
  /** what the spec's "pain points" tables describe — shown in onboarding/help */
  tagline: string;
  /** the 6 core screens unique to this clinic type, matching the spec's per-type table exactly */
  screens: ClinicTypeScreen[];
  /** optional add-on modules relevant to this type — names must match `modules.name` rows */
  optionalModules: string[];
}

export const CLINIC_TYPE_CONFIG: Record<ClinicType, ClinicTypeConfig> = {
  skin: {
    type: 'skin',
    label: 'Skin / Aesthetics Clinic',
    shortLabel: 'Skin & Aesthetics',
    icon: 'sparkles-outline',
    accentColor: '#E07BAA',
    tagline: 'Treatment packages, before/after records, and skin concern tracking',
    screens: [
      { key: 'treatment-packages', label: 'Packages', icon: 'layers-outline', roles: ['clinic_admin', 'doctor', 'receptionist'], primaryFor: ['clinic_admin', 'receptionist'] },
      { key: 'session-tracker', label: 'Session Tracker', icon: 'person-outline', roles: ['clinic_admin', 'doctor', 'receptionist'], primaryFor: [] },
      { key: 'photo-gallery', label: 'Before/After', icon: 'images-outline', roles: ['doctor'], primaryFor: ['doctor'] },
      { key: 'skin-concern-tags', label: 'Concern Tags', icon: 'pricetag-outline', roles: ['clinic_admin', 'doctor', 'receptionist'], primaryFor: [] },
      { key: 'care-instructions', label: 'Care Notes', icon: 'document-text-outline', roles: ['clinic_admin', 'doctor'], primaryFor: [] },
      { key: 'retail-sales', label: 'Retail Sales', icon: 'pricetags-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: [] },
    ],
    optionalModules: [
      'Digital consent form',
      'Patch test reminder flow',
      'Membership and loyalty card',
      'Referral tracking',
    ],
  },
  dental: {
    type: 'dental',
    label: 'Dental Clinic',
    shortLabel: 'Dental',
    icon: 'medkit-outline',
    accentColor: '#5AC8E8',
    tagline: 'Digital tooth chart, treatment plan stages, and lab work tracking',
    screens: [
      { key: 'tooth-chart', label: 'Tooth Chart', icon: 'grid-outline', roles: ['doctor'], primaryFor: ['doctor'] },
      { key: 'treatment-plans', label: 'Treatment Plans', icon: 'list-outline', roles: ['clinic_admin', 'doctor'], primaryFor: ['clinic_admin'] },
      { key: 'lab-work', label: 'Lab Work', icon: 'flask-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: ['receptionist'] },
      { key: 'recall-board', label: 'Recall Board', icon: 'calendar-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: [] },
      { key: 'xray-upload', label: 'X-rays', icon: 'image-outline', roles: ['doctor'], primaryFor: [] },
      { key: 'cost-estimator', label: 'Cost Estimator', icon: 'calculator-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: [] },
    ],
    optionalModules: [
      'Insurance and TPA billing',
      'Aligner progress tracker',
      'Sterilization log',
      'Referral to specialist flow',
    ],
  },
  wellness: {
    type: 'wellness',
    label: 'Wellness / Spa Center',
    shortLabel: 'Wellness & Spa',
    icon: 'flower-outline',
    accentColor: '#8FBC8F',
    tagline: 'Therapist allocation, packages with expiry, and campaign scheduling',
    screens: [
      { key: 'therapist-roster', label: 'Therapist Roster', icon: 'people-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: ['clinic_admin'] },
      { key: 'room-availability', label: 'Rooms & Bays', icon: 'grid-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: ['receptionist'] },
      { key: 'packages', label: 'Packages', icon: 'gift-outline', roles: ['clinic_admin', 'doctor', 'receptionist'], primaryFor: ['doctor'] },
      { key: 'service-menu', label: 'Service Menu', icon: 'pricetags-outline', roles: ['clinic_admin'], primaryFor: [] },
      { key: 'expiry-alerts', label: 'Expiry Alerts', icon: 'alarm-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: [] },
      { key: 'campaign-scheduler', label: 'Campaigns', icon: 'megaphone-outline', roles: ['clinic_admin'], primaryFor: [] },
    ],
    optionalModules: [
      'Retail product sales',
      'Gift voucher management',
      'Post-visit satisfaction survey',
      'Corporate tie-up billing',
    ],
  },
  physio: {
    type: 'physio',
    label: 'Physiotherapy Clinic',
    shortLabel: 'Physiotherapy',
    icon: 'walk-outline',
    accentColor: '#E8A75A',
    tagline: 'Session-based treatment plans, body chart, and home exercise programs',
    screens: [
      { key: 'treatment-plans-physio', label: 'Treatment Plans', icon: 'list-outline', roles: ['clinic_admin', 'doctor'], primaryFor: ['doctor'] },
      { key: 'body-chart', label: 'Body Chart', icon: 'body-outline', roles: ['doctor'], primaryFor: [] },
      { key: 'exercise-programs', label: 'Exercise Programs', icon: 'fitness-outline', roles: ['doctor'], primaryFor: [] },
      { key: 'session-limits', label: 'Session Limits', icon: 'speedometer-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: ['clinic_admin'] },
      { key: 'outcome-tracking', label: 'Outcomes', icon: 'trending-up-outline', roles: ['clinic_admin', 'doctor'], primaryFor: [] },
      { key: 'equipment-bay', label: 'Equipment & Bays', icon: 'grid-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: ['receptionist'] },
    ],
    optionalModules: [
      'Insurance and TPA billing',
      'Referral from doctor flow',
      'Home visit scheduling',
    ],
  },
  gp: {
    type: 'gp',
    label: 'General / GP Clinic',
    shortLabel: 'General Practice',
    icon: 'pulse-outline',
    accentColor: '#6B8FE0',
    tagline: 'Live token queue, digital prescriptions, and chronic care follow-up',
    screens: [
      { key: 'token-queue', label: 'Token Queue', icon: 'time-outline', roles: ['clinic_admin', 'doctor', 'receptionist'], primaryFor: ['clinic_admin', 'receptionist'] },
      { key: 'prescriptions', label: 'Prescriptions', icon: 'document-text-outline', roles: ['doctor'], primaryFor: ['doctor'] },
      { key: 'chronic-care', label: 'Chronic Care', icon: 'heart-outline', roles: ['clinic_admin', 'doctor'], primaryFor: [] },
      { key: 'lab-reports', label: 'Lab Reports', icon: 'flask-outline', roles: ['clinic_admin', 'receptionist'], primaryFor: [] },
      { key: 'vitals-log', label: 'Vitals Log', icon: 'pulse-outline', roles: ['doctor', 'receptionist'], primaryFor: [] },
      { key: 'referral-letter', label: 'Referrals', icon: 'document-attach-outline', roles: ['clinic_admin', 'doctor'], primaryFor: [] },
    ],
    optionalModules: [
      'Pharmacy and medicine stock',
      'Home visit scheduling',
      'Multi-doctor slot management',
      'Health camp and drive management',
    ],
  },
};

export function getClinicTypeConfig(type: ClinicType | string | null | undefined): ClinicTypeConfig | null {
  if (!type) return null;
  return CLINIC_TYPE_CONFIG[type as ClinicType] ?? null;
}

/** All screens (primary + non-primary) visible to this role, in spec-table order. */
export function getScreensForRole(
  type: ClinicType | string | null | undefined,
  role: StaffRole
): ClinicTypeScreen[] {
  const config = getClinicTypeConfig(type);
  if (!config) return [];
  return config.screens.filter(s => s.roles.includes(role));
}

/** Only the screens that should render as direct bottom tabs for this role. */
export function getPrimaryScreensForRole(
  type: ClinicType | string | null | undefined,
  role: StaffRole
): ClinicTypeScreen[] {
  const config = getClinicTypeConfig(type);
  if (!config) return [];
  return config.screens.filter(s => s.roles.includes(role) && s.primaryFor.includes(role));
}

/** Only the screens that belong in More > Clinic Tools for this role (everything non-primary). */
export function getClinicToolsForRole(
  type: ClinicType | string | null | undefined,
  role: StaffRole
): ClinicTypeScreen[] {
  const config = getClinicTypeConfig(type);
  if (!config) return [];
  return config.screens.filter(s => s.roles.includes(role) && !s.primaryFor.includes(role));
}
