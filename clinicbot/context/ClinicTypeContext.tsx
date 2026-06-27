import React, { createContext, useContext, ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useClinic } from '@/lib/hooks';
import {
  ClinicType,
  ClinicTypeConfig,
  getClinicTypeConfig,
  getScreensForRole,
  getPrimaryScreensForRole,
  getClinicToolsForRole,
  ClinicTypeScreen,
} from '@/constants/clinicTypes';

// ─────────────────────────────────────────────────────────────────────────
// ClinicTypeContext — the runtime switch described in the build brief.
//
// How it works:
// 1. Every row in `clinics` has a `clinic_type` column, set once at
//    onboarding by the Super Admin (Service version) and never changed
//    without reconfiguration.
// 2. This context reads the logged-in user's clinic_id, fetches that
//    clinic's clinic_type, and exposes it + the matching screen registry
//    from constants/clinicTypes.ts to the rest of the app.
// 3. app/(tabs)/_layout.tsx consumes `primaryScreens` to render a small
//    number of direct bottom tabs (the highest-frequency action per
//    role). app/(tabs)/more.tsx consumes `clinicToolsScreens` to render
//    the rest as a "Clinic Tools" section, opened as full-screen modals
//    — the same pattern already used for Billing/Modules/etc.
//
// This split exists because each clinic type now has 6 screens (matching
// the spec's per-type tables exactly), and putting all 6 as bottom tabs
// for every role would overload the tab bar. Only the single most-used
// screen per role renders as a direct tab; everything else is one extra
// tap away in More.
//
// Super Admin has no single clinic_type (they operate across all clinics),
// so `clinicType` is null for that role — this is expected and the
// Super Admin's tab set is not affected by this context.
// ─────────────────────────────────────────────────────────────────────────

interface ClinicTypeContextValue {
  clinicType: ClinicType | null;
  config: ClinicTypeConfig | null;
  /** all clinic-type screens visible to the current role (primary + Clinic Tools combined) */
  screensForRole: ClinicTypeScreen[];
  /** the subset that should render as direct bottom tabs */
  primaryScreens: ClinicTypeScreen[];
  /** the subset that belongs in More > Clinic Tools */
  clinicToolsScreens: ClinicTypeScreen[];
  loading: boolean;
}

const ClinicTypeContext = createContext<ClinicTypeContextValue>({
  clinicType: null,
  config: null,
  screensForRole: [],
  primaryScreens: [],
  clinicToolsScreens: [],
  loading: false,
});

export function ClinicTypeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  // Super Admin and unauthenticated states have no single clinic context.
  const clinicId = user && user.role !== 'super_admin' ? user.clinic_id : null;
  const { data: clinic, isLoading } = useClinic(clinicId);

  const clinicType = (clinic?.clinic_type as ClinicType) ?? null;
  const config = getClinicTypeConfig(clinicType);

  const isStaffRole = user && (user.role === 'clinic_admin' || user.role === 'doctor' || user.role === 'receptionist');
  const role = isStaffRole ? user!.role as 'clinic_admin' | 'doctor' | 'receptionist' : null;

  const screensForRole = role ? getScreensForRole(clinicType, role) : [];
  const primaryScreens = role ? getPrimaryScreensForRole(clinicType, role) : [];
  const clinicToolsScreens = role ? getClinicToolsForRole(clinicType, role) : [];

  return (
    <ClinicTypeContext.Provider
      value={{
        clinicType,
        config,
        screensForRole,
        primaryScreens,
        clinicToolsScreens,
        loading: !!clinicId && isLoading,
      }}
    >
      {children}
    </ClinicTypeContext.Provider>
  );
}

export function useClinicType() {
  return useContext(ClinicTypeContext);
}
