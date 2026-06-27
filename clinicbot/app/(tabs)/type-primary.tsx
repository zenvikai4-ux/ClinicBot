import React from 'react';
import { useClinicType } from '@/context/ClinicTypeContext';
import { ScreenComingSoon } from '@/components/ScreenComingSoon';
import TreatmentPackagesScreen from '@/screens/skin/TreatmentPackagesScreen';
import PhotoGalleryScreen from '@/screens/skin/PhotoGalleryScreen';
import ToothChartScreen from '@/screens/dental/ToothChartScreen';
import TreatmentPlansScreen from '@/screens/dental/TreatmentPlansScreen';
import LabWorkScreen from '@/screens/dental/LabWorkScreen';
import TherapistRosterScreen from '@/screens/wellness/TherapistRosterScreen';
import RoomAvailabilityScreen from '@/screens/wellness/RoomAvailabilityScreen';
import PackagesScreen from '@/screens/wellness/PackagesScreen';
import PhysioTreatmentPlansScreen from '@/screens/physio/PhysioTreatmentPlansScreen';
import SessionLimitsScreen from '@/screens/physio/SessionLimitsScreen';
import EquipmentBayScreen from '@/screens/physio/EquipmentBayScreen';
import TokenQueueScreen from '@/screens/gp/TokenQueueScreen';
import PrescriptionsScreen from '@/screens/gp/PrescriptionsScreen';

// ─────────────────────────────────────────────────────────────────────────
// The ONE stable route for a role's primary clinic-type screen (see
// constants/clinicTypes.ts `primaryFor` and context/ClinicTypeContext.tsx
// `primaryScreens`). Every role has exactly 0 or 1 primary screen, so a
// single route file is enough — no positional-slot indirection needed
// the way the old 4-slot type-screen-N.tsx system required.
//
// Screen components are imported and registered here as each clinic
// type is built — see screens/<type>/*.tsx.
// ─────────────────────────────────────────────────────────────────────────
export default function TypePrimaryScreen() {
  const { primaryScreens } = useClinicType();
  const screen = primaryScreens[0] ?? null;

  switch (screen?.key) {
    // Skin
    case 'treatment-packages': return <TreatmentPackagesScreen />;
    case 'photo-gallery': return <PhotoGalleryScreen />;
    // Dental
    case 'tooth-chart': return <ToothChartScreen />;
    case 'treatment-plans': return <TreatmentPlansScreen />;
    case 'lab-work': return <LabWorkScreen />;
    // Wellness
    case 'therapist-roster': return <TherapistRosterScreen />;
    case 'room-availability': return <RoomAvailabilityScreen />;
    case 'packages': return <PackagesScreen />;
    // Physio
    case 'treatment-plans-physio': return <PhysioTreatmentPlansScreen />;
    case 'session-limits': return <SessionLimitsScreen />;
    case 'equipment-bay': return <EquipmentBayScreen />;
    // GP
    case 'token-queue': return <TokenQueueScreen />;
    case 'prescriptions': return <PrescriptionsScreen />;
    default:
      return <ScreenComingSoon screen={screen} />;
  }
}
