import { BlurView } from "expo-blur";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useClinicType } from "@/context/ClinicTypeContext";
import { Colors } from "@/constants/colors";

function TabIcon({ name, color, size = 22 }: { name: string; color: string; size?: number }) {
  return <Ionicons name={name as any} size={size} color={color} />;
}

// ─────────────────────────────────────────────────────────────────────────
// Tab layout — role + clinic-type aware.
//
// Roles and their core tabs (spec section 4 "User Roles" table):
//   Super Admin    — Clinics, Activity, Queries, Modules-adjacent screens
//                    live under More. No clinic_type scoping (cross-clinic).
//   Clinic Admin   — Dashboard, Appointments, Patients, Doctors,
//                     Patient Enquiries, Receptionist Inbox, [1 primary
//                     clinic-type screen], More
//   Doctor         — Dashboard, Appointments, My Patients,
//                     [1 primary clinic-type screen], More
//   Receptionist   — Dashboard, Appointments, Patients (front-desk view),
//                     Receptionist Inbox, [1 primary clinic-type screen],
//                     More — explicitly NOT enquiries pipeline management
//                     or staff management (front-desk operations only)
//
// Each clinic type now has 6 type-specific screens (matching the spec's
// per-type tables exactly), but only ONE of those 6 is ever "primary" for
// a given role — the single highest-frequency action for that role (see
// constants/clinicTypes.ts's `primaryFor` field). That one screen gets a
// direct bottom tab via the single "type-primary" route below. The
// remaining 5 screens render inside More > Clinic Tools instead —
// putting all 6 as bottom tabs would overload the tab bar (some roles
// would otherwise carry 8+ tabs total once combined with universal
// screens).
// ─────────────────────────────────────────────────────────────────────────
export default function TabLayout() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { primaryScreens, loading: clinicTypeLoading } = useClinicType();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [user, loading]);

  if (loading || !user || clinicTypeLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.background, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  const isAdmin = user.role === "super_admin";
  const isClinicAdmin = user.role === "clinic_admin";
  const isDoctor = user.role === "doctor";
  const isReceptionist = user.role === "receptionist";
  const isStaffOfAClinic = isClinicAdmin || isDoctor || isReceptionist;

  // Exactly one primary clinic-type screen per role (verified in
  // constants/clinicTypes.ts — every role has 0 or 1, never more).
  const primaryScreen = primaryScreens[0] ?? null;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.tabBarInactive,
        headerShown: false,
        tabBarStyle: {
          position: "absolute",
          backgroundColor: Platform.OS === "ios" ? "transparent" : Colors.tabBar,
          borderTopWidth: 1,
          borderTopColor: Colors.border,
          elevation: 0,
        },
        tabBarBackground: () =>
          Platform.OS === "ios" ? (
            <BlurView intensity={80} tint="dark" style={StyleSheet.absoluteFill} />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: Colors.tabBar }]} />
          ),
        tabBarLabelStyle: { fontFamily: "Inter_500Medium", fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Dashboard",
          tabBarIcon: ({ color }) => <TabIcon name="home-outline" color={color} />,
        }}
      />

      {/* ── Appointments board — all clinic staff roles ── */}
      <Tabs.Screen
        name="appointments"
        options={{
          href: isStaffOfAClinic ? undefined : null,
          title: "Appointments",
          tabBarIcon: ({ color }) => <TabIcon name="calendar-outline" color={color} />,
        }}
      />

      {/* ── Patients — universal core screen, all clinic staff roles ── */}
      <Tabs.Screen
        name="patients"
        options={{
          href: isStaffOfAClinic ? undefined : null,
          title: "Patients",
          tabBarIcon: ({ color }) => <TabIcon name="people-outline" color={color} />,
        }}
      />

      {/* ── My Patients — Doctor's own assigned patients ── */}
      <Tabs.Screen
        name="my-patients"
        options={{
          href: isDoctor ? undefined : null,
          title: "My Patients",
          tabBarIcon: ({ color }) => <TabIcon name="person-outline" color={color} />,
        }}
      />

      {/* ── Patient Enquiries (lead pipeline) — Admin only ── */}
      <Tabs.Screen
        name="patient-enquiries"
        options={{
          href: isClinicAdmin ? undefined : null,
          title: "Enquiries",
          tabBarIcon: ({ color }) => <TabIcon name="person-add-outline" color={color} />,
        }}
      />

      {/* ── Doctors — staff management, Admin only ── */}
      <Tabs.Screen
        name="doctors"
        options={{
          href: isClinicAdmin ? undefined : null,
          title: "Doctors",
          tabBarIcon: ({ color }) => <TabIcon name="medkit-outline" color={color} />,
        }}
      />

      {/* ── Receptionist WhatsApp Inbox — Receptionist + Admin ── */}
      <Tabs.Screen
        name="inbox"
        options={{
          href: (isReceptionist || isClinicAdmin) ? undefined : null,
          title: "Inbox",
          tabBarIcon: ({ color }) => <TabIcon name="chatbubbles-outline" color={color} />,
        }}
      />

      {/* ── The ONE primary clinic-type-specific tab for this role ── */}
      <Tabs.Screen
        name="type-primary"
        options={{
          href: primaryScreen ? undefined : null,
          title: primaryScreen?.label ?? "Tool",
          tabBarIcon: ({ color }) => <TabIcon name={(primaryScreen?.icon as any) ?? "apps-outline"} color={color} />,
        }}
      />

      {/* ── Super Admin tabs — cross-clinic, no clinic_type scoping ── */}
      <Tabs.Screen
        name="clinics"
        options={{
          href: isAdmin ? undefined : null,
          title: "Clinics",
          tabBarIcon: ({ color }) => <TabIcon name="business-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          href: isAdmin ? undefined : null,
          title: "Activity",
          tabBarIcon: ({ color }) => <TabIcon name="pulse-outline" color={color} />,
        }}
      />
      <Tabs.Screen
        name="querylog"
        options={{
          href: isAdmin ? undefined : null,
          title: "Queries",
          tabBarIcon: ({ color }) => <TabIcon name="help-circle-outline" color={color} />,
        }}
      />

      {/* ── More tab - always visible, all roles ── */}
      <Tabs.Screen
        name="more"
        options={{
          title: "More",
          tabBarIcon: ({ color }) => <TabIcon name="ellipsis-horizontal-circle-outline" color={color} />,
        }}
      />
    </Tabs>
  );
}
