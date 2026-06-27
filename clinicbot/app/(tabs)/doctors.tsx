import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable,
  ActivityIndicator, TextInput, Modal, FlatList,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  useDoctors, usePatients, useInsertActivity, useInsertStaff,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { ChatModal } from '@/components/ChatModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';
import { supabase } from '@/lib/supabase';
import { useQueryClient } from '@tanstack/react-query';

// ─────────────────────────────────────────────────────────────────────────
// Doctors — staff management screen, Clinic Admin only (spec core screen
// "Staff management — add/remove staff, assign roles, set branch").
// This screen manages the Doctor role specifically; Receptionist staff
// are managed from the same underlying useInsertStaff hook but via a
// separate UI entry point under More -> Staff (kept distinct because the
// spec lists "Doctor" and "Receptionist" as separate role concepts with
// different key-screen sets in Table 1).
//
// Doctors always get a login (they need app access for their clinical
// work) — there is no "module gate" on doctor login the way GymApp gated
// trainer login behind a module, because doctor access isn't optional in
// a clinic context.
// ─────────────────────────────────────────────────────────────────────────
export default function DoctorsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();

  const clinicId = user?.role === 'super_admin' ? null : user?.clinic_id;

  const { data: doctors = [], isLoading } = useDoctors(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertStaff = useInsertStaff();
  const insertActivity = useInsertActivity();
  const qc = useQueryClient();

  const [showAdd, setShowAdd] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', specialization: '' });
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [chatDoctor, setChatDoctor] = useState<any>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<any>(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', specialization: '' });
  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [changePassError, setChangePassError] = useState('');

  const handleAdd = async () => {
    setFormError('');
    if (!form.name || !form.phone) { setFormError('Name and phone are required'); return; }
    if (!form.email) { setFormError('Email is required for doctor login'); return; }
    if (!form.password || form.password.length < 6) { setFormError('Password must be at least 6 characters'); return; }

    insertStaff.mutate({
      clinic_id: clinicId || '',
      name: form.name,
      email: form.email,
      password: form.password,
      role: 'doctor',
      phone: form.phone || undefined,
      specialization: form.specialization || undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        insertActivity.mutate({
          clinic_id: clinicId || null,
          actor_name: user?.name || 'Admin',
          action: 'Added doctor',
          details: form.name,
        });
        setShowAdd(false);
        setForm({ name: '', email: '', phone: '', password: '', specialization: '' });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleteLoading(true);
    await supabase.from('profiles').delete().eq('id', pendingDelete.id);
    qc.invalidateQueries({ queryKey: ['doctors'] });
    insertActivity.mutate({ clinic_id: clinicId || null, actor_name: user?.name || 'Admin', action: 'Removed doctor', details: pendingDelete.name });
    setDeleteLoading(false);
    setPendingDelete(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleEdit = async () => {
    if (!editingDoctor) return;
    setChangePassError('');
    if (newPassword && newPassword.length < 6) {
      setChangePassError('Password must be at least 6 characters');
      return;
    }
    setSaving(true);
    const updateData: any = { name: editForm.name, phone: editForm.phone || null, specialization: editForm.specialization || null };
    if (editForm.email) updateData.email = editForm.email;
    await supabase.from('profiles').update(updateData).eq('id', editingDoctor.id);
    if (newPassword && editForm.email) {
      await supabase.rpc('set_user_password' as any, { user_email: editForm.email, new_password: newPassword }).maybeSingle();
    }
    qc.invalidateQueries({ queryKey: ['doctors'] });
    setSaving(false);
    setNewPassword('');
    setEditingDoctor(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const patientCountFor = (doctorId: string) => patients.filter((p: any) => p.doctor_id === doctorId).length;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Doctors"
        subtitle={`${doctors.length} doctor${doctors.length !== 1 ? 's' : ''}`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={doctors}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 12 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="medkit-outline" size={48} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No doctors yet</Text>
              <Text style={styles.emptySub}>Tap + to add your first doctor</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{(item.name || 'D')[0].toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  {!!item.email && <Text style={styles.email}>{item.email}</Text>}
                  {!!item.specialization && <Text style={styles.spec}>{item.specialization}</Text>}
                </View>
                <View style={styles.patientBadge}>
                  <Ionicons name="people-outline" size={12} color={Colors.info} />
                  <Text style={styles.patientBadgeText}>{patientCountFor(item.id)}</Text>
                </View>
              </View>
              <View style={styles.cardActions}>
                <Pressable
                  style={styles.actionBtn}
                  onPress={() => { setEditingDoctor(item); setEditForm({ name: item.name, email: item.email || '', phone: item.phone || '', specialization: item.specialization || '' }); }}
                >
                  <Ionicons name="pencil-outline" size={14} color={Colors.text} />
                  <Text style={[styles.actionBtnText, { color: Colors.text }]}>Edit</Text>
                </Pressable>
                {!!item.phone && (
                  <Pressable style={styles.actionBtn} onPress={() => setChatDoctor(item)}>
                    <Ionicons name="logo-whatsapp" size={14} color="#25D366" />
                    <Text style={[styles.actionBtnText, { color: '#25D366' }]}>Message</Text>
                  </Pressable>
                )}
                <Pressable style={styles.actionBtn} onPress={() => setPendingDelete(item)}>
                  <Ionicons name="trash-outline" size={14} color={Colors.danger} />
                  <Text style={[styles.actionBtnText, { color: Colors.danger }]}>Remove</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}

      {/* Add Doctor Modal */}
      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setShowAdd(false)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add Doctor</Text>
            <Pressable onPress={() => setShowAdd(false)}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {[
              { key: 'name', label: 'Full Name *', keyboard: 'default', capitalize: 'words' },
              { key: 'phone', label: 'Phone *', keyboard: 'phone-pad', capitalize: 'none' },
              { key: 'specialization', label: 'Specialization', keyboard: 'default', capitalize: 'words' },
            ].map(f => (
              <View key={f.key} style={styles.formField}>
                <Text style={styles.formLabel}>{f.label}</Text>
                <TextInput
                  style={styles.formInput}
                  value={(form as any)[f.key]}
                  onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                  placeholderTextColor={Colors.textMuted}
                  keyboardType={f.keyboard as any}
                  autoCapitalize={f.capitalize as any}
                />
              </View>
            ))}

            <View style={[styles.loginSection]}>
              <View style={styles.loginHeader}>
                <Ionicons name="key-outline" size={16} color={Colors.primary} />
                <Text style={styles.loginTitle}>Login Credentials</Text>
              </View>
              <Text style={styles.loginSub}>Doctors always get app access for their clinical work</Text>
              <View style={styles.formField}>
                <Text style={styles.formLabel}>Email</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="doctor@clinic.com"
                  placeholderTextColor={Colors.textMuted}
                  value={form.email}
                  onChangeText={v => setForm(p => ({ ...p, email: v }))}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.formField}>
                <Text style={styles.formLabel}>Password</Text>
                <View style={styles.passRow}>
                  <TextInput
                    style={[styles.formInput, { flex: 1, borderWidth: 0 }]}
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
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}

            <Pressable
              style={[styles.submitBtn, insertStaff.isPending && { opacity: 0.6 }]}
              onPress={handleAdd}
              disabled={insertStaff.isPending}
            >
              {insertStaff.isPending
                ? <ActivityIndicator color="#000" />
                : <Text style={styles.submitBtnText}>Add Doctor + Create Login</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      {/* Edit Modal */}
      <Modal visible={!!editingDoctor} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setEditingDoctor(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Edit Doctor</Text>
            <Pressable onPress={() => setEditingDoctor(null)}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
          </View>
          {[
            { key: 'name', label: 'Name', keyboard: 'default', capitalize: 'words' },
            { key: 'phone', label: 'Phone', keyboard: 'phone-pad', capitalize: 'none' },
            { key: 'specialization', label: 'Specialization', keyboard: 'default', capitalize: 'words' },
            { key: 'email', label: 'Email (login)', keyboard: 'email-address', capitalize: 'none' },
          ].map(f => (
            <View key={f.key} style={styles.formField}>
              <Text style={styles.formLabel}>{f.label}</Text>
              <TextInput
                style={styles.formInput}
                value={(editForm as any)[f.key]}
                onChangeText={v => setEditForm(p => ({ ...p, [f.key]: v }))}
                placeholderTextColor={Colors.textMuted}
                keyboardType={f.keyboard as any}
                autoCapitalize={f.capitalize as any}
              />
            </View>
          ))}
          <View style={[styles.loginSection, { marginTop: 4, borderColor: Colors.warning + '40', backgroundColor: Colors.warning + '08' }]}>
            <View style={styles.loginHeader}>
              <Ionicons name="key-outline" size={16} color={Colors.warning} />
              <Text style={[styles.loginTitle, { color: Colors.warning }]}>Change Password</Text>
              <View style={[styles.moduleTag, { backgroundColor: Colors.warning + '20' }]}>
                <Text style={[styles.moduleTagText, { color: Colors.warning }]}>Optional</Text>
              </View>
            </View>
            <Text style={styles.loginSub}>Leave blank to keep current password</Text>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>New Password</Text>
              <View style={styles.passRow}>
                <TextInput
                  style={[styles.formInput, { flex: 1, borderWidth: 0 }]}
                  placeholder="Min 6 characters"
                  placeholderTextColor={Colors.textMuted}
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showNewPass}
                />
                <Pressable onPress={() => setShowNewPass(s => !s)} style={{ padding: 10 }}>
                  <Ionicons name={showNewPass ? 'eye-off-outline' : 'eye-outline'} size={18} color={Colors.textMuted} />
                </Pressable>
              </View>
            </View>
            {!!changePassError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{changePassError}</Text>
              </View>
            )}
          </View>

          <Pressable style={[styles.submitBtn, saving && { opacity: 0.6 }]} onPress={handleEdit} disabled={saving}>
            {saving ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Changes</Text>}
          </Pressable>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Remove Doctor"
        message={`Remove ${pendingDelete?.name}? Their patients will be unassigned.`}
        confirmLabel="Remove"
        destructive
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
      {chatDoctor && (
        <ChatModal
          visible={!!chatDoctor}
          person={chatDoctor}
          clinicId={user?.clinic_id || ''}
          userId={user?.id || ''}
          onClose={() => setChatDoctor(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: Colors.primaryMuted, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.primary },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  email: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  spec: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, marginTop: 2 },
  patientBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.info + '15', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: Colors.info + '30' },
  patientBadgeText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.info },
  cardActions: { flexDirection: 'row', gap: 10, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 10 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'center', paddingVertical: 8, borderRadius: 8, backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border },
  actionBtnText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  formField: { gap: 6, marginBottom: 16 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  loginSection: { backgroundColor: Colors.primary + '10', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.primary + '30', marginBottom: 16 },
  loginHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  loginTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.primary, flex: 1 },
  loginSub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginBottom: 12 },
  moduleTag: { backgroundColor: Colors.primary + '20', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  moduleTagText: { fontFamily: 'Inter_400Regular', fontSize: 10, color: Colors.primary },
  passRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.card, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, height: 46 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
});
