import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  useTreatmentPackages, useInsertTreatmentPackage, useUpdateTreatmentPackage,
  useDeleteTreatmentPackage, usePatients, useInsertActivity,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Treatment Packages — Skin clinic type screen (spec section 6.1).
// A package is a bundle of sessions a patient buys upfront (e.g. "6-session
// laser package"). Tracks sessions used vs. total, and amount paid.
// ─────────────────────────────────────────────────────────────────────────
export default function TreatmentPackagesScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: packages = [], isLoading } = useTreatmentPackages(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertPkg = useInsertTreatmentPackage();
  const updatePkg = useUpdateTreatmentPackage();
  const deletePkg = useDeleteTreatmentPackage();
  const insertActivity = useInsertActivity();

  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    patient_id: '', package_name: '', total_sessions: '6',
    amount_paid: '', expires_at: '', notes: '',
  });
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [selected, setSelected] = useState<any>(null);

  const filtered = packages.filter((p: any) =>
    !search || p.package_name?.toLowerCase().includes(search.toLowerCase()) || p.patient?.name?.toLowerCase().includes(search.toLowerCase())
  );

  const resetForm = () => {
    setForm({ patient_id: '', package_name: '', total_sessions: '6', amount_paid: '', expires_at: '', notes: '' });
    setFormError('');
  };

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.package_name.trim()) { setFormError('Package name is required'); return; }
    insertPkg.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      package_name: form.package_name.trim(),
      total_sessions: parseInt(form.total_sessions) || 1,
      amount_paid: parseFloat(form.amount_paid) || 0,
      expires_at: form.expires_at || undefined,
      notes: form.notes || undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
        insertActivity.mutate({
          clinic_id: clinicId, actor_name: user?.name || 'Staff',
          action: 'Sold treatment package', details: form.package_name,
        });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleUseSession = (pkg: any) => {
    if (pkg.sessions_used >= pkg.total_sessions) return;
    updatePkg.mutate({ id: pkg.id, sessions_used: pkg.sessions_used + 1 }, {
      onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Treatment Packages"
        subtitle={`${packages.length} active`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search packages or patients..."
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
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="layers-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No packages yet</Text>
              <Text style={styles.emptySub}>Tap + to sell a treatment package</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const remaining = item.total_sessions - item.sessions_used;
            const progress = item.total_sessions ? item.sessions_used / item.total_sessions : 0;
            return (
              <Pressable style={styles.card} onPress={() => setSelected(item)}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{item.package_name}</Text>
                    <Text style={styles.cardPatient}>{item.patient?.name || 'Unknown patient'}</Text>
                  </View>
                  <View style={[styles.remainingBadge, remaining <= 1 && { backgroundColor: Colors.warning + '20', borderColor: Colors.warning + '50' }]}>
                    <Text style={[styles.remainingText, remaining <= 1 && { color: Colors.warning }]}>{remaining} left</Text>
                  </View>
                </View>
                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${progress * 100}%` }]} />
                </View>
                <View style={styles.cardFooter}>
                  <Text style={styles.cardMeta}>{item.sessions_used}/{item.total_sessions} sessions used</Text>
                  <Text style={styles.cardMeta}>₹{(item.amount_paid || 0).toLocaleString('en-IN')}</Text>
                </View>
                {remaining > 0 && (
                  <Pressable style={styles.useBtn} onPress={() => handleUseSession(item)}>
                    <Ionicons name="checkmark-circle-outline" size={14} color={Colors.primary} />
                    <Text style={styles.useBtnText}>Mark Session Used</Text>
                  </Pressable>
                )}
              </Pressable>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Sell Package</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>Patient</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {patients.map((p: any) => (
                  <Pressable
                    key={p.id}
                    style={[styles.chip, form.patient_id === p.id && styles.chipActive]}
                    onPress={() => setForm(prev => ({ ...prev, patient_id: p.id }))}
                  >
                    <Text style={[styles.chipText, form.patient_id === p.id && styles.chipTextActive]}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Package Name *</Text>
              <TextInput
                style={styles.formInput}
                value={form.package_name}
                onChangeText={v => setForm(p => ({ ...p, package_name: v }))}
                placeholder="6-Session Laser Package"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Total Sessions</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.total_sessions}
                  onChangeText={v => setForm(p => ({ ...p, total_sessions: v }))}
                  keyboardType="numeric"
                  placeholder="6"
                  placeholderTextColor={Colors.textMuted}
                />
              </View>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Amount Paid (₹)</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.amount_paid}
                  onChangeText={v => setForm(p => ({ ...p, amount_paid: v }))}
                  keyboardType="numeric"
                  placeholder="15000"
                  placeholderTextColor={Colors.textMuted}
                />
              </View>
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Expires On (optional)</Text>
              <DatePicker value={form.expires_at} onChange={v => setForm(p => ({ ...p, expires_at: v }))} label="Select expiry date" />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Notes</Text>
              <TextInput
                style={[styles.formInput, { height: 70, textAlignVertical: 'top', paddingTop: 10 }]}
                value={form.notes}
                onChangeText={v => setForm(p => ({ ...p, notes: v }))}
                multiline
                placeholderTextColor={Colors.textMuted}
              />
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertPkg.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertPkg.isPending}>
              {insertPkg.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Sell Package</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{selected?.package_name}</Text>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <Pressable onPress={() => setPendingDelete(selected)}>
                <Ionicons name="trash-outline" size={20} color={Colors.danger} />
              </Pressable>
              <Pressable onPress={() => setSelected(null)}>
                <Ionicons name="close" size={24} color={Colors.text} />
              </Pressable>
            </View>
          </View>
          <View style={styles.detailCard}>
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Patient</Text><Text style={styles.detailValue}>{selected?.patient?.name}</Text></View>
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Sessions</Text><Text style={styles.detailValue}>{selected?.sessions_used}/{selected?.total_sessions}</Text></View>
            <View style={styles.detailRow}><Text style={styles.detailLabel}>Paid</Text><Text style={styles.detailValue}>₹{(selected?.amount_paid || 0).toLocaleString('en-IN')}</Text></View>
            {!!selected?.expires_at && <View style={styles.detailRow}><Text style={styles.detailLabel}>Expires</Text><Text style={styles.detailValue}>{selected.expires_at}</Text></View>}
            {!!selected?.notes && <View style={styles.detailRow}><Text style={styles.detailLabel}>Notes</Text><Text style={styles.detailValue}>{selected.notes}</Text></View>}
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Package"
        message={`Remove "${pendingDelete?.package_name}"? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        loading={deletePkg.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deletePkg.mutate(pendingDelete.id, {
            onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); setSelected(null); },
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 10, marginBottom: 4, backgroundColor: Colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, height: 42 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPatient: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  remainingBadge: { backgroundColor: Colors.primaryMuted, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.primary + '40' },
  remainingText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.primary },
  progressBarBg: { height: 6, backgroundColor: Colors.secondary, borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: Colors.primary, borderRadius: 3 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between' },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  useBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 8, backgroundColor: Colors.primaryMuted, borderWidth: 1, borderColor: Colors.primary + '30' },
  useBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.primary },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text, flex: 1 },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  detailCard: { backgroundColor: Colors.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.border, gap: 12 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  detailLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textMuted, width: 80 },
  detailValue: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, flex: 1 },
});
