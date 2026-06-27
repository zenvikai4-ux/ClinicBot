import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useLabWorkOrders, useInsertLabWorkOrder, useUpdateLabWorkOrder, usePatients } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Lab Work — Dental clinic type screen (spec 6.2: "lab work tracking —
// sent to lab, expected return, status"). Clinic Admin + Receptionist
// per the type config (front-desk coordination with external labs).
// ─────────────────────────────────────────────────────────────────────────

const STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  sent: { label: 'Sent to Lab', color: Colors.info, icon: 'send-outline' },
  in_progress: { label: 'In Progress', color: Colors.warning, icon: 'time-outline' },
  received: { label: 'Received', color: Colors.primary, icon: 'checkmark-circle-outline' },
  fitted: { label: 'Fitted', color: '#22C55E', icon: 'checkmark-done-circle' },
};

export default function LabWorkScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: orders = [], isLoading } = useLabWorkOrders(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertOrder = useInsertLabWorkOrder();
  const updateOrder = useUpdateLabWorkOrder();

  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState({ patient_id: '', lab_name: '', work_type: '', expected_return: '', cost: '' });
  const [formError, setFormError] = useState('');

  const resetForm = () => {
    setForm({ patient_id: '', lab_name: '', work_type: '', expected_return: '', cost: '' });
    setFormError('');
  };

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.work_type.trim()) { setFormError('Work type is required'); return; }
    insertOrder.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      lab_name: form.lab_name || undefined,
      work_type: form.work_type.trim(),
      expected_return: form.expected_return || undefined,
      cost: parseFloat(form.cost) || 0,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleStatusChange = (status: string) => {
    if (!selected) return;
    updateOrder.mutate({ id: selected.id, status }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setSelected(null); },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Lab Work"
        subtitle={`${orders.length} orders`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="flask-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No lab work orders yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const meta = STATUS_META[item.status] ?? STATUS_META.sent;
            return (
              <Pressable style={styles.card} onPress={() => setSelected(item)}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{item.work_type}</Text>
                    <Text style={styles.cardPatient}>{item.patient?.name} {item.lab_name ? `· ${item.lab_name}` : ''}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: meta.color + '20', borderColor: meta.color + '50' }]}>
                    <Ionicons name={meta.icon as any} size={12} color={meta.color} />
                    <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                  </View>
                </View>
                {!!item.expected_return && <Text style={styles.cardMeta}>Expected: {item.expected_return}</Text>}
              </Pressable>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>New Lab Order</Text>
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
              <Text style={styles.formLabel}>Work Type *</Text>
              <TextInput style={styles.formInput} value={form.work_type} onChangeText={v => setForm(p => ({ ...p, work_type: v }))} placeholder="Crown, Bridge, Denture..." placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Lab Name</Text>
              <TextInput style={styles.formInput} value={form.lab_name} onChangeText={v => setForm(p => ({ ...p, lab_name: v }))} placeholder="City Dental Lab" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Expected Return</Text>
              <DatePicker value={form.expected_return} onChange={v => setForm(p => ({ ...p, expected_return: v }))} label="Select expected return date" />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Cost (₹)</Text>
              <TextInput style={styles.formInput} value={form.cost} onChangeText={v => setForm(p => ({ ...p, cost: v }))} keyboardType="numeric" placeholder="3500" placeholderTextColor={Colors.textMuted} />
            </View>
            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertOrder.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertOrder.isPending}>
              {insertOrder.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Create Order</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.statusOverlay} onPress={() => setSelected(null)}>
          <Pressable style={styles.statusSheet} onPress={e => e.stopPropagation()}>
            <Text style={styles.statusSheetTitle}>{selected?.work_type}</Text>
            <Text style={styles.statusSheetSub}>Update status</Text>
            {Object.entries(STATUS_META).map(([key, meta]) => (
              <Pressable key={key} style={styles.statusOption} onPress={() => handleStatusChange(key)}>
                <Ionicons name={meta.icon as any} size={18} color={meta.color} />
                <Text style={[styles.statusOptionText, { color: meta.color }]}>{meta.label}</Text>
                {selected?.status === key && <Ionicons name="checkmark" size={16} color={meta.color} />}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPatient: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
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
  statusOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  statusSheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, gap: 4 },
  statusSheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: Colors.text },
  statusSheetSub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, marginBottom: 12 },
  statusOption: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  statusOptionText: { fontFamily: 'Inter_500Medium', fontSize: 14, flex: 1 },
});
