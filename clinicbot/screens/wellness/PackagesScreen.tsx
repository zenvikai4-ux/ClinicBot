import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  useWellnessPackages, useInsertWellnessPackage, useUpdateWellnessPackage, usePatients,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Packages — Wellness clinic type screen (spec 6.3: "packages with
// expiry — unlike Skin's session packages, expiry is the defining
// feature here"). Shows days-until-expiry prominently and flags expiring
// packages so front desk can proactively remind patients to use
// remaining sessions.
// ─────────────────────────────────────────────────────────────────────────
function daysUntil(dateStr: string) {
  return Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86400000);
}

export default function PackagesScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: packages = [], isLoading } = useWellnessPackages(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertPkg = useInsertWellnessPackage();
  const updatePkg = useUpdateWellnessPackage();

  const [showAdd, setShowAdd] = useState(false);
  const defaultExpiry = useMemo(() => {
    const d = new Date(); d.setMonth(d.getMonth() + 3);
    return d.toISOString().split('T')[0];
  }, []);
  const [form, setForm] = useState({
    patient_id: '', package_name: '', total_sessions: '8',
    amount_paid: '', expires_at: defaultExpiry,
  });
  const [formError, setFormError] = useState('');

  const sorted = useMemo(
    () => [...packages].sort((a: any, b: any) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime()),
    [packages]
  );

  const resetForm = () => setForm({ patient_id: '', package_name: '', total_sessions: '8', amount_paid: '', expires_at: defaultExpiry });

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.package_name.trim()) { setFormError('Package name is required'); return; }
    if (!form.expires_at) { setFormError('Expiry date is required'); return; }
    insertPkg.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      package_name: form.package_name.trim(),
      total_sessions: parseInt(form.total_sessions) || 1,
      amount_paid: parseFloat(form.amount_paid) || 0,
      expires_at: form.expires_at,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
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
        title="Packages"
        subtitle={`${packages.length} active`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="gift-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No packages yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const remaining = item.total_sessions - item.sessions_used;
            const days = daysUntil(item.expires_at);
            const expiringSoon = days <= 14 && days >= 0;
            const expired = days < 0;
            return (
              <View style={[styles.card, expired && { borderColor: Colors.danger + '50', backgroundColor: Colors.danger + '08' }]}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{item.package_name}</Text>
                    <Text style={styles.cardPatient}>{item.patient?.name}</Text>
                  </View>
                  <View style={[
                    styles.expiryBadge,
                    expired ? { backgroundColor: Colors.danger + '20', borderColor: Colors.danger + '50' }
                      : expiringSoon ? { backgroundColor: Colors.warning + '20', borderColor: Colors.warning + '50' }
                      : { backgroundColor: Colors.secondary, borderColor: Colors.border },
                  ]}>
                    <Text style={[
                      styles.expiryText,
                      expired ? { color: Colors.danger } : expiringSoon ? { color: Colors.warning } : { color: Colors.textSecondary },
                    ]}>
                      {expired ? 'Expired' : `${days}d left`}
                    </Text>
                  </View>
                </View>
                <View style={styles.cardFooter}>
                  <Text style={styles.cardMeta}>{item.sessions_used}/{item.total_sessions} sessions used</Text>
                  <Text style={styles.cardMeta}>Expires {item.expires_at}</Text>
                </View>
                {!expired && remaining > 0 && (
                  <Pressable style={styles.useBtn} onPress={() => handleUseSession(item)}>
                    <Ionicons name="checkmark-circle-outline" size={14} color={Colors.primary} />
                    <Text style={styles.useBtnText}>Mark Session Used</Text>
                  </Pressable>
                )}
              </View>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Sell Package</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>Patient</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {patients.map((p: any) => (
                  <Pressable key={p.id} style={[styles.chip, form.patient_id === p.id && styles.chipActive]} onPress={() => setForm(prev => ({ ...prev, patient_id: p.id }))}>
                    <Text style={[styles.chipText, form.patient_id === p.id && styles.chipTextActive]}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Package Name *</Text>
              <TextInput style={styles.formInput} value={form.package_name} onChangeText={v => setForm(p => ({ ...p, package_name: v }))} placeholder="8-Session Massage Package" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Total Sessions</Text>
                <TextInput style={styles.formInput} value={form.total_sessions} onChangeText={v => setForm(p => ({ ...p, total_sessions: v }))} keyboardType="numeric" placeholderTextColor={Colors.textMuted} />
              </View>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Amount Paid (₹)</Text>
                <TextInput style={styles.formInput} value={form.amount_paid} onChangeText={v => setForm(p => ({ ...p, amount_paid: v }))} keyboardType="numeric" placeholder="8000" placeholderTextColor={Colors.textMuted} />
              </View>
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Expires On *</Text>
              <DatePicker value={form.expires_at} onChange={v => setForm(p => ({ ...p, expires_at: v }))} label="Select expiry date" />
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPatient: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  expiryBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  expiryText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between' },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  useBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 8, backgroundColor: Colors.primaryMuted, borderWidth: 1, borderColor: Colors.primary + '30' },
  useBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.primary },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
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
});
