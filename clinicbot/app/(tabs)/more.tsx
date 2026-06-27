import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, Pressable, Switch,
  ActivityIndicator, TextInput, Modal, Alert, Image,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import {
  usePatientEnquiries, usePatients, useDoctors, useReceptionists,
  useInsertActivity, useClinics, useUpdateClinic,
  useInvoices, useInsertInvoice, useUpdateInvoice,
  useClinicSubscriptions, useInsertClinicSubscription, useUpdateClinicSubscription, useDeleteClinicSubscription,
  useModules, useClinicModules, useUpsertClinicModule,
  useWhatsappLogs, useInsertWhatsappLog,
  useWhatsappTemplates, useUpdateWhatsappTemplate,
  useClinicSubscriptionByClinic,
  useBroadcastWhatsApp, useInsertSupportQuery, useInsertStaffNotification,
  useClinic, useClinicBroadcastUsage,
  useInsertModule, useUpdateModule, useDeleteModule,
  useAutoInvoice, useClinicModulePrice, useClinicStats, useLatestInvoice, useUpsertClinicSubscription,
  useClinicKnowledge, useUpsertClinicKnowledge,
  useClinicAutomationConfig, useUpsertClinicAutomationConfig,
  useEnabledModules, useInsertStaff,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import { CLINIC_TYPE_CONFIG, ClinicType } from '@/constants/clinicTypes';
import { useClinicType } from '@/context/ClinicTypeContext';
import SessionTrackerScreen from '@/screens/skin/SessionTrackerScreen';
import SkinConcernTagsScreen from '@/screens/skin/SkinConcernTagsScreen';
import CareInstructionsScreen from '@/screens/skin/CareInstructionsScreen';
import RetailSalesScreen from '@/screens/skin/RetailSalesScreen';
import RecallBoardScreen from '@/screens/dental/RecallBoardScreen';
import XrayUploadScreen from '@/screens/dental/XrayUploadScreen';
import CostEstimatorScreen from '@/screens/dental/CostEstimatorScreen';
import ServiceMenuBuilderScreen from '@/screens/wellness/ServiceMenuBuilderScreen';
import ExpiryAlertsScreen from '@/screens/wellness/ExpiryAlertsScreen';
import CampaignSchedulerScreen from '@/screens/wellness/CampaignSchedulerScreen';
import BodyChartScreen from '@/screens/physio/BodyChartScreen';
import ExerciseProgramsScreen from '@/screens/physio/ExerciseProgramsScreen';
import OutcomeTrackingScreen from '@/screens/physio/OutcomeTrackingScreen';
import ChronicCareScreen from '@/screens/gp/ChronicCareScreen';
import LabReportsScreen from '@/screens/gp/LabReportsScreen';
import VitalsLogScreen from '@/screens/gp/VitalsLogScreen';
import ReferralLetterScreen from '@/screens/gp/ReferralLetterScreen';
import * as Haptics from 'expo-haptics';
import { supabase } from '@/lib/supabase';

export default function MoreScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const tabBarHeight = useTabBarHeight();
  const { clinicToolsScreens, config: clinicTypeConfig } = useClinicType();
  const [loggingOut, setLoggingOut] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [activeToolKey, setActiveToolKey] = useState<string | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);

  const doSignOut = async () => {
    setShowSignOutConfirm(false);
    setLoggingOut(true);
    try {
      await logout();
    } catch (_) {}
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace('/login');
  };

  const handleLogout = () => {
    setShowSignOutConfirm(true);
  };

  const isAdmin = user?.role === 'super_admin';
  const isClinicAdmin = user?.role === 'clinic_admin';
  const isDoctor = user?.role === 'doctor';
  const isReceptionist = user?.role === 'receptionist';

  const sections: { key: string; label: string; icon: string; color: string }[] = [];

  if (isAdmin) {
    sections.push(
      { key: 'clinic_analytics', label: 'Clinic Analytics', icon: 'bar-chart-outline', color: Colors.info },
      { key: 'branches', label: 'Clinic Branches', icon: 'map-outline', color: Colors.primary },
      { key: 'my_modules', label: 'Clinic Modules', icon: 'layers-outline', color: Colors.purple },
      { key: 'estimation', label: 'Estimation Calculator', icon: 'calculator-outline', color: Colors.warning },
      { key: 'whatsapp', label: 'WhatsApp', icon: 'logo-whatsapp', color: '#25D366' },
      { key: 'billing', label: 'Billing', icon: 'card-outline', color: Colors.info },
    );
  }

  if (isClinicAdmin) {
    sections.push(
      { key: 'analytics', label: 'Analytics', icon: 'bar-chart-outline', color: Colors.info },
      { key: 'branches', label: 'My Branches', icon: 'map-outline', color: Colors.primary },
      { key: 'broadcast_whatsapp', label: 'Patient Campaigns', icon: 'logo-whatsapp', color: '#25D366' },
      { key: 'staff', label: 'Staff (Receptionists)', icon: 'people-outline', color: Colors.warning },
      { key: 'my_modules', label: 'My Modules', icon: 'grid-outline', color: Colors.purple },
      { key: 'clinic_knowledge', label: 'Clinic Knowledge Base', icon: 'book-outline', color: Colors.warning },
      { key: 'automation_config', label: 'Automation Settings', icon: 'flash-outline', color: '#E1306C' },
    );
  }

  // ── Clinic Tools — the 5 non-primary clinic-type screens for this role.
  // Shown for any staff role (Admin, Doctor, Receptionist) that has at
  // least one. The single PRIMARY screen per role already has its own
  // bottom tab (see app/(tabs)/_layout.tsx) and does not appear here.
  if ((isClinicAdmin || isDoctor || isReceptionist) && clinicToolsScreens.length > 0) {
    sections.push({
      key: 'clinic_tools',
      label: `${clinicTypeConfig?.shortLabel ?? 'Clinic'} Tools`,
      icon: (clinicTypeConfig?.icon as string) ?? 'construct-outline',
      color: clinicTypeConfig?.accentColor ?? Colors.primary,
    });
  }

  if (isDoctor || isReceptionist) {
    sections.push(
      { key: 'send_query', label: 'Send a Query', icon: 'help-circle-outline', color: Colors.info },
    );
  }

  const roleLabel =
    user?.role === 'super_admin' ? 'Super Admin'
    : user?.role === 'clinic_admin' ? 'Clinic Admin'
    : user?.role === 'doctor' ? 'Doctor'
    : 'Receptionist';

  const roleColor =
    user?.role === 'super_admin' ? Colors.purple
    : user?.role === 'clinic_admin' ? Colors.primary
    : user?.role === 'doctor' ? Colors.warning
    : Colors.info;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <ScreenHeader title="More" subtitle={user?.name} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.userCard}>
          <View style={[styles.userAvatar, { backgroundColor: roleColor + '22' }]}>
            <Text style={[styles.userAvatarText, { color: roleColor }]}>{(user?.name || 'U')[0]}</Text>
          </View>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{user?.name}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
          </View>
          <View style={[styles.roleBadge, { backgroundColor: roleColor + '15', borderColor: roleColor + '40' }]}>
            <Text style={[styles.roleText, { color: roleColor }]}>{roleLabel}</Text>
          </View>
        </View>

        {sections.map(section => (
          <Pressable
            key={section.key}
            style={({ pressed }) => [styles.menuItem, pressed && { opacity: 0.75 }]}
            onPress={() => { Haptics.selectionAsync(); setActiveSection(section.key); }}
          >
            <View style={[styles.menuIcon, { backgroundColor: section.color + '20' }]}>
              <Ionicons name={section.icon as any} size={20} color={section.color} />
            </View>
            <Text style={styles.menuLabel}>{section.label}</Text>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </Pressable>
        ))}

        <View style={styles.divider} />

        <Pressable
          style={({ pressed }) => [styles.menuItem, pressed && { opacity: 0.75 }, loggingOut && { opacity: 0.6 }]}
          onPress={handleLogout}
          disabled={loggingOut}
        >
          <View style={[styles.menuIcon, { backgroundColor: Colors.dangerMuted }]}>
            {loggingOut
              ? <ActivityIndicator size="small" color={Colors.danger} />
              : <Ionicons name="log-out-outline" size={20} color={Colors.danger} />}
          </View>
          <Text style={[styles.menuLabel, { color: Colors.danger }]}>
            {loggingOut ? 'Signing out...' : 'Sign Out'}
          </Text>
        </Pressable>
      </ScrollView>

      <Modal visible={activeSection === 'branches'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <BranchesSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'analytics'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <AnalyticsSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'clinic_analytics'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <ClinicAnalyticsSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'modules'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <ModulesSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'whatsapp'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        {isAdmin
          ? <WhatsAppAdminSection onClose={() => setActiveSection(null)} />
          : <WhatsAppOwnerSection onClose={() => setActiveSection(null)} />}
      </Modal>
      <Modal visible={activeSection === 'billing'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <BillingSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'broadcast_whatsapp'} animationType="slide" transparent onRequestClose={() => setActiveSection(null)}>
        <BroadcastWhatsAppModal onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'staff'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <StaffSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'send_query'} animationType="slide" transparent onRequestClose={() => setActiveSection(null)}>
        <SendQueryModal onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'estimation'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <EstimationCalculator onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'my_modules'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        {isAdmin
          ? <ModulesSection onClose={() => setActiveSection(null)} />
          : <MyModulesSection onClose={() => setActiveSection(null)} />}
      </Modal>
      <Modal visible={activeSection === 'clinic_knowledge'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <ClinicKnowledgeSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'automation_config'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <AutomationConfigSection onClose={() => setActiveSection(null)} />
      </Modal>
      <Modal visible={activeSection === 'clinic_tools'} animationType="slide" onRequestClose={() => setActiveSection(null)}>
        <ClinicToolsSection onClose={() => setActiveSection(null)} />
      </Modal>

      <Modal visible={showSignOutConfirm} transparent animationType="fade" onRequestClose={() => setShowSignOutConfirm(false)}>
        <View style={signOutModal.overlay}>
          <View style={signOutModal.card}>
            <View style={signOutModal.iconWrap}>
              <Ionicons name="log-out-outline" size={28} color={Colors.danger} />
            </View>
            <Text style={signOutModal.title}>Sign Out</Text>
            <Text style={signOutModal.message}>Are you sure you want to sign out of your account?</Text>
            <View style={signOutModal.buttons}>
              <Pressable style={signOutModal.cancelBtn} onPress={() => setShowSignOutConfirm(false)}>
                <Text style={signOutModal.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={signOutModal.confirmBtn} onPress={doSignOut} disabled={loggingOut}>
                {loggingOut
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={signOutModal.confirmText}>Sign Out</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function SectionHeader({ title, onClose }: { title: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[section.header, { paddingTop: insets.top + 12 }]}>
      <Text style={section.headerTitle}>{title}</Text>
      <Pressable onPress={onClose} style={section.closeBtn}>
        <Ionicons name="close" size={22} color={Colors.text} />
      </Pressable>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Branches — confirmed approach: Super Admin creates branch clinics
// (new `clinics` rows with parent_clinic_id, each with its own admin
// login). Clinic Admin can only VIEW their branches, never create one —
// the "Add Branch" control below is gated to isAdmin specifically, not
// just "logged in and has a clinic selected" the way GymApp's version
// was (which let an owner viewing their own gym reach the same Add
// button by accident). That gap is closed here on purpose.
// ─────────────────────────────────────────────────────────────────────────
function ClinicPicker({ clinics, value, onChange }: { clinics: any[]; value: string; onChange: (id: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {clinics.map((c: any) => (
          <Pressable
            key={c.id}
            style={[section.pickerChip, value === c.id && section.pickerChipActive]}
            onPress={() => onChange(c.id)}
          >
            <Text style={[section.pickerChipText, value === c.id && section.pickerChipTextActive]}>{c.name}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function BranchesSection({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { data: clinics = [] } = useClinics();
  const isAdmin = user?.role === 'super_admin';

  const [selectedClinicId, setSelectedClinicId] = useState(isAdmin ? '' : (user?.clinic_id ?? ''));
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', address: '', whatsapp_number: '', admin_name: '', email: '', password: '' });
  const [formError, setFormError] = useState('');
  const [adding, setAdding] = useState(false);

  const branches = clinics.filter((c: any) => c.parent_clinic_id === selectedClinicId);
  const selectedClinic = clinics.find((c: any) => c.id === selectedClinicId);

  const handleAddBranch = async () => {
    if (!isAdmin) return; // hard gate — Clinic Admin can never reach branch creation
    setFormError('');
    if (!form.name.trim()) { setFormError('Branch name is required'); return; }
    if (!selectedClinicId) { setFormError('Select a clinic first'); return; }
    if (!form.email || !form.password) { setFormError('Branch admin email and password are required'); return; }
    if (form.password.length < 6) { setFormError('Password must be at least 6 characters'); return; }

    setAdding(true);
    try {
      const { data: signUpData } = await supabase.auth.signUp({ email: form.email, password: form.password });

      const { data: branchClinic, error: clinicError } = await supabase
        .from('clinics')
        .insert({
          name: form.name.trim(),
          clinic_type: selectedClinic?.clinic_type,
          address: form.address.trim() || null,
          whatsapp_number: form.whatsapp_number.trim() || null,
          parent_clinic_id: selectedClinicId,
          is_active: true,
        })
        .select()
        .single();

      if (clinicError) throw clinicError;

      const userId = signUpData?.user?.id;
      if (userId && branchClinic) {
        await supabase.from('profiles').upsert({
          id: userId,
          name: form.admin_name || form.name + ' Admin',
          email: form.email,
          role: 'clinic_admin',
          clinic_id: branchClinic.id,
        });
        await supabase.rpc('confirm_user_email' as any, { user_email: form.email }).catch(() => {});
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowAdd(false);
      setForm({ name: '', address: '', whatsapp_number: '', admin_name: '', email: '', password: '' });
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setAdding(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title={isAdmin ? 'Clinic Branches' : 'My Branches'} onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>

        {isAdmin && (
          <View style={section.formCard}>
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary, marginBottom: 6 }}>
              Select a clinic to manage its branches
            </Text>
            <ClinicPicker clinics={clinics.filter((c: any) => !c.parent_clinic_id)} value={selectedClinicId} onChange={setSelectedClinicId} />
          </View>
        )}

        {selectedClinicId && (
          <>
            {selectedClinic && (
              <View style={{ backgroundColor: Colors.primaryMuted, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.primary + '40' }}>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary }}>Main Clinic: {selectedClinic.name}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 }}>{branches.length} branch{branches.length !== 1 ? 'es' : ''}</Text>
              </View>
            )}

            {isAdmin && (
              <Pressable
                style={[section.addBtn, showAdd && { backgroundColor: Colors.secondary }]}
                onPress={() => setShowAdd(s => !s)}
              >
                <Ionicons name={showAdd ? 'close-outline' : 'add'} size={18} color={Colors.primary} />
                <Text style={section.addBtnText}>{showAdd ? 'Cancel' : 'Add Branch'}</Text>
              </Pressable>
            )}

            {isAdmin && showAdd && (
              <View style={section.formCard}>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text, marginBottom: 10 }}>New Branch Details</Text>
                {[
                  { key: 'name', label: 'Branch Name *', placeholder: 'Glow Skin Clinic - Branch 2' },
                  { key: 'address', label: 'Address', placeholder: 'Branch location' },
                  { key: 'whatsapp_number', label: 'WhatsApp Number', placeholder: '+91 98765 43210' },
                  { key: 'admin_name', label: 'Branch Admin Name', placeholder: 'Admin Name' },
                  { key: 'email', label: 'Admin Email *', placeholder: 'admin@branch.com' },
                  { key: 'password', label: 'Admin Password *', placeholder: 'Min 6 characters' },
                ].map(f => (
                  <TextInput
                    key={f.key}
                    style={[section.input, { marginBottom: 8 }]}
                    placeholder={f.placeholder}
                    placeholderTextColor={Colors.textMuted}
                    value={(form as any)[f.key]}
                    onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                    secureTextEntry={f.key === 'password'}
                    autoCapitalize="none"
                  />
                ))}
                {!!formError && <Text style={{ color: Colors.danger, fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 4 }}>{formError}</Text>}
                <Pressable style={[section.submitBtn, { marginTop: 10, opacity: adding ? 0.6 : 1 }]} onPress={handleAddBranch} disabled={adding}>
                  {adding ? <ActivityIndicator color="#000" /> : <Text style={section.submitBtnText}>Create Branch</Text>}
                </Pressable>
              </View>
            )}

            {branches.length === 0 && !showAdd && (
              <Text style={section.empty}>
                {isAdmin ? 'No branches yet. Add one above.' : 'No branches yet. Contact the platform admin to add one.'}
              </Text>
            )}

            {branches.map((b: any) => (
              <View key={b.id} style={[section.card, { borderLeftWidth: 3, borderLeftColor: Colors.info }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <View style={{ backgroundColor: Colors.info + '20', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 10, color: Colors.info }}>BRANCH</Text>
                  </View>
                  <Text style={[section.name, { flex: 1 }]}>{b.name}</Text>
                  <View style={{ backgroundColor: b.is_active ? Colors.primary + '20' : Colors.danger + '20', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 10, color: b.is_active ? Colors.primary : Colors.danger }}>{b.is_active ? 'Active' : 'Inactive'}</Text>
                  </View>
                </View>
                {!!b.address && <Text style={section.sub}>📍 {b.address}</Text>}
                {!!b.whatsapp_number && <Text style={section.sub}>📱 {b.whatsapp_number}</Text>}
              </View>
            ))}
          </>
        )}

        {!selectedClinicId && isAdmin && (
          <View style={{ alignItems: 'center', paddingTop: 40 }}>
            <Ionicons name="git-branch-outline" size={48} color={Colors.textMuted} />
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted, marginTop: 12 }}>Select a clinic to manage branches</Text>
          </View>
        )}

      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Analytics — Clinic Admin's own clinic (was GymApp's per-gym lead funnel
// + member status; renamed to patient enquiry funnel + patient status).
// "Member" status concept doesn't apply (no expiry/plan in ClinicBot), so
// that bar chart is replaced by enquiry SOURCE breakdown instead, which
// is more useful for a clinic admin deciding where to invest marketing.
// ─────────────────────────────────────────────────────────────────────────
function AnalyticsSection({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { data: enquiries = [] } = usePatientEnquiries(user?.clinic_id);
  const { data: patients = [] } = usePatients(user?.clinic_id);
  const { data: doctors = [] } = useDoctors(user?.clinic_id);

  const convCount = enquiries.filter((l: any) => l.status === 'converted').length;
  const convRate = enquiries.length ? Math.round((convCount / enquiries.length) * 100) : 0;

  const funnelData = [
    { stage: 'New', count: enquiries.filter((l: any) => ['new', 'ai_chatting'].includes(l.status)).length, color: Colors.info },
    { stage: 'Interested', count: enquiries.filter((l: any) => l.status === 'interested').length, color: Colors.warning },
    { stage: 'Visited', count: enquiries.filter((l: any) => l.status === 'visited').length, color: Colors.purple },
    { stage: 'Converted', count: enquiries.filter((l: any) => l.status === 'converted').length, color: Colors.primary },
    { stage: 'Lost', count: enquiries.filter((l: any) => l.status === 'lost').length, color: Colors.danger },
  ];

  const sourceCounts: Record<string, number> = {};
  enquiries.forEach((e: any) => { sourceCounts[e.source || 'manual'] = (sourceCounts[e.source || 'manual'] || 0) + 1; });

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title="Analytics" onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>
        <View style={analytics.grid}>
          {[
            { label: 'Total Enquiries', value: enquiries.length, color: Colors.info },
            { label: 'Total Patients', value: patients.length, color: Colors.primary },
            { label: 'Conversion', value: `${convRate}%`, color: Colors.warning },
            { label: 'Doctors', value: doctors.length, color: Colors.purple },
          ].map(item => (
            <View key={item.label} style={[analytics.card, { borderTopColor: item.color }]}>
              <Text style={analytics.cardLabel}>{item.label}</Text>
              <Text style={[analytics.cardValue, { color: item.color }]}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>Enquiry Funnel</Text>
          {funnelData.map(item => (
            <View key={item.stage} style={analytics.funnelRow}>
              <Text style={analytics.funnelLabel}>{item.stage}</Text>
              <View style={analytics.barWrapper}>
                <View style={[analytics.bar, {
                  width: `${enquiries.length ? (item.count / enquiries.length) * 100 : 0}%`,
                  backgroundColor: item.color,
                }]} />
              </View>
              <Text style={[analytics.funnelCount, { color: item.color }]}>{item.count}</Text>
            </View>
          ))}
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>Enquiry Source</Text>
          {Object.entries(sourceCounts).map(([src, count]) => (
            <View key={src} style={analytics.funnelRow}>
              <Text style={[analytics.funnelLabel, { textTransform: 'capitalize' }]}>{src.replace('_', ' ')}</Text>
              <View style={analytics.barWrapper}>
                <View style={[analytics.bar, {
                  width: `${enquiries.length ? (count / enquiries.length) * 100 : 0}%`,
                  backgroundColor: Colors.info,
                }]} />
              </View>
              <Text style={[analytics.funnelCount, { color: Colors.info }]}>{count}</Text>
            </View>
          ))}
          {Object.keys(sourceCounts).length === 0 && <Text style={section.empty}>No enquiries yet</Text>}
        </View>
      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Clinic Analytics — Super Admin, cross-clinic (was GymApp's gym
// analytics). "Gyms by Plan" -> "Clinics by Type", since clinic_type is
// the platform-defining attribute now, not a pricing plan tier.
// ─────────────────────────────────────────────────────────────────────────
function ClinicAnalyticsSection({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { data: clinics = [] } = useClinics();
  const { data: allPatients = [] } = usePatients();
  const { data: allEnquiries = [] } = usePatientEnquiries();
  const { data: allDoctors = [] } = useDoctors();

  const activeClinics = clinics.filter((c: any) => c.is_active).length;
  const typeCounts: Record<string, number> = {};
  clinics.forEach((c: any) => { typeCounts[c.clinic_type] = (typeCounts[c.clinic_type] || 0) + 1; });

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title="Clinic Analytics" onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>
        <View style={analytics.grid}>
          {[
            { label: 'Total Clinics', value: clinics.length, color: Colors.primary },
            { label: 'Active Clinics', value: activeClinics, color: Colors.info },
            { label: 'Total Patients', value: allPatients.length, color: Colors.warning },
            { label: 'Total Enquiries', value: allEnquiries.length, color: Colors.purple },
          ].map(item => (
            <View key={item.label} style={[analytics.card, { borderTopColor: item.color }]}>
              <Text style={analytics.cardLabel}>{item.label}</Text>
              <Text style={[analytics.cardValue, { color: item.color }]}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>Clinics by Type</Text>
          {Object.entries(typeCounts).map(([type, count]) => {
            const cfg = CLINIC_TYPE_CONFIG[type as ClinicType];
            return (
              <View key={type} style={analytics.funnelRow}>
                <Text style={[analytics.funnelLabel]}>{cfg?.shortLabel || type}</Text>
                <View style={analytics.barWrapper}>
                  <View style={[analytics.bar, {
                    width: `${clinics.length ? (count / clinics.length) * 100 : 0}%`,
                    backgroundColor: cfg?.accentColor || Colors.primary,
                  }]} />
                </View>
                <Text style={[analytics.funnelCount, { color: cfg?.accentColor || Colors.primary }]}>{count}</Text>
              </View>
            );
          })}
          {Object.keys(typeCounts).length === 0 && <Text style={section.empty}>No clinics yet</Text>}
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>Patients per Clinic</Text>
          {clinics.slice(0, 10).map((c: any) => {
            const cnt = allPatients.filter((p: any) => p.clinic_id === c.id).length;
            const max = Math.max(...clinics.map((cl: any) => allPatients.filter((p: any) => p.clinic_id === cl.id).length), 1);
            return (
              <View key={c.id} style={analytics.funnelRow}>
                <Text style={analytics.funnelLabel} numberOfLines={1}>{c.name}</Text>
                <View style={analytics.barWrapper}>
                  <View style={[analytics.bar, { width: `${(cnt / max) * 100}%`, backgroundColor: Colors.info }]} />
                </View>
                <Text style={[analytics.funnelCount, { color: Colors.info }]}>{cnt}</Text>
              </View>
            );
          })}
          {clinics.length === 0 && <Text style={section.empty}>No clinics yet</Text>}
        </View>
      </ScrollView>
    </View>
  );
}

// ─── helpers ──────────────────────────────────────────────────────────────────

function fmtDate(d?: string | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function StatusBadge({ status, map }: { status: string; map: Record<string, { label: string; color: string }> }) {
  const s = map[status] ?? { label: status, color: Colors.textMuted };
  return (
    <View style={{ backgroundColor: s.color + '22', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: s.color + '55' }}>
      <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: s.color, textTransform: 'capitalize' }}>{s.label}</Text>
    </View>
  );
}

function ClinicDropdownPicker({ clinics, value, onChange }: { clinics: any[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const selected = clinics.find(c => c.id === value);
  return (
    <View>
      <Pressable
        style={[section.input, { justifyContent: 'space-between', flexDirection: 'row', alignItems: 'center', height: 44 }]}
        onPress={() => setOpen(!open)}
      >
        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 14, color: selected ? Colors.text : Colors.textMuted }}>
          {selected ? selected.name : 'Select Clinic *'}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.textMuted} />
      </Pressable>
      {open && (
        <View style={{ backgroundColor: Colors.secondary, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, marginTop: 4, maxHeight: 180 }}>
          <ScrollView nestedScrollEnabled>
            {clinics.map(c => (
              <Pressable
                key={c.id}
                style={{ paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border }}
                onPress={() => { onChange(c.id); setOpen(false); }}
              >
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 14, color: c.id === value ? Colors.primary : Colors.text }}>{c.name}</Text>
              </Pressable>
            ))}
            {clinics.length === 0 && <Text style={{ padding: 12, color: Colors.textMuted, fontFamily: 'Inter_400Regular', fontSize: 13 }}>No clinics found</Text>}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Estimation Calculator — used by Super Admin / Zenvik to quote a
// prospect during onboarding (Service version, per spec Table 0). Cost
// drivers are clinic-relevant: patient count drives appointment
// reminders + broadcast campaigns, not "members with a trainer doing
// daily diet messages" (that was GymApp-specific and doesn't map to any
// ClinicBot feature).
// ─────────────────────────────────────────────────────────────────────────
function EstimationCalculator({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { data: allModules = [] } = useModules();

  const META_MARKETING = 0.88;
  const META_UTILITY   = 0.13;
  const MGMT_FEE       = 99;

  const [form, setForm] = useState({
    patientCount: '',
    campaignsPerMonth: '1',
    clinicPaysWhatsApp: true,
    appointmentReminders: true,
  });
  const [selectedModules, setSelectedModules] = useState<Set<string>>(new Set());

  const toggleModule = (id: string) => {
    setSelectedModules(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const patients = parseInt(form.patientCount) || 0;
  const campaigns = parseInt(form.campaignsPerMonth) || 0;

  const campaignCost  = form.clinicPaysWhatsApp ? 0 : patients * campaigns * META_MARKETING;
  const reminderCost  = form.clinicPaysWhatsApp ? 0 : (form.appointmentReminders ? patients * 2 * META_UTILITY : 0); // 24h + 2h reminders
  const metaTotal = Math.ceil(campaignCost + reminderCost);
  const modulesTotal = allModules.filter((m: any) => selectedModules.has(m.id)).reduce((s: number, m: any) => s + (m.price || 0), 0);
  const total = metaTotal + modulesTotal + MGMT_FEE;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background, paddingTop: insets.top + 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
        <Pressable onPress={onClose} style={{ padding: 4, marginRight: 8 }}>
          <Ionicons name="chevron-down" size={22} color={Colors.text} />
        </Pressable>
        <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text, flex: 1 }}>Estimation Calculator</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 20 }}>

        <View style={{ backgroundColor: Colors.info + '15', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.info + '30' }}>
          <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, lineHeight: 18 }}>
            Use this to estimate monthly cost for a prospect. Enter their details below to get the quote.
          </Text>
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>Clinic Details</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textMuted, marginBottom: 4 }}>Total Patients</Text>
              <TextInput style={section.input} value={form.patientCount} onChangeText={v => setForm(p => ({ ...p, patientCount: v }))} keyboardType="numeric" placeholder="e.g. 200" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textMuted, marginBottom: 4 }}>Campaigns/Month</Text>
              <TextInput style={section.input} value={form.campaignsPerMonth} onChangeText={v => setForm(p => ({ ...p, campaignsPerMonth: v }))} keyboardType="numeric" placeholder="1" placeholderTextColor={Colors.textMuted} />
            </View>
          </View>
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>WhatsApp Charges</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>Clinic pays WhatsApp</Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted }}>Their card on Meta — you don't charge Meta costs</Text>
            </View>
            <Switch value={form.clinicPaysWhatsApp} onValueChange={v => setForm(p => ({ ...p, clinicPaysWhatsApp: v }))} trackColor={{ true: '#22C55E', false: Colors.warning }} />
          </View>
          {!form.clinicPaysWhatsApp && (
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: Colors.border }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>Appointment Reminders (24h + 2h)</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted }}>₹0.13 × 2 × {patients} patients</Text>
              </View>
              <Switch value={form.appointmentReminders} onValueChange={v => setForm(p => ({ ...p, appointmentReminders: v }))} trackColor={{ true: Colors.primary }} />
            </View>
          )}
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>Modules</Text>
          {allModules.map((mod: any) => (
            <Pressable key={mod.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10 }} onPress={() => toggleModule(mod.id)}>
              <Ionicons name={selectedModules.has(mod.id) ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={selectedModules.has(mod.id) ? Colors.primary : Colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.text }}>{mod.name}</Text>
                {!!mod.description && <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted }}>{mod.description}</Text>}
              </View>
              <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary }}>₹{(mod.price || 0).toLocaleString('en-IN')}/mo</Text>
            </Pressable>
          ))}
          {allModules.length === 0 && <Text style={section.empty}>No modules configured yet</Text>}
        </View>

        <View style={{ backgroundColor: Colors.primaryMuted, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.primary + '40', gap: 8 }}>
          <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.text, marginBottom: 4 }}>Monthly Estimate</Text>
          {modulesTotal > 0 && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Modules</Text><Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{modulesTotal}</Text></View>}
          {!form.clinicPaysWhatsApp && campaignCost > 0 && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Campaigns</Text><Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{Math.ceil(campaignCost)}</Text></View>}
          {!form.clinicPaysWhatsApp && form.appointmentReminders && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Appointment Reminders</Text><Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{Math.ceil(reminderCost)}</Text></View>}
          {form.clinicPaysWhatsApp && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: '#22C55E' }}>WhatsApp (Meta)</Text><Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: '#22C55E' }}>Clinic pays directly</Text></View>}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Maintenance</Text><Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{MGMT_FEE}</Text></View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: Colors.primary + '40', paddingTop: 10, marginTop: 4 }}>
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.text }}>You Charge / Month</Text>
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 24, color: Colors.primary }}>₹{total.toLocaleString('en-IN')}</Text>
          </View>
        </View>

      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Modules — Super Admin assigns and prices modules per clinic (Service
// version, confirmed: Clinic Admin gets read-only "My Modules", no
// toggle control — see MyModulesSection below). This already existed in
// GymApp exactly this way and needed only entity renaming: gym -> clinic,
// member count -> patient count, "with trainer" daily diet driver ->
// appointment reminder driver.
// ─────────────────────────────────────────────────────────────────────────
function ModulesSection({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { data: clinics = [] } = useClinics();
  const { data: allModules = [], isLoading: loadingModules } = useModules();
  const insertModule = useInsertModule();
  const updateModule = useUpdateModule();
  const deleteModule = useDeleteModule();
  const [selectedClinicId, setSelectedClinicId] = useState("");
  const { data: clinicModules = [], isLoading: loadingClinicModules } = useClinicModules(selectedClinicId || null);
  const upsertModule = useUpsertClinicModule();
  const autoInvoice = useAutoInvoice();
  const upsertSubscription = useUpsertClinicSubscription();
  const { data: clinicPrice = 0 } = useClinicModulePrice(selectedClinicId || null);
  const { data: clinicStats } = useClinicStats(selectedClinicId || null);
  const patientCount = clinicStats?.patientCount ?? 0;

  const [activeTab, setActiveTab] = useState<"manage" | "assign">("manage");
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingModId, setEditingModId] = useState<string | null>(null);
  const [modForm, setModForm] = useState({ name: "", description: "", price: "" });
  const [modError, setModError] = useState("");
  const [toggling, setToggling] = useState<string | null>(null);

  const META_MARKETING = 0.88;
  const META_UTILITY   = 0.13;
  const MGMT_FEE       = 99;

  const [broadcastConfig, setBroadcastConfig] = useState({
    campaignsPerMonth: '1',
    clinicPaysWhatsApp: true,
    appointmentReminders: true,
  });

  const calcTotal = () => {
    const campaigns  = parseInt(broadcastConfig.campaignsPerMonth) || 0;
    const campaign   = broadcastConfig.clinicPaysWhatsApp ? 0 : patientCount * campaigns * META_MARKETING;
    const reminders  = broadcastConfig.clinicPaysWhatsApp ? 0 : (broadcastConfig.appointmentReminders ? patientCount * 2 * META_UTILITY : 0);
    const metaTotal = Math.ceil(campaign + reminders);
    return { campaign: Math.ceil(campaign), reminders: Math.ceil(reminders), metaTotal };
  };
  const calc = calcTotal();
  const totalToCharge = (clinicPrice as number) + calc.metaTotal + MGMT_FEE;

  const enabledIds = new Set(
    clinicModules.filter((cm: any) => cm.is_enabled).map((cm: any) => cm.module_id)
  );

  const openAddForm = () => { setEditingModId(null); setModForm({ name: "", description: "", price: "" }); setModError(""); setShowAddForm(true); };
  const openEditForm = (mod: any) => { setShowAddForm(false); setEditingModId(mod.id); setModForm({ name: mod.name, description: mod.description || "", price: String(mod.price || 0) }); setModError(""); };
  const closeForm = () => { setShowAddForm(false); setEditingModId(null); setModForm({ name: "", description: "", price: "" }); setModError(""); };

  const handleSave = () => {
    setModError("");
    if (!modForm.name.trim()) { setModError("Module name is required"); return; }
    const price = parseFloat(modForm.price) || 0;
    if (editingModId) {
      updateModule.mutate({ id: editingModId, name: modForm.name.trim(), description: modForm.description.trim() || undefined, price }, {
        onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); closeForm(); },
        onError: (e: any) => setModError(e.message),
      });
    } else {
      insertModule.mutate({ name: modForm.name.trim(), description: modForm.description.trim() || undefined, price }, {
        onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); closeForm(); },
        onError: (e: any) => setModError(e.message),
      });
    }
  };

  const handleToggle = (moduleId: string, currentEnabled: boolean) => {
    if (!selectedClinicId) return;
    setToggling(moduleId);
    upsertModule.mutate({ clinic_id: selectedClinicId, module_id: moduleId, is_enabled: !currentEnabled }, {
      onSuccess: () => setToggling(null), onError: () => setToggling(null)
    });
  };

  const handleGenerateInvoice = () => {
    if (!selectedClinicId || totalToCharge === MGMT_FEE) return;
    const clinic = clinics.find((c: any) => c.id === selectedClinicId);
    const today2 = new Date().toISOString().split('T')[0];
    const nextMonth2 = new Date(); nextMonth2.setMonth(nextMonth2.getMonth() + 1);
    const endDate2 = nextMonth2.toISOString().split('T')[0];
    autoInvoice.mutate({
      clinic_id: selectedClinicId,
      amount: totalToCharge,
      description: `Monthly — Modules ₹${clinicPrice}${!broadcastConfig.clinicPaysWhatsApp ? ` + WhatsApp ₹${calc.metaTotal}` : ' (Clinic pays WA)'} + Maintenance ₹${MGMT_FEE}`,
    }, {
      onSuccess: () => {
        upsertSubscription.mutate({ clinic_id: selectedClinicId, plan: 'modules', amount: totalToCharge, start_date: today2, end_date: endDate2 });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert("Invoice Generated", `₹${totalToCharge.toLocaleString("en-IN")} invoice created for ${clinic?.name}\nPeriod: ${today2} → ${endDate2}`);
      },
      onError: (e: any) => Alert.alert("Error", e.message),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title="Clinic Modules" onClose={onClose} />

      <View style={{ flexDirection: "row", marginHorizontal: 16, marginTop: 12, backgroundColor: Colors.secondary, borderRadius: 10, padding: 4, borderWidth: 1, borderColor: Colors.border }}>
        {(["manage", "assign"] as const).map(t => (
          <Pressable key={t} style={{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center", backgroundColor: activeTab === t ? Colors.primary : "transparent" }} onPress={() => { setActiveTab(t); closeForm(); }}>
            <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: activeTab === t ? "#000" : Colors.textSecondary }}>
              {t === "manage" ? "Manage Modules" : "Assign & Pricing"}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>

        {/* ── Manage Modules Tab ── */}
        {activeTab === "manage" && (
          <>
            {!showAddForm && !editingModId && (
              <Pressable style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: Colors.primaryMuted, borderRadius: 10, padding: 13, borderWidth: 1, borderColor: Colors.primary + "40" }} onPress={openAddForm}>
                <Ionicons name="add-circle" size={18} color={Colors.primary} />
                <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 14, color: Colors.primary, flex: 1 }}>Add New Module</Text>
              </Pressable>
            )}
            {(showAddForm || !!editingModId) && (
              <View style={section.formCard}>
                <Text style={{ fontFamily: "Inter_700Bold", fontSize: 15, color: Colors.text, marginBottom: 12 }}>{editingModId ? "Edit Module" : "New Module"}</Text>
                <TextInput style={section.input} placeholder="Module name *" placeholderTextColor={Colors.textMuted} value={modForm.name} onChangeText={v => setModForm(f => ({ ...f, name: v }))} />
                <TextInput style={[section.input, { marginTop: 8 }]} placeholder="Description (optional)" placeholderTextColor={Colors.textMuted} value={modForm.description} onChangeText={v => setModForm(f => ({ ...f, description: v }))} />
                <TextInput style={[section.input, { marginTop: 8 }]} placeholder="Price per month in rupees" placeholderTextColor={Colors.textMuted} keyboardType="numeric" value={modForm.price} onChangeText={v => setModForm(f => ({ ...f, price: v }))} />
                {!!modError && <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: Colors.danger, marginTop: 6 }}>{modError}</Text>}
                <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
                  <Pressable style={[section.submitBtn, { flex: 1, opacity: (insertModule.isPending || updateModule.isPending) ? 0.6 : 1 }]} onPress={handleSave} disabled={insertModule.isPending || updateModule.isPending}>
                    {(insertModule.isPending || updateModule.isPending) ? <ActivityIndicator color="#000" /> : <Text style={section.submitBtnText}>{editingModId ? "Save Changes" : "Add Module"}</Text>}
                  </Pressable>
                  <Pressable style={[section.cancelBtn, { flex: 1 }]} onPress={closeForm}>
                    <Text style={section.cancelBtnText}>Cancel</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {loadingModules ? <ActivityIndicator color={Colors.warning} /> : allModules.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 30 }}>
                <Ionicons name="grid-outline" size={40} color={Colors.textMuted} />
                <Text style={{ fontFamily: "Inter_500Medium", fontSize: 14, color: Colors.textMuted, marginTop: 10 }}>No modules yet. Add one above.</Text>
              </View>
            ) : (
              <View style={section.card}>
                <Text style={analytics.sectionTitle}>{allModules.length} module{allModules.length !== 1 ? "s" : ""} configured</Text>
                {allModules.map((mod: any) => (
                  <View key={mod.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 14, color: Colors.text }}>{mod.name}</Text>
                      {!!mod.description && <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: Colors.textSecondary, marginTop: 2 }}>{mod.description}</Text>}
                      <Text style={{ fontFamily: "Inter_700Bold", fontSize: 13, color: Colors.primary, marginTop: 3 }}>₹{(mod.price || 0).toLocaleString("en-IN")}/mo</Text>
                    </View>
                    <Pressable onPress={() => editingModId === mod.id ? closeForm() : openEditForm(mod)} style={{ width: 34, height: 34, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: editingModId === mod.id ? Colors.primaryMuted : Colors.secondary, borderWidth: 1, borderColor: editingModId === mod.id ? Colors.primary + "40" : Colors.border }}>
                      <Ionicons name={editingModId === mod.id ? "close-outline" : "pencil-outline"} size={16} color={editingModId === mod.id ? Colors.primary : Colors.info} />
                    </Pressable>
                    <Pressable onPress={() => deleteModule.mutate(mod.id)} style={{ width: 34, height: 34, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: Colors.dangerMuted, borderWidth: 1, borderColor: Colors.danger + "40" }}>
                      <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {/* ── Assign & Pricing Tab ── */}
        {activeTab === "assign" && (
          <>
            <View style={section.formCard}>
              <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: Colors.textSecondary, marginBottom: 8 }}>Select Clinic</Text>
              <ClinicDropdownPicker clinics={clinics} value={selectedClinicId} onChange={setSelectedClinicId} />
            </View>

            {!selectedClinicId ? (
              <View style={{ alignItems: "center", paddingVertical: 40 }}>
                <Ionicons name="business-outline" size={40} color={Colors.textMuted} />
                <Text style={{ fontFamily: "Inter_500Medium", fontSize: 14, color: Colors.textMuted, marginTop: 10 }}>Select a clinic above</Text>
              </View>
            ) : allModules.length === 0 ? (
              <Text style={section.empty}>No modules configured. Go to Manage Modules tab first.</Text>
            ) : loadingClinicModules ? <ActivityIndicator color={Colors.primary} /> : (
              <>
                <View style={section.card}>
                  <Text style={analytics.sectionTitle}>Assign Modules</Text>
                  {allModules.map((mod: any) => {
                    const isEnabled = enabledIds.has(mod.id);
                    const isTogglingThis = toggling === mod.id;
                    return (
                      <Pressable key={mod.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, opacity: isTogglingThis ? 0.6 : 1 }} onPress={() => handleToggle(mod.id, isEnabled)} disabled={isTogglingThis}>
                        <View style={{ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: isEnabled ? Colors.primaryMuted : Colors.secondary, borderWidth: 1.5, borderColor: isEnabled ? Colors.primary : Colors.border }}>
                          {isTogglingThis ? <ActivityIndicator size="small" color={Colors.primary} /> : <Ionicons name={isEnabled ? "checkmark-circle" : "ellipse-outline"} size={20} color={isEnabled ? Colors.primary : Colors.textMuted} />}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 14, color: Colors.text }}>{mod.name}</Text>
                          <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: isEnabled ? Colors.primary : Colors.textMuted }}>₹{(mod.price || 0).toLocaleString("en-IN")}/mo — {isEnabled ? "Enabled" : "Disabled"}</Text>
                        </View>
                        <Ionicons name={isEnabled ? "toggle" : "toggle-outline"} size={28} color={isEnabled ? Colors.primary : Colors.textMuted} />
                      </Pressable>
                    );
                  })}
                </View>

                <View style={[section.card, { gap: 10 }]}>
                  <Text style={analytics.sectionTitle}>WhatsApp Configuration</Text>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1, backgroundColor: Colors.background, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.border, alignItems: 'center' }}>
                      <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 22, color: Colors.primary }}>{patientCount}</Text>
                      <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted }}>Total Patients</Text>
                    </View>
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textMuted, marginBottom: 4 }}>Campaigns/Month</Text>
                    <TextInput style={section.input} value={broadcastConfig.campaignsPerMonth} onChangeText={v => setBroadcastConfig(p => ({ ...p, campaignsPerMonth: v }))} keyboardType="numeric" placeholder="1" placeholderTextColor={Colors.textMuted} />
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: Colors.border }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>Clinic pays WhatsApp (card on Meta)</Text>
                      <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted }}>Toggle off if you bear the Meta charges</Text>
                    </View>
                    <Switch value={broadcastConfig.clinicPaysWhatsApp} onValueChange={v => setBroadcastConfig(p => ({ ...p, clinicPaysWhatsApp: v }))} trackColor={{ true: '#22C55E', false: Colors.warning }} />
                  </View>
                  {!broadcastConfig.clinicPaysWhatsApp && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: Colors.border }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>Appointment Reminders (24h + 2h)</Text>
                        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted }}>₹0.13 × 2 × {patientCount} patients</Text>
                      </View>
                      <Switch value={broadcastConfig.appointmentReminders} onValueChange={v => setBroadcastConfig(p => ({ ...p, appointmentReminders: v }))} trackColor={{ true: Colors.primary }} />
                    </View>
                  )}
                </View>

                {/* Pricing Calculator */}
                <View style={[section.card, { gap: 10 }]}>
                  <Text style={analytics.sectionTitle}>Pricing Calculator</Text>

                  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: broadcastConfig.clinicPaysWhatsApp ? '#22C55E15' : Colors.warning + '15', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: broadcastConfig.clinicPaysWhatsApp ? '#22C55E40' : Colors.warning + '40' }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: broadcastConfig.clinicPaysWhatsApp ? '#22C55E' : Colors.warning }}>
                        {broadcastConfig.clinicPaysWhatsApp ? '✅ Clinic pays WhatsApp (their card on Meta)' : '⚠️ You pay WhatsApp charges'}
                      </Text>
                      <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, marginTop: 2 }}>
                        {broadcastConfig.clinicPaysWhatsApp ? 'You only charge modules + maintenance' : 'Meta charges added to clinic bill'}
                      </Text>
                    </View>
                    <Switch value={broadcastConfig.clinicPaysWhatsApp} onValueChange={v => setBroadcastConfig(p => ({ ...p, clinicPaysWhatsApp: v }))} trackColor={{ true: '#22C55E', false: Colors.warning }} />
                  </View>

                  <View style={{ backgroundColor: Colors.background, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.border, gap: 6 }}>
                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Monthly Breakdown</Text>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Modules ({enabledIds.size} enabled)</Text>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{(clinicPrice as number).toLocaleString('en-IN')}</Text>
                    </View>
                    {!broadcastConfig.clinicPaysWhatsApp && calc.campaign > 0 && (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Campaigns ({broadcastConfig.campaignsPerMonth}×{patientCount} × ₹0.88)</Text>
                        <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{calc.campaign}</Text>
                      </View>
                    )}
                    {!broadcastConfig.clinicPaysWhatsApp && broadcastConfig.appointmentReminders && (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Reminders ({patientCount} × 2 × ₹0.13)</Text>
                        <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{calc.reminders}</Text>
                      </View>
                    )}
                    {broadcastConfig.clinicPaysWhatsApp && (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: '#22C55E' }}>WhatsApp (Meta)</Text>
                        <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: '#22C55E' }}>Clinic pays</Text>
                      </View>
                    )}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Maintenance</Text>
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{MGMT_FEE}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 8, marginTop: 4 }}>
                      <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.text }}>You Charge / Month</Text>
                      <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 22, color: Colors.primary }}>₹{totalToCharge.toLocaleString('en-IN')}</Text>
                    </View>
                  </View>

                  <Pressable
                    style={[section.submitBtn, { opacity: autoInvoice.isPending ? 0.6 : 1 }]}
                    onPress={handleGenerateInvoice}
                    disabled={autoInvoice.isPending}
                  >
                    {autoInvoice.isPending ? <ActivityIndicator color="#000" /> : <><Ionicons name="receipt-outline" size={16} color="#000" /><Text style={section.submitBtnText}>Generate Invoice</Text></>}
                  </Pressable>
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

// ─── status map constants ──────────────────────────────────────────────────
const INV_STATUS_MAP: Record<string, { label: string; color: string }> = {
  paid:    { label: 'Paid',    color: Colors.primary },
  pending: { label: 'Pending', color: Colors.warning },
  overdue: { label: 'Overdue', color: Colors.danger },
  partial: { label: 'Partial', color: Colors.info },
};

const WA_STATUS_MAP: Record<string, { label: string; color: string }> = {
  sent:       { label: 'Sent',       color: Colors.primary },
  pending:    { label: 'Pending',    color: Colors.warning },
  failed:     { label: 'Failed',     color: Colors.danger },
  processing: { label: 'Processing', color: Colors.info },
  partial:    { label: 'Partial',    color: Colors.warning },
};

// ─────────────────────────────────────────────────────────────────────────
// Billing — Super Admin bills the CLINIC for the platform subscription
// (was GymApp's per-gym billing). Renamed entity throughout; logic is
// otherwise identical since this isn't gym-specific business logic.
// ─────────────────────────────────────────────────────────────────────────
function ClinicInvoiceForm({ clinic, onDone, autoInvoice, upsertSubscription }: any) {
  const [modules, setModules] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editAmount, setEditAmount] = useState('');
  const MGMT = 99;

  useEffect(() => {
    supabase.from('clinic_modules').select('is_enabled, module:modules(id, name, price)')
      .eq('clinic_id', clinic.id).eq('is_enabled', true)
      .then(({ data }) => {
        setModules(data || []);
        const total = (data || []).reduce((s: number, cm: any) => s + (cm.module?.price ?? 0), 0) + MGMT;
        setEditAmount(String(total));
        setLoading(false);
      });
  }, [clinic.id]);

  const modulesTotal = modules.reduce((s: number, cm: any) => s + (cm.module?.price ?? 0), 0);

  const handleGenerate = () => {
    const amount = parseFloat(editAmount) || 0;
    if (!amount) { Alert.alert('Error', 'Enter a valid amount'); return; }
    const today = new Date().toISOString().split('T')[0];
    const nextMonth = new Date(); nextMonth.setMonth(nextMonth.getMonth() + 1);
    const endDate = nextMonth.toISOString().split('T')[0];
    autoInvoice.mutate({
      clinic_id: clinic.id, amount,
      description: `Monthly — ${modules.map((cm: any) => cm.module?.name).join(', ')} + Maintenance ₹${MGMT}`,
    }, {
      onSuccess: () => {
        upsertSubscription.mutate({ clinic_id: clinic.id, plan: 'modules', amount, start_date: today, end_date: endDate });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Invoice Created', `₹${amount.toLocaleString('en-IN')} invoice for ${clinic.name}`);
        onDone();
      },
      onError: (e: any) => Alert.alert('Error', e.message),
    });
  };

  if (loading) return <ActivityIndicator color={Colors.primary} style={{ marginVertical: 10 }} />;

  return (
    <View style={{ gap: 8, paddingBottom: 12 }}>
      {modules.length === 0 ? (
        <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted }}>No modules enabled. Enable modules in Clinic Modules first.</Text>
      ) : (
        <>
          {modules.map((cm: any) => (
            <View key={cm.module?.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>{cm.module?.name}</Text>
              <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{(cm.module?.price || 0).toLocaleString('en-IN')}</Text>
            </View>
          ))}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary }}>Maintenance</Text>
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text }}>₹{MGMT}</Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 8 }}>
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.text }}>Suggested Total</Text>
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.primary }}>₹{(modulesTotal + MGMT).toLocaleString('en-IN')}</Text>
          </View>
          <View>
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textMuted, marginBottom: 4 }}>Edit Amount (₹)</Text>
            <TextInput
              style={[section.input, { marginBottom: 8 }]}
              value={editAmount}
              onChangeText={setEditAmount}
              keyboardType="numeric"
              placeholderTextColor={Colors.textMuted}
            />
          </View>
          <Pressable style={section.submitBtn} onPress={handleGenerate} disabled={autoInvoice.isPending}>
            {autoInvoice.isPending ? <ActivityIndicator color="#000" /> : <><Ionicons name="receipt-outline" size={15} color="#000" /><Text style={section.submitBtnText}>Generate Invoice</Text></>}
          </Pressable>
        </>
      )}
    </View>
  );
}

function BillingSection({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { data: clinics = [] } = useClinics();
  const { data: invoices = [], isLoading, isError: invoicesError } = useInvoices();
  const updateInvoice = useUpdateInvoice();
  const autoInvoice = useAutoInvoice();
  const upsertSubscription = useUpsertClinicSubscription();
  const insertNotification = useInsertStaffNotification();

  const [statusFilter, setStatusFilter] = useState('all');
  const [filterClinic, setFilterClinic] = useState('');
  const [generating, setGenerating] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const totalPaid = invoices.filter((i: any) => i.status === 'paid').reduce((s: number, i: any) => s + (i.amount ?? 0), 0);
  const totalPending = invoices.filter((i: any) => i.status === 'pending').reduce((s: number, i: any) => s + (i.amount ?? 0), 0);
  const overdueCount = invoices.filter((i: any) => i.status === 'overdue').length;

  const filtered = invoices
    .filter((i: any) => statusFilter === 'all' || i.status === statusFilter)
    .filter((i: any) => !filterClinic || i.clinic_id === filterClinic);

  const togglePaid = (inv: any) => {
    const newStatus = inv.status === 'paid' ? 'pending' : 'paid';
    const updates: any = { status: newStatus };
    if (newStatus === 'paid') updates.paid_at = new Date().toISOString();
    else updates.paid_at = null;
    updateInvoice.mutate({ id: inv.id, ...updates }, {
      onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    });
  };

  const handleSendInvoice = (inv: any) => {
    const clinicName = clinics.find((c: any) => c.id === inv.clinic_id)?.name ?? 'Your Clinic';
    const dueDate = inv.due_date ? new Date(inv.due_date).toLocaleDateString('en-IN') : 'Soon';
    setSendingId(inv.id);
    insertNotification.mutate({
      clinic_id: inv.clinic_id,
      title: `🧾 Invoice Due — ₹${(inv.amount ?? 0).toLocaleString('en-IN')}`,
      body: `Your monthly invoice of ₹${(inv.amount ?? 0).toLocaleString('en-IN')} for ${clinicName} is due by ${dueDate}. ${inv.description || ''}. Please contact your platform admin to pay.`,
      type: 'subscription_reminder',
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Sent', `Invoice notification sent to ${clinicName} admin.`);
        setSendingId(null);
      },
      onError: (e: any) => { Alert.alert('Error', e.message); setSendingId(null); },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title="Billing" onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>

        {invoicesError && (
          <View style={{ backgroundColor: Colors.danger + '15', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: Colors.danger + '40', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="warning-outline" size={20} color={Colors.danger} />
              <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.danger }}>Billing Setup Required</Text>
            </View>
            <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary, lineHeight: 20 }}>
              The invoices table is missing from your Supabase database. Run MIGRATIONS_CLINICBOT.sql in your Supabase dashboard (SQL Editor) to enable billing.
            </Text>
          </View>
        )}

        <View style={analytics.grid}>
          {[
            { label: 'Total Paid', value: `₹${totalPaid.toLocaleString('en-IN')}`, color: Colors.primary },
            { label: 'Pending', value: `₹${totalPending.toLocaleString('en-IN')}`, color: Colors.warning },
            { label: 'Overdue', value: overdueCount, color: Colors.danger },
            { label: 'Total Invoices', value: invoices.length, color: Colors.info },
          ].map(item => (
            <View key={item.label} style={[analytics.card, { borderTopColor: item.color }]}>
              <Text style={analytics.cardLabel}>{item.label}</Text>
              <Text style={[analytics.cardValue, { color: item.color, fontSize: typeof item.value === 'string' ? 16 : 24 }]}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={section.card}>
          <Text style={analytics.sectionTitle}>Generate Invoice</Text>
          <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginBottom: 10 }}>
            Shows module prices + maintenance. Edit amount before generating.
          </Text>
          {clinics.map((clinic: any) => {
            const isExpanded = generating === clinic.id + '_expand';
            return (
              <View key={clinic.id} style={{ borderBottomWidth: 1, borderBottomColor: Colors.border }}>
                <Pressable
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}
                  onPress={() => setGenerating(isExpanded ? null : clinic.id + '_expand')}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text }}>{clinic.name}</Text>
                  </View>
                  <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
                </Pressable>
                {isExpanded && (
                  <ClinicInvoiceForm clinic={clinic} onDone={() => setGenerating(null)} autoInvoice={autoInvoice} upsertSubscription={upsertSubscription} />
                )}
              </View>
            );
          })}
          {clinics.length === 0 && <Text style={section.empty}>No clinics yet</Text>}
        </View>

        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {['all', 'paid', 'pending', 'overdue'].map(s => (
            <Pressable
              key={s}
              style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1,
                backgroundColor: statusFilter === s ? Colors.info + '22' : Colors.secondary,
                borderColor: statusFilter === s ? Colors.info : Colors.border }}
              onPress={() => setStatusFilter(s)}
            >
              <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: statusFilter === s ? Colors.info : Colors.textSecondary, textTransform: 'capitalize' }}>{s}</Text>
            </Pressable>
          ))}
        </View>

        <ClinicDropdownPicker clinics={[{ id: '', name: 'All Clinics' }, ...clinics]} value={filterClinic} onChange={setFilterClinic} />

        {isLoading && <ActivityIndicator color={Colors.info} />}

        {filtered.map((inv: any) => {
          const clinicName = inv.clinic?.name ?? clinics.find((c: any) => c.id === inv.clinic_id)?.name ?? 'Unknown Clinic';
          const isPaid = inv.status === 'paid';
          return (
            <View key={inv.id} style={section.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Ionicons name="card-outline" size={18} color={INV_STATUS_MAP[inv.status ?? 'pending']?.color ?? Colors.info} />
                <Text style={[section.name, { flex: 1 }]} numberOfLines={1}>{clinicName}</Text>
                <StatusBadge status={inv.status ?? 'pending'} map={INV_STATUS_MAP} />
              </View>
              {!!inv.description && <Text style={section.sub}>{inv.description}</Text>}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <View>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.text }}>₹{(inv.amount ?? 0).toLocaleString('en-IN')}</Text>
                  <Text style={section.sub}>Due: {fmtDate(inv.due_date)}{isPaid && inv.paid_at ? ` · Paid: ${fmtDate(inv.paid_at)}` : ''}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {!isPaid && (
                    <Pressable
                      style={{ flexDirection: 'row', gap: 5, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, borderWidth: 1, backgroundColor: Colors.warning + '15', borderColor: Colors.warning + '50', opacity: sendingId === inv.id ? 0.6 : 1 }}
                      onPress={() => handleSendInvoice(inv)}
                      disabled={sendingId === inv.id}
                    >
                      {sendingId === inv.id
                        ? <ActivityIndicator size="small" color={Colors.warning} />
                        : <Ionicons name="send-outline" size={14} color={Colors.warning} />}
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.warning }}>Send</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1,
                      backgroundColor: isPaid ? Colors.secondary : Colors.primaryMuted,
                      borderColor: isPaid ? Colors.border : Colors.primary }}
                    onPress={() => togglePaid(inv)}
                    disabled={updateInvoice.isPending}
                  >
                    <Ionicons name={isPaid ? 'arrow-undo-outline' : 'checkmark-circle-outline'} size={15} color={isPaid ? Colors.textMuted : Colors.primary} />
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: isPaid ? Colors.textMuted : Colors.primary }}>
                      {isPaid ? 'Undo' : 'Mark Paid'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
        {filtered.length === 0 && !isLoading && <Text style={section.empty}>No invoices found</Text>}
      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// WhatsApp trigger labels — rebuilt to match the spec's actual automation
// flows (section 5 "WhatsApp automation flows" + per-clinic-type
// "Optional add-on modules" tables), replacing GymApp's membership-expiry
// -specific trigger set (3_days_before / 1_day_before / expiry_day),
// which has no equivalent concept in ClinicBot.
//
// Universal triggers (core, all clinic types):
//   appointment_confirmation, reminder_24h, reminder_2h, reschedule_cancel,
//   reactivation, review_request
// Clinic-type-specific triggers (only relevant when that type's module is
// enabled — actual sending logic lives in the backend server):
//   patch_test_reminder (Skin), recall_6month (Dental),
//   membership_expiry (Wellness), drop_off_reengagement (Physio),
//   chronic_care_followup (GP)
// ─────────────────────────────────────────────────────────────────────────
const TRIGGER_LABEL: Record<string, { label: string; desc: string; tag: string; tagColor: string }> = {
  appointment_confirmation: { label: 'Appointment Confirmation', desc: 'Sent immediately when an appointment is booked via WhatsApp', tag: 'Booking', tagColor: Colors.primary },
  reminder_24h: { label: '24h Before Reminder', desc: 'Sent automatically 24 hours before the appointment', tag: '-24h', tagColor: Colors.info },
  reminder_2h: { label: '2h Before Reminder', desc: 'Sent automatically 2 hours before the appointment', tag: '-2h', tagColor: Colors.warning },
  reschedule_cancel: { label: 'Reschedule / Cancel', desc: 'Patient-initiated reschedule or cancellation confirmation', tag: 'Patient-led', tagColor: Colors.purple },
  reactivation: { label: 'Reactivation Trigger', desc: 'Sent when a patient has been inactive for the configured number of days', tag: 'Win-back', tagColor: '#E1306C' },
  review_request: { label: 'Review Request', desc: 'Sent after visit close, asking for a Google review', tag: 'Post-visit', tagColor: Colors.primary },
  patch_test_reminder: { label: 'Patch Test Reminder', desc: '48h before treatment if a patch test is required (Skin)', tag: 'Skin', tagColor: '#E07BAA' },
  recall_6month: { label: '6-Month Recall', desc: 'Automatic recall reminder based on last visit (Dental)', tag: 'Dental', tagColor: '#5AC8E8' },
  membership_expiry: { label: 'Membership/Package Expiry', desc: 'Sent before a patient package or membership expires (Wellness)', tag: 'Wellness', tagColor: '#8FBC8F' },
  drop_off_reengagement: { label: 'Drop-off Re-engagement', desc: 'Sent after 2 consecutive missed sessions (Physio)', tag: 'Physio', tagColor: '#E8A75A' },
  chronic_care_followup: { label: 'Chronic Care Follow-up', desc: '30/60/90 day reminder per assigned condition (GP)', tag: 'GP', tagColor: '#6B8FE0' },
};

function getTriggerMeta(type: string) {
  return TRIGGER_LABEL[type] ?? { label: type, desc: 'Automated trigger', tag: type.toUpperCase(), tagColor: Colors.textMuted };
}

// ─────────────────────────────────────────────────────────────────────────
// WhatsApp Admin Section — Super Admin configures WABA credentials per
// clinic (was WhatsAppAdminSection, gym -> clinic rename only).
// ─────────────────────────────────────────────────────────────────────────
function WhatsAppAdminSection({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { data: clinics = [] } = useClinics();
  const updateClinic = useUpdateClinic();
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [form, setForm] = useState({ whatsapp_phone_id: '', whatsapp_token: '', whatsapp_number: '' });
  const [saved, setSaved] = useState(false);

  const selectedClinic = clinics.find((c: any) => c.id === selectedClinicId);

  useEffect(() => {
    if (selectedClinic) {
      setForm({
        whatsapp_phone_id: selectedClinic.whatsapp_phone_id || '',
        whatsapp_token: selectedClinic.whatsapp_token || '',
        whatsapp_number: selectedClinic.whatsapp_number || '',
      });
      setSaved(false);
    }
  }, [selectedClinicId]);

  const handleSave = () => {
    if (!selectedClinicId) return;
    updateClinic.mutate({
      id: selectedClinicId,
      whatsapp_phone_id: form.whatsapp_phone_id.trim() || null,
      whatsapp_token: form.whatsapp_token.trim() || null,
      whatsapp_number: form.whatsapp_number.trim() || null,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setSaved(true); setTimeout(() => setSaved(false), 2000); },
      onError: (e: any) => Alert.alert('Error', e.message),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background, paddingTop: insets.top + 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border }}>
        <Pressable onPress={onClose} style={{ padding: 4, marginRight: 8 }}>
          <Ionicons name="chevron-down" size={22} color={Colors.text} />
        </Pressable>
        <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text, flex: 1 }}>WhatsApp Configuration</Text>
        {selectedClinicId && (
          <Pressable
            style={{ backgroundColor: saved ? '#22C55E' : Colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 }}
            onPress={handleSave}
            disabled={updateClinic.isPending}
          >
            {updateClinic.isPending
              ? <ActivityIndicator size="small" color="#000" />
              : <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#000' }}>{saved ? 'Saved ✓' : 'Save'}</Text>}
          </Pressable>
        )}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 20 }}>
        <View style={section.formCard}>
          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.textSecondary, marginBottom: 8 }}>Select Clinic</Text>
          <ClinicDropdownPicker clinics={clinics} value={selectedClinicId} onChange={setSelectedClinicId} />
        </View>

        {!selectedClinicId ? (
          <View style={{ alignItems: 'center', paddingVertical: 40 }}>
            <Ionicons name="logo-whatsapp" size={48} color={Colors.textMuted} />
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted, marginTop: 12 }}>Select a clinic to configure WhatsApp</Text>
          </View>
        ) : (
          <>
            <View style={{ backgroundColor: Colors.info + '15', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.info + '30' }}>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, lineHeight: 18 }}>
                These credentials are used to send WhatsApp messages from this clinic's number. Get them from Meta Business Manager → WhatsApp → API Setup.
              </Text>
            </View>

            {[
              { key: 'whatsapp_number', label: 'WhatsApp Business Number', placeholder: '+91 98765 43210', hint: "The clinic's WhatsApp business number" },
              { key: 'whatsapp_phone_id', label: 'Phone Number ID', placeholder: '1234567890123456', hint: 'From Meta → WhatsApp → API Setup' },
              { key: 'whatsapp_token', label: 'Permanent Access Token', placeholder: 'EAAxxxx...', hint: 'Permanent token from Meta System User' },
            ].map(f => (
              <View key={f.key} style={section.formCard}>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.text, marginBottom: 4 }}>{f.label}</Text>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, marginBottom: 8 }}>{f.hint}</Text>
                <TextInput
                  style={[section.input, { fontFamily: 'Inter_400Regular', fontSize: 13 }]}
                  value={(form as any)[f.key]}
                  onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                  placeholder={f.placeholder}
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry={f.key === 'whatsapp_token'}
                />
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// WhatsApp Owner Section — Clinic Admin's view: trigger templates,
// patient campaigns ("broadcast"), and message log. Was WhatsAppOwnerSection.
// ─────────────────────────────────────────────────────────────────────────
function WhatsAppOwnerSection({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;
  const { data: patients = [] } = usePatients(clinicId);
  const { data: thisClinic } = useClinic(clinicId);
  const { data: templates = [], isLoading: loadingTemplates } = useWhatsappTemplates(thisClinic?.clinic_type);
  const { data: logs = [], isLoading: loadingLogs } = useWhatsappLogs();
  const { data: broadcastsUsed = 0 } = useClinicBroadcastUsage(clinicId);
  const updateTemplate = useUpdateWhatsappTemplate();
  const broadcast = useBroadcastWhatsApp();
  const insertQuery = useInsertSupportQuery();

  const broadcastsLimit = thisClinic?.broadcasts_per_month ?? 1;
  const limitReached = broadcastsUsed >= broadcastsLimit;

  const [tab, setTab] = useState<'triggers' | 'campaign' | 'log'>('triggers');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editMsg, setEditMsg] = useState('');
  const [editError, setEditError] = useState('');
  const [campaignMsg, setCampaignMsg] = useState('');
  const [campaignError, setCampaignError] = useState('');
  const [campaignSuccess, setCampaignSuccess] = useState(false);
  const [campaignResult, setCampaignResult] = useState<{ sent: number; failed: number; total: number } | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [querySent, setQuerySent] = useState(false);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const t = setTimeout(() => setCooldownSeconds(s => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownSeconds]);

  const handleRaiseQuery = () => {
    if (!clinicId) return;
    insertQuery.mutate(
      {
        clinic_id: clinicId,
        sender_name: user?.name || 'Clinic Admin',
        sender_role: 'clinic_admin',
        message: `Requesting an increase to my monthly campaign limit (currently ${broadcastsLimit}/month, already used ${broadcastsUsed}).`,
      },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setQuerySent(true);
        },
      }
    );
  };

  const clinicLogs = logs.filter((l: any) => l.clinic_id === clinicId);

  const handleToggle = (t: any) => {
    updateTemplate.mutate({ id: t.id, is_enabled: !t.is_enabled }, {
      onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    });
  };

  const handleSaveEdit = () => {
    setEditError('');
    if (!editMsg.trim()) { setEditError('Message cannot be empty'); return; }
    updateTemplate.mutate({ id: editingId!, message: editMsg.trim() }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setEditingId(null); },
      onError: (e: any) => setEditError(e.message),
    });
  };

  const handleCampaign = () => {
    setCampaignError('');
    setCampaignSuccess(false);
    setCampaignResult(null);
    if (!campaignMsg.trim()) { setCampaignError('Message is required'); return; }
    if (!clinicId) { setCampaignError('Clinic not found'); return; }
    if (limitReached) { return; }
    broadcast.mutate(
      {
        clinic_id: clinicId,
        message: campaignMsg.trim(),
        sender_name: thisClinic?.name || 'Clinic',
        broadcasts_per_month: broadcastsLimit,
        broadcasts_used: broadcastsUsed,
      },
      {
        onSuccess: (data: any) => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setCampaignMsg('');
          setCampaignSuccess(true);
          setCampaignResult({ sent: data.sent ?? 0, failed: data.failed ?? 0, total: data.total ?? 0 });
          setCooldownSeconds(15);
        },
        onError: (e: any) => {
          if (e.isLimitReached) {
            setCampaignError('LIMIT_REACHED');
          } else {
            setCampaignError(e.message);
          }
        },
      }
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title="WhatsApp" onClose={onClose} />

      <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
        {([
          { key: 'triggers', label: 'Triggers' },
          { key: 'campaign', label: 'Campaigns' },
          { key: 'log', label: 'Message Log' },
        ] as const).map(t => (
          <Pressable
            key={t.key}
            style={{ flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
              backgroundColor: tab === t.key ? '#25D36622' : Colors.secondary,
              borderColor: tab === t.key ? '#25D366' : Colors.border }}
            onPress={() => setTab(t.key)}
          >
            <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: tab === t.key ? '#25D366' : Colors.textSecondary }}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'triggers' && (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>
          <View style={[section.card, { backgroundColor: Colors.secondary, borderColor: Colors.border }]}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <Ionicons name="information-circle-outline" size={16} color={Colors.info} style={{ marginTop: 1 }} />
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary, flex: 1, lineHeight: 18 }}>
                These messages are sent <Text style={{ fontFamily: 'Inter_600SemiBold', color: Colors.text }}>automatically</Text> via WhatsApp to patients. Use variables like <Text style={{ fontFamily: 'Inter_600SemiBold', color: '#25D366' }}>{'{patient_name}'}</Text> which are replaced with real data when sent.
              </Text>
            </View>
          </View>

          {loadingTemplates && <ActivityIndicator color="#25D366" />}

          {templates.map((t: any) => {
            const meta = getTriggerMeta(t.trigger_type ?? '');
            const isEditing = editingId === t.id;
            return (
              <View key={t.id} style={section.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <View style={{ backgroundColor: meta.tagColor + '22', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: meta.tagColor + '55' }}>
                    <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 11, color: meta.tagColor }}>{meta.tag}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={section.name}>{meta.label}</Text>
                    <Text style={[section.sub, { fontSize: 11 }]}>{meta.desc}</Text>
                  </View>
                  {!isEditing && (
                    <Pressable onPress={() => { setEditingId(t.id); setEditMsg(t.message ?? ''); setEditError(''); }}>
                      <Ionicons name="pencil-outline" size={17} color={Colors.primary} style={{ marginRight: 8 }} />
                    </Pressable>
                  )}
                  {updateTemplate.isPending && editingId === null ? (
                    <ActivityIndicator size="small" color="#25D366" />
                  ) : (
                    <Pressable
                      style={{ width: 46, height: 26, borderRadius: 13, backgroundColor: t.is_enabled ? '#25D366' : Colors.secondary, borderWidth: 1, borderColor: t.is_enabled ? '#25D366' : Colors.border, justifyContent: 'center', paddingHorizontal: 2 }}
                      onPress={() => handleToggle(t)}
                    >
                      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: t.is_enabled ? '#000' : Colors.textMuted, alignSelf: t.is_enabled ? 'flex-end' : 'flex-start' }} />
                    </Pressable>
                  )}
                </View>

                {isEditing ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      style={[section.input, { height: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                      value={editMsg}
                      onChangeText={setEditMsg}
                      multiline
                      placeholder="Enter message template..."
                      placeholderTextColor={Colors.textMuted}
                    />
                    <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted }}>
                      Variables: {'{patient_name}'}, {'{clinic_name}'}, {'{appointment_time}'}
                    </Text>
                    {!!editError && (
                      <View style={section.errorBox}>
                        <Ionicons name="alert-circle-outline" size={13} color={Colors.danger} />
                        <Text style={section.errorText}>{editError}</Text>
                      </View>
                    )}
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Pressable style={[section.submitBtn, { flex: 1, backgroundColor: '#25D366' }]} onPress={handleSaveEdit} disabled={updateTemplate.isPending}>
                        {updateTemplate.isPending ? <ActivityIndicator color="#fff" /> : <Text style={[section.submitBtnText, { color: '#fff' }]}>Save</Text>}
                      </Pressable>
                      <Pressable style={[section.cancelBtn, { flex: 1 }]} onPress={() => setEditingId(null)}>
                        <Text style={section.cancelBtnText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={{ backgroundColor: Colors.secondary, borderRadius: 8, padding: 10 }}>
                    <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, lineHeight: 18 }}>{t.message || '(No message set)'}</Text>
                  </View>
                )}
              </View>
            );
          })}

          {templates.length === 0 && !loadingTemplates && (
            <Text style={section.empty}>No triggers configured for this clinic type yet</Text>
          )}
        </ScrollView>
      )}

      {tab === 'campaign' && (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 20 }}>
          <View style={[section.card, { gap: 10 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={analytics.sectionTitle}>Send Patient Campaign</Text>
              <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, color: limitReached ? Colors.danger : Colors.textMuted }}>
                {broadcastsUsed}/{broadcastsLimit} used this month
              </Text>
            </View>

            {limitReached ? (
              <View style={{ backgroundColor: Colors.danger + '15', borderRadius: 10, padding: 14, borderWidth: 1, borderColor: Colors.danger + '40', gap: 10 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <Ionicons name="alert-circle-outline" size={18} color={Colors.danger} />
                  <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.danger, flex: 1, lineHeight: 19 }}>
                    You've reached your monthly campaign limit ({broadcastsLimit}/month). Contact admin to increase your limit, or raise a query below.
                  </Text>
                </View>
                {querySent ? (
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                    <Ionicons name="checkmark-circle-outline" size={15} color={Colors.primary} />
                    <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.primary }}>Query sent to admin</Text>
                  </View>
                ) : (
                  <Pressable
                    style={{ flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.danger, borderRadius: 8, height: 38 }}
                    onPress={handleRaiseQuery}
                    disabled={insertQuery.isPending}
                  >
                    {insertQuery.isPending
                      ? <ActivityIndicator color="#fff" size="small" />
                      : (
                        <>
                          <Ionicons name="chatbubble-ellipses-outline" size={15} color="#fff" />
                          <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#fff' }}>Raise Query to Admin</Text>
                        </>
                      )}
                  </Pressable>
                )}
              </View>
            ) : (
              <>
                <TextInput
                  style={[section.input, { height: 100, textAlignVertical: 'top', paddingTop: 10 }]}
                  placeholder="Type your campaign message..."
                  placeholderTextColor={Colors.textMuted}
                  multiline
                  value={campaignMsg}
                  onChangeText={setCampaignMsg}
                />
                {!!campaignError && campaignError !== 'LIMIT_REACHED' && (
                  <View style={section.errorBox}>
                    <Ionicons name="alert-circle-outline" size={13} color={Colors.danger} />
                    <Text style={section.errorText}>{campaignError}</Text>
                  </View>
                )}
                {campaignSuccess && campaignResult && (
                  <View style={{ gap: 4, backgroundColor: Colors.primaryMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.primary + '40' }}>
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      <Ionicons name="checkmark-circle-outline" size={16} color={Colors.primary} />
                      <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.primary }}>
                        Campaign sent — {campaignResult.sent}/{campaignResult.total} delivered
                      </Text>
                    </View>
                    {campaignResult.failed > 0 && (
                      <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.warning, marginLeft: 24 }}>
                        {campaignResult.failed} message{campaignResult.failed !== 1 ? 's' : ''} failed to deliver — patient may need to message you first, or check WhatsApp setup.
                      </Text>
                    )}
                  </View>
                )}
                <Pressable
                  style={[section.submitBtn, { backgroundColor: '#25D366', opacity: broadcast.isPending || !campaignMsg.trim() || cooldownSeconds > 0 ? 0.5 : 1 }]}
                  onPress={handleCampaign}
                  disabled={broadcast.isPending || !campaignMsg.trim() || cooldownSeconds > 0}
                >
                  {broadcast.isPending
                    ? <ActivityIndicator color="#fff" />
                    : cooldownSeconds > 0
                      ? (
                        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                          <Ionicons name="time-outline" size={16} color="#fff" />
                          <Text style={[section.submitBtnText, { color: '#fff' }]}>Wait {cooldownSeconds}s before next campaign</Text>
                        </View>
                      )
                      : (
                        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                          <Ionicons name="logo-whatsapp" size={16} color="#fff" />
                          <Text style={[section.submitBtnText, { color: '#fff' }]}>Send Campaign</Text>
                        </View>
                      )}
                </Pressable>
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, textAlign: 'center' }}>
                  {patients.length} patients in this clinic
                </Text>
              </>
            )}
          </View>
        </ScrollView>
      )}

      {tab === 'log' && (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 20 }}>
          {loadingLogs && <ActivityIndicator color="#25D366" />}
          {clinicLogs.map((log: any) => (
            <View key={log.id} style={section.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <Ionicons name="logo-whatsapp" size={16} color="#25D366" />
                <Text style={[section.name, { flex: 1 }]}>
                  {log.phone ? log.phone : 'Campaign'}
                </Text>
                <StatusBadge status={log.status ?? 'pending'} map={WA_STATUS_MAP} />
              </View>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary, lineHeight: 18 }} numberOfLines={3}>{log.message}</Text>
              <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, marginTop: 4 }}>{fmtDate(log.created_at)}</Text>
            </View>
          ))}
          {clinicLogs.length === 0 && !loadingLogs && <Text style={section.empty}>No messages sent yet</Text>}
        </ScrollView>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Patient Campaign Modal — was BroadcastWhatsAppModal. Recipient picker
// removed entirely: GymApp broadcast to "members / trainers / both" (a
// staff vs. customer split that made sense when trainers were also
// addressable). In ClinicBot the only broadcast audience is patients —
// there is no equivalent "send to staff via WhatsApp campaign" concept,
// so this modal always targets patients and the recipient picker is gone.
// BroadcastInAppModal (the old in-app patient broadcast) is dropped
// entirely — patients have no app to receive an in-app notification in.
// ─────────────────────────────────────────────────────────────────────────
const CAMPAIGN_TEMPLATES = [
  { label: '🎉 Holiday', text: "Dear Patients, tomorrow is a holiday. The clinic will be closed. We'll be back the day after. Thank you for your understanding!" },
  { label: '⏰ Timing Change', text: "Important update: Our clinic timings have changed. New hours: 9 AM – 7 PM on weekdays, 10 AM – 5 PM on weekends. Sorry for any inconvenience." },
  { label: '🧹 Maintenance', text: "Dear Patients, the clinic will be closed for maintenance tomorrow. We apologize for the inconvenience and will reopen the following day." },
  { label: '🎁 Special Offer', text: "Exciting news! We're running a special offer this month. Reply to this message or call us to know more." },
  { label: '💳 Payment Reminder', text: "Friendly reminder: your pending balance is due. Please visit the clinic or contact reception to settle it. Thank you!" },
  { label: '🌙 Early Close', text: "Dear Patients, the clinic will close early today. Normal hours resume tomorrow. Thank you for your cooperation." },
];

function BroadcastWhatsAppModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const broadcast = useBroadcastWhatsApp();
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState('');

  const handleClose = () => {
    setMessage('');
    setSent(false);
    setSendError('');
    broadcast.reset();
    onClose();
  };

  const handleSend = () => {
    if (!message.trim() || !user?.clinic_id) return;
    setSendError('');
    broadcast.mutate(
      { clinic_id: user.clinic_id, sender_name: user.name, message: message.trim() },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setSent(true);
        },
        onError: (e: any) => {
          setSendError(e?.message || 'Failed to queue campaign. Please try again.');
        },
      }
    );
  };

  if (sent) {
    return (
      <KeyboardAvoidingView style={broadcastStyles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={[broadcastStyles.sheet, { paddingBottom: insets.bottom + 20, alignItems: 'center' }]}>
          <Ionicons name="checkmark-circle" size={54} color="#25D366" style={{ marginBottom: 12 }} />
          <Text style={[broadcastStyles.title, { textAlign: 'center' }]}>Patient Campaign Queued!</Text>
          <Text style={{ color: Colors.textSecondary, fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 8, marginBottom: 20 }}>
            Your message has been queued. WhatsApp messages will be sent to all patients shortly.
          </Text>
          <Pressable style={[broadcastStyles.sendBtn, { backgroundColor: '#25D366' }]} onPress={handleClose}>
            <Text style={[broadcastStyles.sendBtnText, { color: '#fff' }]}>Done</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView style={[broadcastStyles.overlay]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Pressable style={{ flex: 1 }} onPress={handleClose} />
      <View style={[broadcastStyles.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={broadcastStyles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="logo-whatsapp" size={22} color="#25D366" />
            <Text style={broadcastStyles.title}>Patient Campaign</Text>
          </View>
          <Pressable onPress={handleClose}>
            <Ionicons name="close" size={22} color={Colors.text} />
          </Pressable>
        </View>

        <Text style={{ color: Colors.textSecondary, fontFamily: 'Inter_400Regular', fontSize: 13, marginBottom: 14 }}>
          Sends a WhatsApp message to all patients in this clinic via your configured number.
        </Text>

        <Text style={broadcastStyles.label}>Quick Templates</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', gap: 8, paddingRight: 8 }}>
            {CAMPAIGN_TEMPLATES.map(t => (
              <Pressable key={t.label} style={broadcastStyles.templateChip} onPress={() => setMessage(t.text)}>
                <Text style={broadcastStyles.templateChipText}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        <Text style={broadcastStyles.label}>Message</Text>
        <TextInput
          style={broadcastStyles.input}
          placeholder="Type your WhatsApp message..."
          placeholderTextColor={Colors.textMuted}
          value={message}
          onChangeText={setMessage}
          multiline
          numberOfLines={5}
          textAlignVertical="top"
        />
        <Text style={{ color: Colors.textMuted, fontFamily: 'Inter_400Regular', fontSize: 11, marginBottom: 8 }}>
          {message.length}/1000 characters
        </Text>

        {!!sendError && (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, marginBottom: 12, borderWidth: 1, borderColor: Colors.danger + '40' }}>
            <Ionicons name="alert-circle-outline" size={16} color={Colors.danger} style={{ marginTop: 1 }} />
            <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 }}>{sendError}</Text>
          </View>
        )}

        <Pressable
          style={[broadcastStyles.sendBtn, { backgroundColor: '#25D366' }, (!message.trim() || broadcast.isPending) && { opacity: 0.5 }]}
          onPress={handleSend}
          disabled={!message.trim() || broadcast.isPending}
        >
          {broadcast.isPending
            ? <ActivityIndicator color="#fff" />
            : <>
                <Ionicons name="logo-whatsapp" size={16} color="#fff" />
                <Text style={[broadcastStyles.sendBtnText, { color: '#fff' }]}>Send to All Patients</Text>
              </>
          }
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const broadcastStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: Colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text },
  label: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 4 },
  recipientRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  recipientBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center',
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border,
    flexDirection: 'row', justifyContent: 'center', gap: 4,
  },
  recipientBtnActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  recipientText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  recipientTextActive: { color: '#000' },
  input: {
    backgroundColor: Colors.secondary, borderRadius: 12, padding: 14, minHeight: 120,
    fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text,
    borderWidth: 1, borderColor: Colors.border, marginBottom: 14,
  },
  templateChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20,
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border,
  },
  templateChipText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.text },
  sendBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.primary, borderRadius: 12, padding: 14,
  },
  sendBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#000' },
});

// ─────────────────────────────────────────────────────────────────────────
// Staff Section — NEW. GymApp had no equivalent: trainers were managed
// from the dedicated trainers.tsx tab and there was no separate
// "receptionist" role to manage from More. ClinicBot's Doctors get their
// own dedicated tab (doctors.tsx); Receptionists are managed here since
// they don't need a full dedicated tab of their own.
// ─────────────────────────────────────────────────────────────────────────
function StaffSection({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;
  const { data: receptionists = [], isLoading } = useReceptionists(clinicId);
  const insertStaff = useInsertStaff();
  const insertActivity = useInsertActivity();

  const [showAdd, setShowAdd] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [formError, setFormError] = useState('');

  const handleAdd = () => {
    setFormError('');
    if (!form.name || !form.phone || !form.email) { setFormError('Name, phone and email are required'); return; }
    if (!form.password || form.password.length < 6) { setFormError('Password must be at least 6 characters'); return; }

    insertStaff.mutate({
      clinic_id: clinicId || '',
      name: form.name,
      email: form.email,
      password: form.password,
      role: 'receptionist',
      phone: form.phone,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        insertActivity.mutate({ clinic_id: clinicId || null, actor_name: user?.name || 'Admin', action: 'Added receptionist', details: form.name });
        setShowAdd(false);
        setForm({ name: '', email: '', phone: '', password: '' });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title="Staff (Receptionists)" onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>

        {!showAdd ? (
          <Pressable style={section.addBtn} onPress={() => setShowAdd(true)}>
            <Ionicons name="add" size={18} color={Colors.primary} />
            <Text style={section.addBtnText}>Add Receptionist</Text>
          </Pressable>
        ) : (
          <View style={section.formCard}>
            <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 15, color: Colors.text, marginBottom: 4 }}>New Receptionist</Text>
            {[
              { key: 'name', label: 'Full Name', keyboard: 'default' },
              { key: 'phone', label: 'Phone', keyboard: 'phone-pad' },
              { key: 'email', label: 'Email (login)', keyboard: 'email-address' },
            ].map(f => (
              <TextInput
                key={f.key}
                style={[section.input, { marginTop: 8 }]}
                placeholder={f.label}
                placeholderTextColor={Colors.textMuted}
                value={(form as any)[f.key]}
                onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                keyboardType={f.keyboard as any}
                autoCapitalize={f.key === 'email' ? 'none' : 'words'}
              />
            ))}
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.secondary, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, marginTop: 8 }}>
              <TextInput
                style={[section.input, { flex: 1, borderWidth: 0, backgroundColor: 'transparent' }]}
                placeholder="Password (min 6 chars)"
                placeholderTextColor={Colors.textMuted}
                value={form.password}
                onChangeText={v => setForm(p => ({ ...p, password: v }))}
                secureTextEntry={!showPass}
              />
              <Pressable onPress={() => setShowPass(s => !s)} style={{ padding: 10 }}>
                <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={18} color={Colors.textMuted} />
              </Pressable>
            </View>
            {!!formError && <Text style={{ color: Colors.danger, fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 6 }}>{formError}</Text>}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Pressable style={[section.submitBtn, { flex: 1, opacity: insertStaff.isPending ? 0.6 : 1 }]} onPress={handleAdd} disabled={insertStaff.isPending}>
                {insertStaff.isPending ? <ActivityIndicator color="#000" /> : <Text style={section.submitBtnText}>Add Receptionist</Text>}
              </Pressable>
              <Pressable style={[section.cancelBtn, { flex: 1 }]} onPress={() => { setShowAdd(false); setFormError(''); }}>
                <Text style={section.cancelBtnText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        )}

        {isLoading ? <ActivityIndicator color={Colors.primary} /> : (
          <View style={section.card}>
            <Text style={analytics.sectionTitle}>{receptionists.length} receptionist{receptionists.length !== 1 ? 's' : ''}</Text>
            {receptionists.map((r: any) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 10 }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.infoMuted, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.info }}>{(r.name || 'R')[0].toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text }}>{r.name}</Text>
                  {!!r.email && <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted }}>{r.email}</Text>}
                </View>
              </View>
            ))}
            {receptionists.length === 0 && <Text style={section.empty}>No receptionists yet</Text>}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Send Query Modal — all staff roles (was SendQueryModal). Recipient
// options simplified: there's no "Trainer" recipient since patients
// never send queries (no patient login at all).
// ─────────────────────────────────────────────────────────────────────────
function SendQueryModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const insertQuery = useInsertSupportQuery();
  const [message, setMessage] = useState('');
  const [recipient, setRecipient] = useState('Admin');
  const [sent, setSent] = useState(false);

  const recipientOptions =
    user?.role === 'doctor' || user?.role === 'receptionist' ? ['Clinic Admin', 'Support']
    : ['Support'];

  const handleSend = () => {
    if (!message.trim()) return;
    insertQuery.mutate(
      {
        clinic_id: user?.clinic_id,
        sender_name: user?.name || 'Unknown',
        sender_role: user?.role || 'unknown',
        message: message.trim(),
        recipient,
      },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setSent(true);
        },
      }
    );
  };

  return (
    <KeyboardAvoidingView
      style={[broadcastStyles.overlay]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <View style={[broadcastStyles.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={broadcastStyles.header}>
          <Text style={broadcastStyles.title}>Send a Query</Text>
          <Pressable onPress={onClose}>
            <Ionicons name="close" size={22} color={Colors.text} />
          </Pressable>
        </View>
        {sent ? (
          <View style={queryStyles.sentBox}>
            <Ionicons name="checkmark-circle" size={40} color={Colors.primary} />
            <Text style={queryStyles.sentTitle}>Query Sent!</Text>
            <Text style={queryStyles.sentSub}>Your message has been sent. We'll get back to you shortly.</Text>
            <Pressable style={queryStyles.doneBtn} onPress={onClose}>
              <Text style={queryStyles.doneBtnText}>Done</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={broadcastStyles.label}>Send To</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {recipientOptions.map(r => (
                  <Pressable
                    key={r}
                    style={[broadcastStyles.recipientBtn, { flex: 0, paddingHorizontal: 16 }, recipient === r && broadcastStyles.recipientBtnActive]}
                    onPress={() => setRecipient(r)}
                  >
                    <Text style={[broadcastStyles.recipientText, recipient === r && broadcastStyles.recipientTextActive]}>{r}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <Text style={broadcastStyles.label}>Your Message</Text>
            <TextInput
              style={broadcastStyles.input}
              placeholder="Describe your issue or question..."
              placeholderTextColor={Colors.textMuted}
              value={message}
              onChangeText={setMessage}
              multiline
              numberOfLines={5}
              textAlignVertical="top"
            />
            {insertQuery.isError && (
              <Text style={{ color: Colors.danger, fontSize: 13, marginBottom: 8, fontFamily: 'Inter_400Regular' }}>
                Failed to send. Please try again.
              </Text>
            )}
            <Pressable
              style={[broadcastStyles.sendBtn, (!message.trim() || insertQuery.isPending) && { opacity: 0.5 }]}
              onPress={handleSend}
              disabled={!message.trim() || insertQuery.isPending}
            >
              {insertQuery.isPending
                ? <ActivityIndicator color="#000" />
                : <>
                    <Ionicons name="send-outline" size={16} color="#000" />
                    <Text style={broadcastStyles.sendBtnText}>Submit Query</Text>
                  </>
              }
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const queryStyles = StyleSheet.create({
  sentBox: { alignItems: 'center', paddingVertical: 20, gap: 10 },
  sentTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  sentSub: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.textMuted, textAlign: 'center' },
  doneBtn: {
    backgroundColor: Colors.primary, borderRadius: 12, paddingHorizontal: 32, paddingVertical: 12, marginTop: 8,
  },
  doneBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#000' },
});

const signOutModal = StyleSheet.create({
  overlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center', justifyContent: 'center', padding: 24,
  },
  card: {
    backgroundColor: Colors.card, borderRadius: 20, padding: 24,
    width: '100%', maxWidth: 340, alignItems: 'center', gap: 12,
    borderWidth: 1, borderColor: Colors.border,
  },
  iconWrap: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: Colors.dangerMuted, alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  title: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  message: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.textSecondary, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 8 },
  cancelBtn: {
    flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border,
  },
  cancelText: { fontFamily: 'Inter_500Medium', fontSize: 15, color: Colors.textSecondary },
  confirmBtn: {
    flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.danger,
  },
  confirmText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#fff' },
});

const analytics = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: {
    width: '47%', backgroundColor: Colors.card, borderRadius: 12, padding: 12, alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border, borderTopWidth: 2,
  },
  cardLabel: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  cardValue: { fontFamily: 'Inter_700Bold', fontSize: 24 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text, marginBottom: 8 },
  funnelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  funnelLabel: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary, width: 70 },
  barWrapper: { flex: 1, height: 8, backgroundColor: Colors.secondary, borderRadius: 4, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: 4, minWidth: 4 },
  funnelCount: { fontFamily: 'Inter_600SemiBold', fontSize: 12, width: 28, textAlign: 'right' },
});

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  userCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: Colors.card, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: Colors.border, marginBottom: 4,
  },
  userAvatar: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
  },
  userAvatarText: { fontFamily: 'Inter_700Bold', fontSize: 20 },
  userInfo: { flex: 1 },
  userName: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.text },
  userEmail: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  roleBadge: {
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1,
  },
  roleText: { fontFamily: 'Inter_500Medium', fontSize: 12, textTransform: 'capitalize' },
  menuItem: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: Colors.card, borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: Colors.border,
  },
  menuIcon: {
    width: 40, height: 40, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  menuLabel: { fontFamily: 'Inter_500Medium', fontSize: 15, color: Colors.text, flex: 1 },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 4 },
});

const section = StyleSheet.create({
  card: {
    backgroundColor: Colors.card, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: Colors.border, gap: 8,
  },
  formCard: {
    backgroundColor: Colors.card, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: Colors.border, gap: 8,
  },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  empty: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center', paddingVertical: 20 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.primaryMuted, borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: Colors.primary + '40',
  },
  addBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.primary, flex: 1 },
  input: {
    backgroundColor: Colors.secondary, borderRadius: 10, height: 44,
    paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text,
    borderWidth: 1, borderColor: Colors.border,
  },
  submitBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.primary, borderRadius: 12, padding: 14,
  },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#000' },
  cancelBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.secondary, borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: Colors.border,
  },
  cancelBtnText: { fontFamily: 'Inter_500Medium', fontSize: 15, color: Colors.textSecondary },
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10,
    borderWidth: 1, borderColor: Colors.danger + '40',
  },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  closeBtn: { padding: 4 },
  pickerChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border },
  pickerChipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  pickerChipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  pickerChipTextActive: { color: Colors.primary },
});

// ─────────────────────────────────────────────────────────────────────────
// My Modules — Clinic Admin's READ-ONLY view (Service version, confirmed).
// No toggle control here at all — matches GymApp's MyModulesSection
// exactly, gym -> clinic rename only.
// ─────────────────────────────────────────────────────────────────────────
function MyModulesSection({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { data: clinicModules = [], isLoading } = useClinicModules(user?.clinic_id || null);
  const { data: latestInvoice } = useLatestInvoice(user?.clinic_id || null);
  const { data: subscription } = useClinicSubscriptionByClinic(user?.clinic_id || null);

  const enabledModules = clinicModules.filter((cm: any) => cm.is_enabled);

  const invoiceAmount = latestInvoice?.amount ?? 0;
  const startDate = subscription?.start_date ?? latestInvoice?.created_at?.split('T')[0] ?? null;
  const endDate = subscription?.end_date ?? latestInvoice?.due_date ?? null;
  const daysLeft = endDate ? Math.ceil((new Date(endDate).getTime() - Date.now()) / 86400000) : null;
  const isExpiring = daysLeft !== null && daysLeft <= 30 && daysLeft > 0;
  const isExpired = daysLeft !== null && daysLeft <= 0;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title="My Modules" onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 20 }}>

        {(isExpiring || isExpired) && (
          <View style={{ flexDirection: "row", gap: 10, backgroundColor: Colors.warningMuted, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.warning + "55" }}>
            <Ionicons name="warning-outline" size={18} color={Colors.warning} />
            <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, color: Colors.warning, flex: 1, lineHeight: 18 }}>
              {isExpired ? "Your subscription has expired. Contact the platform admin to renew." : `Subscription expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}.`}
            </Text>
          </View>
        )}

        {isLoading ? (
          <ActivityIndicator color={Colors.primary} />
        ) : enabledModules.length === 0 ? (
          <View style={{ alignItems: "center", paddingVertical: 40 }}>
            <Ionicons name="grid-outline" size={40} color={Colors.textMuted} />
            <Text style={{ fontFamily: "Inter_500Medium", fontSize: 15, color: Colors.textMuted, marginTop: 12 }}>No modules assigned</Text>
            <Text style={{ fontFamily: "Inter_400Regular", fontSize: 13, color: Colors.textMuted, marginTop: 6, textAlign: "center" }}>
              Contact the platform admin to enable modules for your clinic.
            </Text>
          </View>
        ) : (
          <>
            <View style={[section.card, { borderTopWidth: 2, borderTopColor: Colors.primary }]}>
              <Text style={analytics.sectionTitle}>Active Modules ({enabledModules.length})</Text>
              {enabledModules.map((cm: any) => (
                <View key={cm.id} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 12 }}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: Colors.primaryMuted, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.primary + "40" }}>
                    <Ionicons name="checkmark-circle" size={20} color={Colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 14, color: Colors.text }}>{cm.module?.name || "Unknown"}</Text>
                    {!!cm.module?.description && (
                      <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: Colors.textSecondary, marginTop: 2 }}>{cm.module.description}</Text>
                    )}
                  </View>
                </View>
              ))}
            </View>

            <View style={{ backgroundColor: Colors.primaryMuted, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: Colors.primary + "40", gap: 8 }}>
              <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: Colors.textSecondary, textTransform: "uppercase", letterSpacing: 0.5 }}>Subscription</Text>
              <Text style={{ fontFamily: "Inter_700Bold", fontSize: 28, color: Colors.primary }}>
                ₹{invoiceAmount.toLocaleString("en-IN")}
                <Text style={{ fontFamily: "Inter_400Regular", fontSize: 14, color: Colors.textSecondary }}>/month</Text>
              </Text>
              <View style={{ gap: 4 }}>
                {!!startDate && (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Text style={{ fontFamily: "Inter_500Medium", fontSize: 12, color: Colors.textMuted, width: 60 }}>Started</Text>
                    <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: Colors.text }}>{startDate}</Text>
                  </View>
                )}
                {!!endDate && (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Text style={{ fontFamily: "Inter_500Medium", fontSize: 12, color: Colors.textMuted, width: 60 }}>Renews</Text>
                    <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: isExpiring || isExpired ? Colors.warning : Colors.text }}>
                      {endDate}{daysLeft !== null && daysLeft > 0 ? ` (${daysLeft}d left)` : isExpired ? " (Expired)" : ""}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={{ fontFamily: "Inter_400Regular", fontSize: 12, color: Colors.textMuted }}>
                Contact the platform admin to add or change modules.
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Clinic Knowledge Base — was GymKnowledgeSection. "Membership Plans"
// renamed to "Services" (treatment/service menu with duration+price,
// matching the spec's services field), gym_name -> clinic_name,
// trainer_info -> doctor_info.
// ─────────────────────────────────────────────────────────────────────────
function ClinicKnowledgeSection({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data: knowledge, isLoading } = useClinicKnowledge(user?.clinic_id);
  const upsert = useUpsertClinicKnowledge();

  const [form, setForm] = useState({
    clinic_name: '', tagline: '', description: '',
    location_address: '', location_maps_url: '',
    phone: '', email: '', website_url: '',
    weekday_open: '9:00 AM', weekday_close: '7:00 PM',
    weekend_open: '10:00 AM', weekend_close: '5:00 PM',
    is_open_sundays: false,
    current_offers: '', doctor_info: '', instagram_id: '', additional_info: '',
  });
  const [saved, setSaved] = useState(false);

  const [facilities, setFacilities] = useState<string[]>([]);
  const [facilityInput, setFacilityInput] = useState('');

  const addFacility = () => {
    const v = facilityInput.trim();
    if (v && !facilities.includes(v)) setFacilities(p => [...p, v]);
    setFacilityInput('');
  };
  const removeFacility = (i: number) => setFacilities(p => p.filter((_, idx) => idx !== i));

  type ServiceItem = { name: string; price: string; duration: string; description: string };
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [serviceForm, setServiceForm] = useState<ServiceItem>({ name: '', price: '', duration: '', description: '' });
  const [editingServiceIdx, setEditingServiceIdx] = useState<number | null>(null);

  const addService = () => {
    if (!serviceForm.name || !serviceForm.price) return;
    if (editingServiceIdx !== null) {
      setServices(p => p.map((sv, i) => i === editingServiceIdx ? { ...serviceForm } : sv));
      setEditingServiceIdx(null);
    } else {
      setServices(p => [...p, { ...serviceForm }]);
    }
    setServiceForm({ name: '', price: '', duration: '', description: '' });
  };
  const removeService = (i: number) => setServices(p => p.filter((_, idx) => idx !== i));
  const editService = (i: number) => { setServiceForm({ ...services[i] }); setEditingServiceIdx(i); };

  useEffect(() => {
    if (knowledge) {
      setForm({
        clinic_name: knowledge.clinic_name || '',
        tagline: knowledge.tagline || '',
        description: knowledge.description || '',
        location_address: knowledge.location_address || '',
        location_maps_url: knowledge.location_maps_url || '',
        phone: knowledge.phone || '',
        email: knowledge.email || '',
        website_url: knowledge.website_url || '',
        weekday_open: knowledge.weekday_open || '9:00 AM',
        weekday_close: knowledge.weekday_close || '7:00 PM',
        weekend_open: knowledge.weekend_open || '10:00 AM',
        weekend_close: knowledge.weekend_close || '5:00 PM',
        is_open_sundays: knowledge.is_open_sundays ?? false,
        current_offers: knowledge.current_offers || '',
        doctor_info: knowledge.doctor_info || '',
        instagram_id: knowledge.instagram_id || '',
        additional_info: knowledge.additional_info || '',
      });
      const facs = knowledge.facilities || [];
      setFacilities(Array.isArray(facs) ? facs.map(String) : []);
      const svcs = knowledge.services || [];
      setServices(Array.isArray(svcs) ? svcs.map((s: any) => ({
        name: s.name || '', price: String(s.price || ''),
        duration: s.duration || '', description: s.description || '',
      })) : []);
    }
  }, [knowledge]);

  const handleSave = () => {
    upsert.mutate({
      clinic_id: user?.clinic_id,
      ...form,
      services,
      facilities,
    }, {
      onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); },
    });
  };

  const field = (key: string, label: string, placeholder: string, multiline = false) => (
    <View key={key} style={kbSt.field}>
      <Text style={kbSt.label}>{label}</Text>
      <TextInput
        style={[kbSt.input, multiline && { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        value={(form as any)[key]}
        onChangeText={v => setForm(p => ({ ...p, [key]: v }))}
        multiline={multiline}
      />
    </View>
  );

  return (
    <View style={[kbSt.container, { paddingTop: insets.top + 8 }]}>
      <View style={kbSt.header}>
        <Pressable onPress={onClose} style={kbSt.closeBtn}>
          <Ionicons name="chevron-down" size={22} color={Colors.text} />
        </Pressable>
        <Text style={kbSt.headerTitle}>Clinic Knowledge Base</Text>
        <Pressable
          style={[kbSt.saveBtn, saved && { backgroundColor: '#22C55E' }]}
          onPress={handleSave}
          disabled={upsert.isPending}
        >
          {upsert.isPending
            ? <ActivityIndicator size="small" color="#000" />
            : <Text style={kbSt.saveBtnText}>{saved ? 'Saved ✓' : 'Save'}</Text>}
        </Pressable>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: 40 }}>

          <View style={kbSt.infoBox}>
            <Ionicons name="information-circle-outline" size={15} color={Colors.info} />
            <Text style={kbSt.infoText}>
              This information is used by AI to answer questions from patient enquiries on WhatsApp and Instagram.
            </Text>
          </View>

          <Text style={kbSt.section}>Basic Info</Text>
          {field('clinic_name', 'Clinic Name', 'Glow Skin Clinic')}
          {field('tagline', 'Tagline', 'Healthy skin, confident you')}
          {field('description', 'Description', 'Tell us about your clinic...', true)}
          {field('phone', 'Phone Number', '+91 98765 43210')}
          {field('email', 'Email', 'clinic@email.com')}
          {field('website_url', 'Website URL', 'https://yourclinic.com')}

          <Text style={kbSt.section}>Location</Text>
          {field('location_address', 'Full Address', '123 Main Road, Hyderabad, TS')}
          {field('location_maps_url', 'Google Maps Link', 'https://maps.google.com/...')}

          <Text style={kbSt.section}>Timings</Text>
          <View style={kbSt.row}>
            <View style={[kbSt.field, { flex: 1 }]}>
              <Text style={kbSt.label}>Weekday Open</Text>
              <TextInput style={kbSt.input} value={form.weekday_open} onChangeText={v => setForm(p => ({ ...p, weekday_open: v }))} placeholder="9:00 AM" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={[kbSt.field, { flex: 1 }]}>
              <Text style={kbSt.label}>Weekday Close</Text>
              <TextInput style={kbSt.input} value={form.weekday_close} onChangeText={v => setForm(p => ({ ...p, weekday_close: v }))} placeholder="7:00 PM" placeholderTextColor={Colors.textMuted} />
            </View>
          </View>
          <View style={kbSt.row}>
            <View style={[kbSt.field, { flex: 1 }]}>
              <Text style={kbSt.label}>Weekend Open</Text>
              <TextInput style={kbSt.input} value={form.weekend_open} onChangeText={v => setForm(p => ({ ...p, weekend_open: v }))} placeholder="10:00 AM" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={[kbSt.field, { flex: 1 }]}>
              <Text style={kbSt.label}>Weekend Close</Text>
              <TextInput style={kbSt.input} value={form.weekend_close} onChangeText={v => setForm(p => ({ ...p, weekend_close: v }))} placeholder="5:00 PM" placeholderTextColor={Colors.textMuted} />
            </View>
          </View>
          <View style={kbSt.switchRow}>
            <Text style={kbSt.switchLabel}>Open on Sundays</Text>
            <Switch
              value={form.is_open_sundays}
              onValueChange={v => setForm(p => ({ ...p, is_open_sundays: v }))}
              trackColor={{ true: Colors.primary }}
            />
          </View>

          <Text style={kbSt.section}>Services</Text>
          {services.map((sv, i) => (
            <View key={i} style={kbSt.planCard}>
              <View style={{ flex: 1 }}>
                <Text style={kbSt.planName}>{sv.name}</Text>
                <Text style={kbSt.planMeta}>₹{sv.price}{sv.duration ? `  ·  ${sv.duration}` : ''}</Text>
                {!!sv.description && <Text style={kbSt.planDesc}>{sv.description}</Text>}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => editService(i)} style={kbSt.planIconBtn}>
                  <Ionicons name="pencil-outline" size={16} color={Colors.info} />
                </Pressable>
                <Pressable onPress={() => removeService(i)} style={kbSt.planIconBtn}>
                  <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                </Pressable>
              </View>
            </View>
          ))}
          <View style={kbSt.planFormBox}>
            <Text style={[kbSt.label, { marginBottom: 8 }]}>{editingServiceIdx !== null ? 'Edit Service' : 'Add Service'}</Text>
            <View style={kbSt.row}>
              <View style={{ flex: 1 }}>
                <TextInput style={kbSt.input} placeholder="Name (e.g. Chemical Peel)" placeholderTextColor={Colors.textMuted}
                  value={serviceForm.name} onChangeText={v => setServiceForm(p => ({ ...p, name: v }))} />
              </View>
              <View style={{ flex: 1 }}>
                <TextInput style={kbSt.input} placeholder="Price" placeholderTextColor={Colors.textMuted}
                  value={serviceForm.price} onChangeText={v => setServiceForm(p => ({ ...p, price: v }))} keyboardType="numeric" />
              </View>
            </View>
            <View style={{ marginTop: 8 }}>
              <TextInput style={kbSt.input} placeholder="Duration (e.g. 45 mins)" placeholderTextColor={Colors.textMuted}
                value={serviceForm.duration} onChangeText={v => setServiceForm(p => ({ ...p, duration: v }))} />
            </View>
            <View style={{ marginTop: 8 }}>
              <TextInput style={kbSt.input} placeholder="Description (optional)" placeholderTextColor={Colors.textMuted}
                value={serviceForm.description} onChangeText={v => setServiceForm(p => ({ ...p, description: v }))} />
            </View>
            <Pressable
              style={[kbSt.addTagBtn, (!serviceForm.name || !serviceForm.price) && { opacity: 0.4 }]}
              onPress={addService} disabled={!serviceForm.name || !serviceForm.price}
            >
              <Ionicons name={editingServiceIdx !== null ? "checkmark" : "add"} size={16} color="#000" />
              <Text style={kbSt.addTagBtnText}>{editingServiceIdx !== null ? 'Update Service' : 'Add Service'}</Text>
            </Pressable>
            {editingServiceIdx !== null && (
              <Pressable style={[kbSt.addTagBtn, { backgroundColor: Colors.card, marginTop: 6 }]}
                onPress={() => { setEditingServiceIdx(null); setServiceForm({ name: '', price: '', duration: '', description: '' }); }}>
                <Text style={[kbSt.addTagBtnText, { color: Colors.textSecondary }]}>Cancel</Text>
              </Pressable>
            )}
          </View>

          <Text style={kbSt.section}>Facilities</Text>
          <View style={kbSt.tagWrap}>
            {facilities.map((f, i) => (
              <Pressable key={i} style={kbSt.tag} onPress={() => removeFacility(i)}>
                <Text style={kbSt.tagText}>{f}</Text>
                <Ionicons name="close-circle" size={14} color={Colors.primary} style={{ marginLeft: 4 }} />
              </Pressable>
            ))}
          </View>
          <View style={kbSt.tagInputRow}>
            <TextInput
              style={[kbSt.input, { flex: 1 }]}
              placeholder="e.g. Waiting Lounge, Sterile Rooms..."
              placeholderTextColor={Colors.textMuted}
              value={facilityInput}
              onChangeText={setFacilityInput}
              onSubmitEditing={addFacility}
              returnKeyType="done"
            />
            <Pressable style={kbSt.addTagBtn} onPress={addFacility}>
              <Ionicons name="add" size={18} color="#000" />
            </Pressable>
          </View>

          <Text style={kbSt.section}>Other Info</Text>
          {field('current_offers', 'Current Offers / Discounts', 'e.g. 15% off first consultation this month')}
          {field('doctor_info', 'Doctor Info', 'e.g. 2 dermatologists with 8+ years experience', true)}
          {field('instagram_id', 'Instagram Page ID', 'Required for Instagram DM automation')}
          {field('additional_info', 'Additional Info for AI', 'Any other context the AI should know...', true)}

        </ScrollView>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Automation Config — Clinic Admin's per-clinic toggle panel (was
// AutomationConfigSection). Triggers updated to match ClinicBot's actual
// spec flows: appointment reminders / review requests / reactivation
// replace GymApp's expiry-reminders / diet-messages, and the module
// gates check for clinic-relevant module names (Instagram leads is
// still a real optional module; "Trainer login and diet charts" has no
// ClinicBot equivalent and is removed as a gate).
// ─────────────────────────────────────────────────────────────────────────
function AutomationConfigSection({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data: config, isLoading } = useClinicAutomationConfig(user?.clinic_id);
  const { data: enabledModules } = useEnabledModules(user?.clinic_id);
  const upsert = useUpsertClinicAutomationConfig();

  const hasInstagram = enabledModules?.has('instagram leads') || enabledModules?.has('Instagram Leads') || false;

  const [form, setForm] = useState({
    whatsapp_automation_enabled: true,
    instagram_automation_enabled: false,
    enquiry_pipeline_enabled: true,
    patient_query_enabled: true,
    appointment_reminders_enabled: true,
    review_request_enabled: true,
    reactivation_trigger_enabled: true,
    subscription_reminders_enabled: true,
    reminder_24h_time: '18:00',
    reminder_2h_enabled: true,
    review_request_delay_hours: 2,
    reactivation_days_inactive: 30,
    subscription_reminder_time: '09:00',
  });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (config) {
      setForm({
        whatsapp_automation_enabled: config.whatsapp_automation_enabled ?? true,
        instagram_automation_enabled: config.instagram_automation_enabled ?? false,
        enquiry_pipeline_enabled: config.enquiry_pipeline_enabled ?? true,
        patient_query_enabled: config.patient_query_enabled ?? true,
        appointment_reminders_enabled: config.appointment_reminders_enabled ?? true,
        review_request_enabled: config.review_request_enabled ?? true,
        reactivation_trigger_enabled: config.reactivation_trigger_enabled ?? true,
        subscription_reminders_enabled: config.subscription_reminders_enabled ?? true,
        reminder_24h_time: config.reminder_24h_time || '18:00',
        reminder_2h_enabled: config.reminder_2h_enabled ?? true,
        review_request_delay_hours: config.review_request_delay_hours ?? 2,
        reactivation_days_inactive: config.reactivation_days_inactive ?? 30,
        subscription_reminder_time: config.subscription_reminder_time || '09:00',
      });
    }
  }, [config]);

  const handleSave = () => {
    upsert.mutate({ clinic_id: user?.clinic_id, ...form }, {
      onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); },
    });
  };

  const toggle = (key: string, label: string, subtitle?: string) => (
    <View key={key} style={acSt.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={acSt.toggleLabel}>{label}</Text>
        {!!subtitle && <Text style={acSt.toggleSub}>{subtitle}</Text>}
      </View>
      <Switch
        value={(form as any)[key]}
        onValueChange={v => setForm(p => ({ ...p, [key]: v }))}
        trackColor={{ true: Colors.primary }}
      />
    </View>
  );

  const timeField = (key: string, label: string) => (
    <View key={key} style={acSt.field}>
      <Text style={acSt.fieldLabel}>{label}</Text>
      <TextInput
        style={acSt.fieldInput}
        value={(form as any)[key]}
        onChangeText={v => setForm(p => ({ ...p, [key]: v }))}
        placeholder="07:00"
        placeholderTextColor={Colors.textMuted}
      />
      <Text style={acSt.fieldHint}>24hr format e.g. 07:00, 18:30</Text>
    </View>
  );

  return (
    <View style={[acSt.container, { paddingTop: insets.top + 8 }]}>
      <View style={acSt.header}>
        <Pressable onPress={onClose} style={acSt.closeBtn}>
          <Ionicons name="chevron-down" size={22} color={Colors.text} />
        </Pressable>
        <Text style={acSt.headerTitle}>Automation Settings</Text>
        <Pressable
          style={[acSt.saveBtn, saved && { backgroundColor: '#22C55E' }]}
          onPress={handleSave}
          disabled={upsert.isPending}
        >
          {upsert.isPending
            ? <ActivityIndicator size="small" color="#000" />
            : <Text style={acSt.saveBtnText}>{saved ? 'Saved ✓' : 'Save'}</Text>}
        </Pressable>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 4, paddingBottom: 40 }}>

          <Text style={acSt.section}>Base Automation</Text>
          {toggle('whatsapp_automation_enabled', 'WhatsApp Automation', 'AI replies to incoming WhatsApp messages')}
          {toggle('patient_query_enabled', 'Patient Query Answering', 'AI answers existing patient questions using clinic knowledge')}
          {toggle('appointment_reminders_enabled', 'Appointment Reminders', '24h and 2h WhatsApp reminders before appointments')}
          {toggle('review_request_enabled', 'Review Requests', 'Auto WhatsApp asking for a Google review after visit close')}
          {toggle('reactivation_trigger_enabled', 'Reactivation Trigger', 'Re-engagement message after a patient has been inactive')}
          {toggle('subscription_reminders_enabled', 'Subscription Reminders', 'Remind clinic admin before their platform subscription expires')}

          <Text style={acSt.section}>Enquiry Pipeline</Text>
          {toggle('enquiry_pipeline_enabled', 'Enquiry Pipeline', 'Auto-capture & manage patient enquiries through AI pipeline')}

          <Text style={acSt.section}>Instagram</Text>
          {hasInstagram
            ? toggle('instagram_automation_enabled', 'Instagram Automation', 'AI replies to Instagram DMs')
            : <View style={[acSt.toggleRow, { opacity: 0.45 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={acSt.toggleLabel}>Instagram Automation</Text>
                  <Text style={[acSt.toggleSub, { color: Colors.danger }]}>🔒 Requires Instagram Leads module</Text>
                </View>
                <Switch value={false} disabled />
              </View>}

          <Text style={acSt.section}>Timing Settings</Text>
          {form.appointment_reminders_enabled && (
            <>
              {timeField('reminder_24h_time', '24h Reminder Send Time')}
              <View style={acSt.field}>
                {toggle('reminder_2h_enabled', '2h Reminder Enabled', 'In addition to the 24h reminder')}
              </View>
            </>
          )}
          {form.review_request_enabled && (
            <View style={acSt.field}>
              <Text style={acSt.fieldLabel}>Review Request Delay (hours after visit)</Text>
              <TextInput
                style={acSt.fieldInput}
                value={String(form.review_request_delay_hours)}
                onChangeText={v => setForm(p => ({ ...p, review_request_delay_hours: parseInt(v) || 2 }))}
                keyboardType="numeric"
                placeholder="2"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
          )}
          {form.reactivation_trigger_enabled && (
            <View style={acSt.field}>
              <Text style={acSt.fieldLabel}>Days Inactive Before Reactivation Message</Text>
              <TextInput
                style={acSt.fieldInput}
                value={String(form.reactivation_days_inactive)}
                onChangeText={v => setForm(p => ({ ...p, reactivation_days_inactive: parseInt(v) || 30 }))}
                keyboardType="numeric"
                placeholder="30"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
          )}
          {form.subscription_reminders_enabled && timeField('subscription_reminder_time', 'Subscription Reminder Time')}

        </ScrollView>
      )}
    </View>
  );
}

const kbSt = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  closeBtn: { padding: 4, marginRight: 8 },
  headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text, flex: 1 },
  saveBtn: { backgroundColor: Colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  saveBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#000' },
  section: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.text, marginTop: 20, marginBottom: 8 },
  field: { gap: 5, marginBottom: 12 },
  label: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: Colors.card, borderRadius: 10, height: 44, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  row: { flexDirection: 'row', gap: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  switchLabel: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.text },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: Colors.info + '10', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.info + '30', marginBottom: 10 },
  infoText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, flex: 1, lineHeight: 17 },
  planCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.card, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: Colors.border },
  planName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  planMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  planDesc: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  planIconBtn: { padding: 6 },
  planFormBox: { backgroundColor: Colors.card, borderRadius: 10, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: Colors.border },
  addTagBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 14, marginTop: 10, gap: 4 },
  addTagBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#000' },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  tag: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primaryMuted, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: Colors.primary + '40' },
  tagText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.primary },
  tagInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});

const acSt = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  closeBtn: { padding: 4, marginRight: 8 },
  headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text, flex: 1 },
  saveBtn: { backgroundColor: Colors.primary, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  saveBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#000' },
  section: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.text, marginTop: 20, marginBottom: 8 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: 12 },
  toggleLabel: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.text },
  toggleSub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  field: { gap: 5, marginBottom: 16 },
  fieldLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  fieldInput: { backgroundColor: Colors.card, borderRadius: 10, height: 44, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  fieldHint: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted },
});

// ─────────────────────────────────────────────────────────────────────────
// Clinic Tools — the landing spot for every NON-primary clinic-type
// screen (5 of each type's 6 screens; the 6th, primary one, has its own
// bottom tab — see app/(tabs)/_layout.tsx). One list, one component,
// reused across all 5 clinic types: the list of tools shown is entirely
// data-driven from useClinicType().clinicToolsScreens, and tapping a
// tool renders the matching screen component by key.
//
// Screen components are imported and registered in the switch below as
// each clinic type's screens are built — see screens/<type>/ folders.
// ─────────────────────────────────────────────────────────────────────────
function ClinicToolsSection({ onClose }: { onClose: () => void }) {
  const { clinicToolsScreens, config } = useClinicType();
  const [openTool, setOpenTool] = useState<string | null>(null);

  const renderTool = (key: string) => {
    switch (key) {
      // Skin
      case 'session-tracker': return <SessionTrackerScreen />;
      case 'skin-concern-tags': return <SkinConcernTagsScreen />;
      case 'care-instructions': return <CareInstructionsScreen />;
      case 'retail-sales': return <RetailSalesScreen />;
      // Dental
      case 'recall-board': return <RecallBoardScreen />;
      case 'xray-upload': return <XrayUploadScreen />;
      case 'cost-estimator': return <CostEstimatorScreen />;
      // Wellness
      case 'service-menu': return <ServiceMenuBuilderScreen />;
      case 'expiry-alerts': return <ExpiryAlertsScreen />;
      case 'campaign-scheduler': return <CampaignSchedulerScreen />;
      // Physio
      case 'body-chart': return <BodyChartScreen />;
      case 'exercise-programs': return <ExerciseProgramsScreen />;
      case 'outcome-tracking': return <OutcomeTrackingScreen />;
      // GP
      case 'chronic-care': return <ChronicCareScreen />;
      case 'lab-reports': return <LabReportsScreen />;
      case 'vitals-log': return <VitalsLogScreen />;
      case 'referral-letter': return <ReferralLetterScreen />;
      // Screens are registered here as each clinic type is built —
      // see the matching screens/<type>/*.tsx file for each key.
      default:
        return (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 }}>
            <Ionicons name="construct-outline" size={40} color={Colors.textMuted} />
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted, marginTop: 10, textAlign: 'center' }}>
              This tool is being built.
            </Text>
          </View>
        );
    }
  };

  if (openTool) {
    const screen = clinicToolsScreens.find(s => s.key === openTool);
    return (
      <View style={{ flex: 1, backgroundColor: Colors.background }}>
        <View style={[section.header, { paddingTop: 56 }]}>
          <Pressable onPress={() => setOpenTool(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="chevron-back" size={20} color={Colors.primary} />
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.primary }}>Clinic Tools</Text>
          </Pressable>
          <Pressable onPress={onClose} style={section.closeBtn}>
            <Ionicons name="close" size={22} color={Colors.text} />
          </Pressable>
        </View>
        {renderTool(openTool)}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <SectionHeader title={`${config?.shortLabel ?? 'Clinic'} Tools`} onClose={onClose} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
        {clinicToolsScreens.map(screen => (
          <Pressable
            key={screen.key}
            style={[styles.menuItem]}
            onPress={() => { Haptics.selectionAsync(); setOpenTool(screen.key); }}
          >
            <View style={[styles.menuIcon, { backgroundColor: (config?.accentColor ?? Colors.primary) + '20' }]}>
              <Ionicons name={screen.icon as any} size={20} color={config?.accentColor ?? Colors.primary} />
            </View>
            <Text style={styles.menuLabel}>{screen.label}</Text>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </Pressable>
        ))}
        {clinicToolsScreens.length === 0 && (
          <Text style={section.empty}>No additional tools for your role in this clinic.</Text>
        )}
      </ScrollView>
    </View>
  );
}
