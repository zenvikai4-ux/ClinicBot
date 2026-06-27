import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { useAuth } from '@/context/AuthContext';
import { useClinicType } from '@/context/ClinicTypeContext';
import {
  usePatientEnquiries, usePatients, useDoctors, useClinics,
  useActivityLog, useDoctorPatients,
  useStaffNotifications,
  useAppointmentsToday, useClinicTypeStat,
} from '@/lib/hooks';
import { StatCard } from '@/components/StatCard';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// ─────────────────────────────────────────────────────────────────────────
// Dashboard — 4 roles, 4 dashboards. There is no patient/member dashboard
// at all — that entire branch from GymApp's index.tsx (MemberDashboard)
// has been removed, not adapted, per the hard rule on patient access.
// ─────────────────────────────────────────────────────────────────────────

function NotifBell({ unreadCount }: { unreadCount: number }) {
  return (
    <View>
      <Ionicons name="notifications-outline" size={22} color={Colors.text} />
      {unreadCount > 0 && (
        <View style={{ position: 'absolute', top: -4, right: -4, backgroundColor: Colors.danger, borderRadius: 8, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 9, color: '#fff' }}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
        </View>
      )}
    </View>
  );
}

// ── Clinic Admin dashboard ───────────────────────────────────────────────
function ClinicAdminDashboard() {
  const { user } = useAuth();
  const { config, clinicType } = useClinicType();
  const tabBarHeight = useTabBarHeight();
  const { data: enquiries = [], refetch: refEnq, isRefetching: refE } = usePatientEnquiries(user?.clinic_id);
  const { data: patients = [], refetch: refPat, isRefetching: refP } = usePatients(user?.clinic_id);
  const { data: activity = [], refetch: refAct } = useActivityLog(user?.clinic_id);
  const { data: notifs = [] } = useStaffNotifications(user?.id, user?.clinic_id);
  const { data: todayAppts = [] } = useAppointmentsToday(user?.clinic_id);
  const { data: typeStat } = useClinicTypeStat(user?.clinic_id, clinicType);

  const newEnquiries = enquiries.filter((e: any) => e.status === 'new' || e.status === 'ai_chatting').length;
  const handoffEnquiries = enquiries.filter((e: any) => e.status === 'handoff').length;
  const unreadCount = notifs.filter((n: any) => !n.is_read).length;

  const onRefresh = () => { refEnq(); refPat(); refAct(); };

  const alerts: { msg: string; color: string }[] = [];
  if (handoffEnquiries > 0) alerts.push({ msg: `${handoffEnquiries} enquiry(s) waiting for your reply`, color: '#E1306C' });
  if (newEnquiries > 0) alerts.push({ msg: `${newEnquiries} new enquiries being handled by AI`, color: Colors.info });

  return (
    <>
      <ScreenHeader
        title="Dashboard"
        subtitle={`Welcome back, ${user?.name?.split(' ')[0]}${config ? ` · ${config.shortLabel}` : ''}`}
        rightAction={{ icon: <NotifBell unreadCount={unreadCount} />, onPress: () => {} }}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + 20 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refE || refP} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        <View style={styles.statsSection}>
          <View style={styles.statsGrid}>
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/appointments' as any)}>
              <StatCard label="Today's Appointments" value={todayAppts.length} color={Colors.primary} />
            </Pressable>
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/patients' as any)}>
              <StatCard label="Total Patients" value={patients.length} color={Colors.info} />
            </Pressable>
          </View>
          <View style={styles.statsGrid}>
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/patient-enquiries' as any)}>
              <StatCard label="New Enquiries" value={newEnquiries} color={Colors.warning} />
            </Pressable>
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/patient-enquiries' as any)}>
              <StatCard label="Needs Reply" value={handoffEnquiries} color="#E1306C" />
            </Pressable>
          </View>
          {!!typeStat?.label && (
            <View style={styles.statsGrid}>
              <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/more' as any)}>
                <StatCard label={typeStat.label} value={typeStat.value} color={config?.accentColor ?? Colors.purple} />
              </Pressable>
            </View>
          )}
        </View>

        {alerts.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.warning} />
              <Text style={styles.sectionTitle}>Alerts</Text>
            </View>
            {alerts.map((a, i) => (
              <View key={i} style={styles.alertRow}>
                <View style={[styles.dot, { backgroundColor: a.color }]} />
                <Text style={styles.alertText}>{a.msg}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          {[
            { label: 'Appointments Board', icon: 'calendar-outline', route: '/(tabs)/appointments', color: Colors.primary },
            { label: 'Manage Patients', icon: 'people-outline', route: '/(tabs)/patients', color: Colors.info },
            { label: 'Patient Enquiries', icon: 'person-add-outline', route: '/(tabs)/patient-enquiries', color: Colors.warning },
            { label: 'Manage Doctors', icon: 'medkit-outline', route: '/(tabs)/doctors', color: Colors.purple },
            { label: 'WhatsApp Inbox', icon: 'chatbubbles-outline', route: '/(tabs)/inbox', color: '#25D366' },
          ].map(item => (
            <Pressable
              key={item.label}
              style={({ pressed }) => [styles.actionCard, pressed && { opacity: 0.7 }]}
              onPress={() => { Haptics.selectionAsync(); router.push(item.route as any); }}
            >
              <View style={[styles.actionIcon, { backgroundColor: item.color + '20' }]}>
                <Ionicons name={item.icon as any} size={18} color={item.color} />
              </View>
              <Text style={styles.actionLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </Pressable>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            <Pressable onPress={() => router.push('/(tabs)/more' as any)}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          </View>
          {activity.slice(0, 6).map((a: any) => (
            <View key={a.id} style={styles.activityRow}>
              <Text style={styles.activityText} numberOfLines={1}>
                {a.actor_name}: {a.action}{a.details ? ` — ${a.details}` : ''}
              </Text>
              <Text style={styles.activityDate}>{new Date(a.created_at).toLocaleDateString()}</Text>
            </View>
          ))}
          {activity.length === 0 && <Text style={styles.emptyText}>No recent activity</Text>}
        </View>
      </ScrollView>
    </>
  );
}

// ── Super Admin dashboard ─────────────────────────────────────────────
function AdminDashboard() {
  const tabBarHeight = useTabBarHeight();
  const { data: clinics = [], refetch: refClinics, isRefetching } = useClinics();
  const { data: enquiries = [] } = usePatientEnquiries();
  const { data: doctors = [] } = useDoctors();
  const { data: activity = [], refetch: refAct } = useActivityLog();

  const activeClinics = clinics.filter((c: any) => c.is_active).length;
  const onRefresh = () => { refClinics(); refAct(); };

  const navCards = [
    { label: 'Clinics', sub: `${clinics.length} total`, icon: 'business-outline', color: Colors.primary, route: '/(tabs)/clinics' },
    { label: 'Activity Log', sub: `${activity.length} events`, icon: 'pulse-outline', color: Colors.info, route: '/(tabs)/activity' },
    { label: 'Query Log', sub: 'Support tickets', icon: 'help-circle-outline', color: Colors.warning, route: '/(tabs)/querylog' },
    { label: 'Modules', sub: 'Manage features', icon: 'grid-outline', color: Colors.purple, route: '/(tabs)/more' },
    { label: 'Billing', sub: 'Invoices', icon: 'card-outline', color: Colors.info, route: '/(tabs)/more' },
    { label: 'WhatsApp', sub: 'Connections', icon: 'logo-whatsapp', color: '#25D366', route: '/(tabs)/more' },
  ];

  return (
    <>
      <ScreenHeader title="Platform Overview" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + 20 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        <View style={styles.statsSection}>
          <View style={styles.statsGrid}>
            <Pressable style={{ flex: 1 }} onPress={() => { Haptics.selectionAsync(); router.push('/(tabs)/clinics' as any); }}>
              <StatCard label="Total Clinics" value={clinics.length} color={Colors.primary} />
            </Pressable>
            <Pressable style={{ flex: 1 }} onPress={() => { Haptics.selectionAsync(); router.push('/(tabs)/clinics' as any); }}>
              <StatCard label="Active Clinics" value={activeClinics} color={Colors.info} />
            </Pressable>
          </View>
          <View style={styles.statsGrid}>
            <Pressable style={{ flex: 1 }} onPress={() => { Haptics.selectionAsync(); router.push('/(tabs)/activity' as any); }}>
              <StatCard label="Total Enquiries" value={enquiries.length} color={Colors.warning} />
            </Pressable>
            <Pressable style={{ flex: 1 }}>
              <StatCard label="Doctors" value={doctors.length} color={Colors.purple} />
            </Pressable>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Access</Text>
          {navCards.map(item => (
            <Pressable
              key={item.label}
              style={({ pressed }) => [styles.actionCard, pressed && { opacity: 0.7 }]}
              onPress={() => { Haptics.selectionAsync(); router.push(item.route as any); }}
            >
              <View style={[styles.actionIcon, { backgroundColor: item.color + '20' }]}>
                <Ionicons name={item.icon as any} size={18} color={item.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.actionLabel}>{item.label}</Text>
                <Text style={styles.actionSub}>{item.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </Pressable>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recent Activity</Text>
            <Pressable onPress={() => router.push('/(tabs)/activity' as any)}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          </View>
          {activity.slice(0, 6).map((a: any) => (
            <View key={a.id} style={styles.activityRow}>
              <Text style={styles.activityText} numberOfLines={1}>{a.actor_name}: {a.action}</Text>
              <Text style={styles.activityDate}>{new Date(a.created_at).toLocaleDateString()}</Text>
            </View>
          ))}
          {activity.length === 0 && <Text style={styles.emptyText}>No recent activity</Text>}
        </View>
      </ScrollView>
    </>
  );
}

// ── Doctor dashboard ──────────────────────────────────────────────────
function DoctorDashboard() {
  const { user } = useAuth();
  const { config, clinicType } = useClinicType();
  const tabBarHeight = useTabBarHeight();
  const { data: patients = [], refetch, isRefetching } = useDoctorPatients(user?.clinic_id, user?.id);
  const { data: notifs = [] } = useStaffNotifications(user?.id, user?.clinic_id);
  const { data: todayAppts = [] } = useAppointmentsToday(user?.clinic_id, user?.id);
  const { data: typeStat } = useClinicTypeStat(user?.clinic_id, clinicType);
  const unreadCount = notifs.filter((n: any) => !n.is_read).length;

  return (
    <>
      <ScreenHeader
        title="My Dashboard"
        subtitle={`Hello, Dr. ${user?.name?.split(' ')[0]}`}
        rightAction={{ icon: <NotifBell unreadCount={unreadCount} />, onPress: () => {} }}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + 20 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={Colors.primary} />}
      >
        <View style={styles.statsGrid}>
          <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/appointments' as any)}>
            <StatCard label="Today's Queue" value={todayAppts.length} color={Colors.primary} />
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/my-patients' as any)}>
            <StatCard label="My Patients" value={patients.length} color={Colors.info} />
          </Pressable>
        </View>
        {!!typeStat?.label && (
          <View style={styles.statsGrid}>
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/more' as any)}>
              <StatCard label={typeStat.label} value={typeStat.value} color={config?.accentColor ?? Colors.purple} />
            </Pressable>
          </View>
        )}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          {[
            { label: "Today's Appointments", icon: 'calendar-outline', route: '/(tabs)/appointments', color: Colors.primary },
            { label: 'My Patients', icon: 'people-outline', route: '/(tabs)/my-patients', color: Colors.info },
            { label: 'Send Query', icon: 'help-circle-outline', route: '/(tabs)/more', color: Colors.warning },
          ].map(item => (
            <Pressable
              key={item.label}
              style={({ pressed }) => [styles.actionCard, pressed && { opacity: 0.7 }]}
              onPress={() => { Haptics.selectionAsync(); router.push(item.route as any); }}
            >
              <View style={[styles.actionIcon, { backgroundColor: item.color + '20' }]}>
                <Ionicons name={item.icon as any} size={18} color={item.color} />
              </View>
              <Text style={styles.actionLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

// ── Receptionist dashboard (NEW — GymApp had no equivalent role) ────────
function ReceptionistDashboard() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const { data: todayAppts = [], refetch, isRefetching } = useAppointmentsToday(user?.clinic_id);
  const { data: notifs = [] } = useStaffNotifications(user?.id, user?.clinic_id);
  const unreadCount = notifs.filter((n: any) => !n.is_read).length;
  const waitingCount = todayAppts.filter((a: any) => a.status === 'scheduled' || a.status === 'confirmed').length;

  return (
    <>
      <ScreenHeader
        title="Front Desk"
        subtitle={`Hello, ${user?.name?.split(' ')[0]}`}
        rightAction={{ icon: <NotifBell unreadCount={unreadCount} />, onPress: () => {} }}
      />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + 20 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={Colors.primary} />}
      >
        <View style={styles.statsGrid}>
          <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/appointments' as any)}>
            <StatCard label="Today's Appointments" value={todayAppts.length} color={Colors.primary} />
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => router.push('/(tabs)/appointments' as any)}>
            <StatCard label="Waiting" value={waitingCount} color={Colors.warning} />
          </Pressable>
        </View>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          {[
            { label: 'Appointments Board', icon: 'calendar-outline', route: '/(tabs)/appointments', color: Colors.primary },
            { label: 'Patients', icon: 'people-outline', route: '/(tabs)/patients', color: Colors.info },
            { label: 'WhatsApp Inbox', icon: 'chatbubbles-outline', route: '/(tabs)/inbox', color: '#25D366' },
          ].map(item => (
            <Pressable
              key={item.label}
              style={({ pressed }) => [styles.actionCard, pressed && { opacity: 0.7 }]}
              onPress={() => { Haptics.selectionAsync(); router.push(item.route as any); }}
            >
              <View style={[styles.actionIcon, { backgroundColor: item.color + '20' }]}>
                <Ionicons name={item.icon as any} size={18} color={item.color} />
              </View>
              <Text style={styles.actionLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </>
  );
}

export default function DashboardScreen() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role === 'super_admin') return <AdminDashboard />;
  if (user.role === 'doctor') return <DoctorDashboard />;
  if (user.role === 'receptionist') return <ReceptionistDashboard />;
  return <ClinicAdminDashboard />;
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, gap: 12 },
  statsSection: { gap: 10 },
  statsGrid: { flexDirection: 'row', gap: 10 },
  section: {
    backgroundColor: Colors.card, borderRadius: 14,
    padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  seeAll: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.primary },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.border },
  dot: { width: 7, height: 7, borderRadius: 4 },
  alertText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, flex: 1 },
  activityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.border },
  activityText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, flex: 1, marginRight: 8 },
  activityDate: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center', paddingVertical: 12 },
  actionCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 10, backgroundColor: Colors.secondary },
  actionIcon: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  actionLabel: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.text, flex: 1 },
  actionSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, marginTop: 1 },
});
