import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable,
  ActivityIndicator, TextInput, Modal, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import {
  useClinics, useUpdateClinic, useDeleteClinic, useInsertActivity, useClinicStats,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import { CLINIC_TYPES, CLINIC_TYPE_CONFIG, ClinicType } from '@/constants/clinicTypes';
import * as Haptics from 'expo-haptics';
import { supabase } from '@/lib/supabase';
import { useQueryClient } from '@tanstack/react-query';

// ─────────────────────────────────────────────────────────────────────────
// Clinics — Super Admin tenant management (was GymApp's gyms.tsx). This is
// where the clinic-type config system from constants/clinicTypes.ts is
// actually SET: clinic_type is chosen once here, at onboarding, and is
// not editable afterward without reconfiguration — exactly per spec
// section 6 note: "The clinic type is set once at onboarding and cannot
// be changed without reconfiguration."
//
// Branches: confirmed approach — Super Admin creates/manages branch
// clinics (separate `clinics` rows linked via parent_clinic_id, each
// with its own admin login), same multi-tenant pattern GymApp used for
// gym chains. Clinic Admin can view/switch between branches but cannot
// create new ones — that's handled in More -> Branches (Admin, view-only).
// ─────────────────────────────────────────────────────────────────────────

function ClinicCard({ clinic, onEdit, onDelete, onToggle }: {
  clinic: any;
  onEdit: () => void;
  onDelete: () => void;
  onToggle: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const { data: stats } = useClinicStats(expanded ? clinic.id : null);
  const typeConfig = CLINIC_TYPE_CONFIG[clinic.clinic_type as ClinicType];

  return (
    <View style={styles.card}>
      <Pressable style={styles.cardHeader} onPress={() => setExpanded(e => !e)}>
        <View style={[styles.clinicAvatar, { backgroundColor: (typeConfig?.accentColor || Colors.primary) + '20' }]}>
          <Ionicons name={(typeConfig?.icon as any) || 'business-outline'} size={20} color={typeConfig?.accentColor || Colors.primary} />
        </View>
        <View style={styles.clinicInfo}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.clinicName}>{clinic.name}</Text>
            {clinic.parent_clinic_id && (
              <View style={{ backgroundColor: Colors.info + '20', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 }}>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 9, color: Colors.info }}>BRANCH</Text>
              </View>
            )}
          </View>
          <Text style={styles.clinicMeta}>{typeConfig?.shortLabel || clinic.clinic_type} · {clinic.email || 'No email'}</Text>
        </View>
        <View style={styles.cardRight}>
          <View style={[styles.statusBadge, { backgroundColor: clinic.is_active ? Colors.primary + '22' : Colors.danger + '22' }]}>
            <Text style={[styles.statusText, { color: clinic.is_active ? Colors.primary : Colors.danger }]}>
              {clinic.is_active ? 'Active' : 'Suspended'}
            </Text>
          </View>
          <Pressable onPress={() => setMenuVisible(true)} style={styles.menuBtn} hitSlop={10}>
            <Ionicons name="ellipsis-vertical" size={18} color={Colors.textMuted} />
          </Pressable>
        </View>
      </Pressable>

      {expanded && (
        <View style={styles.expandedBody}>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{stats?.doctorCount ?? '—'}</Text>
              <Text style={styles.statLabel}>Doctors</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{stats?.receptionistCount ?? '—'}</Text>
              <Text style={styles.statLabel}>Reception</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statNum}>{stats?.patientCount ?? '—'}</Text>
              <Text style={styles.statLabel}>Patients</Text>
            </View>
          </View>
          {!!clinic.phone && (
            <View style={styles.detailRow}>
              <Ionicons name="call-outline" size={13} color={Colors.textMuted} />
              <Text style={styles.detailText}>{clinic.phone}</Text>
            </View>
          )}
          {!!clinic.address && (
            <View style={styles.detailRow}>
              <Ionicons name="location-outline" size={13} color={Colors.textMuted} />
              <Text style={styles.detailText}>{clinic.address}</Text>
            </View>
          )}
          <Text style={styles.detailSub}>Created {new Date(clinic.created_at).toLocaleDateString()}</Text>
        </View>
      )}

      <Modal visible={menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
        <Pressable style={styles.menuOverlay} onPress={() => setMenuVisible(false)}>
          <View style={styles.menuSheet}>
            <Text style={styles.menuTitle}>{clinic.name}</Text>
            {[
              { label: 'Edit Clinic', icon: 'pencil-outline', color: Colors.text, action: () => { setMenuVisible(false); onEdit(); } },
              { label: clinic.is_active ? 'Suspend Clinic' : 'Reactivate Clinic', icon: clinic.is_active ? 'pause-circle-outline' : 'play-circle-outline', color: Colors.warning, action: () => { setMenuVisible(false); onToggle(); } },
              { label: 'Delete Clinic', icon: 'trash-outline', color: Colors.danger, action: () => { setMenuVisible(false); onDelete(); } },
            ].map(item => (
              <Pressable key={item.label} style={styles.menuItem} onPress={item.action}>
                <Ionicons name={item.icon as any} size={18} color={item.color} />
                <Text style={[styles.menuItemText, { color: item.color }]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export default function ClinicsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const { data: clinics = [], isLoading } = useClinics();
  const updateClinic = useUpdateClinic();
  const deleteClinic = useDeleteClinic();
  const insertActivity = useInsertActivity();
  const qc = useQueryClient();

  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({
    name: '', clinic_type: '' as ClinicType | '', admin_name: '', email: '', phone: '',
    password: '', address: '', whatsapp_number: '',
  });
  const [formError, setFormError] = useState('');
  const [editClinic, setEditClinic] = useState<any>(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', address: '' });
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [pendingToggle, setPendingToggle] = useState<any>(null);

  const filtered = clinics.filter((c: any) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q);
  });

  const handleAdd = async () => {
    setFormError('');
    if (!form.name || !form.clinic_type || !form.admin_name || !form.email || !form.password) {
      setFormError('Clinic name, clinic type, admin name, email and password are required');
      return;
    }
    if (form.password.length < 6) {
      setFormError('Password must be at least 6 characters');
      return;
    }
    setAdding(true);

    try {
      const { data: { session: adminSession } } = await supabase.auth.getSession();
      const adminAccessToken = adminSession?.access_token;
      const adminRefreshToken = adminSession?.refresh_token;

      const { data: clinicData, error: clinicError } = await supabase
        .from('clinics')
        .insert({
          name: form.name,
          clinic_type: form.clinic_type,
          email: form.email,
          phone: form.phone || null,
          address: form.address || null,
          whatsapp_number: form.whatsapp_number || null,
        })
        .select()
        .single();

      if (clinicError) {
        setFormError(clinicError.message);
        setAdding(false);
        return;
      }

      const supabaseUrl: string = (supabase as any).supabaseUrl ?? '';
      const supabaseAnonKey: string = (supabase as any).supabaseKey ?? '';

      let newUserId: string | undefined;
      try {
        const signUpRes = await fetch(`${supabaseUrl}/auth/v1/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}` },
          body: JSON.stringify({ email: form.email, password: form.password, data: { name: form.admin_name } }),
        });
        const signUpJson = await signUpRes.json();
        if (signUpJson.error && !signUpJson.error.message?.toLowerCase().includes('already')) {
          await supabase.from('clinics').delete().eq('id', clinicData.id);
          setFormError(signUpJson.error.message || 'Signup failed');
          setAdding(false);
          return;
        }
        newUserId = signUpJson?.id || signUpJson?.user?.id;
      } catch (signUpFetchError: any) {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: form.email, password: form.password, options: { data: { name: form.admin_name } },
        });
        if (signUpError && !signUpError.message.toLowerCase().includes('already')) {
          await supabase.from('clinics').delete().eq('id', clinicData.id);
          setFormError(signUpError.message);
          setAdding(false);
          return;
        }
        newUserId = signUpData?.user?.id;
        if (adminAccessToken && adminRefreshToken) {
          await supabase.auth.setSession({ access_token: adminAccessToken, refresh_token: adminRefreshToken });
        }
      }

      const { data: { session: currentSession } } = await supabase.auth.getSession();
      if (adminAccessToken && adminRefreshToken && currentSession?.access_token !== adminAccessToken) {
        await supabase.auth.setSession({ access_token: adminAccessToken, refresh_token: adminRefreshToken });
      }

      await supabase.rpc('confirm_user_email' as any, { user_email: form.email });

      if (newUserId) {
        await supabase.from('profiles').upsert({
          id: newUserId, name: form.admin_name, email: form.email,
          role: 'clinic_admin', clinic_id: clinicData.id,
        });
      } else {
        const { data: existing } = await supabase.from('profiles').select('id').eq('email', form.email).maybeSingle();
        if (existing) {
          await supabase.from('profiles').update({ clinic_id: clinicData.id, role: 'clinic_admin' }).eq('id', existing.id);
        }
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      qc.invalidateQueries({ queryKey: ['clinics'] });
      insertActivity.mutate({
        clinic_id: clinicData.id,
        actor_name: user?.name || 'Super Admin',
        action: 'Created clinic account',
        details: `${form.name} (${form.clinic_type}, admin: ${form.admin_name})`,
      });

      setShowAdd(false);
      setForm({ name: '', clinic_type: '', admin_name: '', email: '', phone: '', password: '', address: '', whatsapp_number: '' });
    } catch (e: any) {
      setFormError(e.message || 'Failed to create clinic');
    }
    setAdding(false);
  };

  const handleEdit = () => {
    if (!editClinic) return;
    updateClinic.mutate(
      { id: editClinic.id, name: editForm.name, email: editForm.email, phone: editForm.phone, address: editForm.address },
      { onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setEditClinic(null); } }
    );
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    deleteClinic.mutate(pendingDelete.id, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        insertActivity.mutate({ clinic_id: null, actor_name: user?.name || 'Super Admin', action: 'Deleted clinic', details: pendingDelete.name });
        setPendingDelete(null);
      },
      onError: (e: any) => { Alert.alert('Error', e.message); setPendingDelete(null); },
    });
  };

  const confirmToggle = () => {
    if (!pendingToggle) return;
    updateClinic.mutate(
      { id: pendingToggle.id, is_active: !pendingToggle.is_active },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          insertActivity.mutate({
            clinic_id: pendingToggle.id,
            actor_name: user?.name || 'Super Admin',
            action: pendingToggle.is_active ? 'Suspended clinic' : 'Reactivated clinic',
            details: pendingToggle.name,
          });
          setPendingToggle(null);
        },
      }
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Clinics" subtitle={`${clinics.length} clinic${clinics.length !== 1 ? 's' : ''}`} />

      <Pressable style={styles.addBar} onPress={() => setShowAdd(true)}>
        <Ionicons name="add-circle" size={18} color={Colors.primary} />
        <Text style={styles.addBarText}>Add New Clinic</Text>
      </Pressable>

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search clinics..."
          placeholderTextColor={Colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: tabBarHeight + 20 }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="business-outline" size={48} color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>No clinics yet</Text>
              <Text style={styles.emptySub}>Tap "Add New Clinic" to get started</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <ClinicCard
              clinic={item}
              onEdit={() => { setEditClinic(item); setEditForm({ name: item.name, email: item.email || '', phone: item.phone || '', address: item.address || '' }); }}
              onDelete={() => setPendingDelete(item)}
              onToggle={() => setPendingToggle(item)}
            />
          )}
        />
      )}

      {/* Add Clinic Modal */}
      <Modal visible={showAdd} animationType="slide" transparent onRequestClose={() => setShowAdd(false)}>
        <View style={styles.sheetOverlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Add New Clinic</Text>
              <Pressable onPress={() => setShowAdd(false)}>
                <Ionicons name="close" size={22} color={Colors.text} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>Clinic Type * (cannot be changed later)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {CLINIC_TYPES.map(t => {
                    const cfg = CLINIC_TYPE_CONFIG[t];
                    const active = form.clinic_type === t;
                    return (
                      <Pressable
                        key={t}
                        style={[styles.typeChip, active && { borderColor: cfg.accentColor, backgroundColor: cfg.accentColor + '20' }]}
                        onPress={() => setForm(p => ({ ...p, clinic_type: t }))}
                      >
                        <Ionicons name={cfg.icon as any} size={16} color={active ? cfg.accentColor : Colors.textMuted} />
                        <Text style={[styles.typeChipText, active && { color: cfg.accentColor }]}>{cfg.shortLabel}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>

              {[
                { label: 'Clinic Name *', key: 'name', placeholder: 'Glow Skin Clinic' },
                { label: 'Admin Name *', key: 'admin_name', placeholder: 'Dr. Anjali Mehta' },
                { label: 'Admin Email *', key: 'email', placeholder: 'admin@clinic.com' },
                { label: 'Phone', key: 'phone', placeholder: '+91 98765 43210' },
                { label: 'Address', key: 'address', placeholder: 'Hyderabad, TS' },
                { label: 'WhatsApp Business No.', key: 'whatsapp_number', placeholder: '+91 98765 43210' },
              ].map(f => (
                <View key={f.key} style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>{f.label}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={f.placeholder}
                    placeholderTextColor={Colors.textMuted}
                    value={(form as any)[f.key]}
                    onChangeText={v => setForm(prev => ({ ...prev, [f.key]: v }))}
                    autoCapitalize={f.key === 'email' ? 'none' : 'words'}
                    keyboardType={f.key === 'email' ? 'email-address' : f.key === 'phone' ? 'phone-pad' : 'default'}
                  />
                </View>
              ))}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Password *</Text>
                <View style={styles.passWrap}>
                  <TextInput
                    style={[styles.input, { flex: 1, borderWidth: 0 }]}
                    placeholder="Min 6 characters"
                    placeholderTextColor={Colors.textMuted}
                    value={form.password}
                    onChangeText={v => setForm(p => ({ ...p, password: v }))}
                    secureTextEntry={!showPass}
                  />
                  <Pressable onPress={() => setShowPass(s => !s)} style={{ padding: 10 }}>
                    <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={18} color={Colors.textMuted} />
                  </Pressable>
                </View>
              </View>
              {!!formError && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle-outline" size={13} color={Colors.danger} />
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              )}
              <Text style={styles.infoText}>
                The email and password will be the login credentials for the Clinic Admin. WhatsApp automation modules can be assigned afterward from Gym Modules.
              </Text>

              <Pressable style={[styles.submitBtn, adding && { opacity: 0.6 }]} onPress={handleAdd} disabled={adding}>
                {adding ? <ActivityIndicator color="#000" /> : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={18} color="#000" />
                    <Text style={styles.submitBtnText}>Create Clinic</Text>
                  </>
                )}
              </Pressable>
              <View style={{ height: 30 }} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Edit Clinic Modal */}
      <Modal visible={!!editClinic} animationType="slide" transparent onRequestClose={() => setEditClinic(null)}>
        <View style={styles.sheetOverlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Edit Clinic</Text>
              <Pressable onPress={() => setEditClinic(null)}>
                <Ionicons name="close" size={22} color={Colors.text} />
              </Pressable>
            </View>
            {[
              { label: 'Clinic Name', key: 'name' },
              { label: 'Email', key: 'email' },
              { label: 'Phone', key: 'phone' },
              { label: 'Address', key: 'address' },
            ].map(f => (
              <View key={f.key} style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{f.label}</Text>
                <TextInput
                  style={styles.input}
                  value={(editForm as any)[f.key]}
                  onChangeText={v => setEditForm(prev => ({ ...prev, [f.key]: v }))}
                  placeholderTextColor={Colors.textMuted}
                />
              </View>
            ))}
            <Pressable style={[styles.submitBtn, updateClinic.isPending && { opacity: 0.6 }]} onPress={handleEdit} disabled={updateClinic.isPending}>
              {updateClinic.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Changes</Text>}
            </Pressable>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Clinic"
        message={`This will permanently delete ${pendingDelete?.name} and all its data. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        loading={deleteClinic.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
      <ConfirmModal
        visible={!!pendingToggle}
        title={pendingToggle?.is_active ? 'Suspend Clinic' : 'Reactivate Clinic'}
        message={pendingToggle?.is_active ? `${pendingToggle?.name} will lose access immediately.` : `${pendingToggle?.name} will regain access immediately.`}
        confirmLabel={pendingToggle?.is_active ? 'Suspend' : 'Reactivate'}
        destructive={pendingToggle?.is_active}
        loading={updateClinic.isPending}
        onConfirm={confirmToggle}
        onCancel={() => setPendingToggle(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  addBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, backgroundColor: Colors.primaryMuted, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: Colors.primary + '40' },
  addBarText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.primary },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 10, marginBottom: 4, backgroundColor: Colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, height: 42 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text },
  list: { padding: 16, gap: 12 },
  card: { backgroundColor: Colors.card, borderRadius: 14, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  clinicAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  clinicInfo: { flex: 1 },
  clinicName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  clinicMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardRight: { alignItems: 'flex-end', gap: 6 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  menuBtn: { padding: 2 },
  expandedBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 8, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 12 },
  statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: Colors.background, borderRadius: 10, padding: 10 },
  statBox: { alignItems: 'center' },
  statNum: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.text },
  statLabel: { fontFamily: 'Inter_400Regular', fontSize: 10, color: Colors.textMuted, marginTop: 2 },
  statDivider: { width: 1, height: 24, backgroundColor: Colors.border },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  detailSub: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted },
  menuOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  menuSheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 36, gap: 4 },
  menuTitle: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.text, marginBottom: 8, paddingHorizontal: 8 },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8 },
  menuItemText: { fontFamily: 'Inter_500Medium', fontSize: 15 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '88%' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  typeChipText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary },
  fieldGroup: { gap: 6, marginBottom: 14 },
  fieldLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  passWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.card, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, height: 46 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  infoText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginBottom: 16, lineHeight: 17 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
});
