import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  useTodayTokenQueue, useInsertTokenQueueEntry, useUpdateTokenQueueEntry,
  usePatients, useDoctors,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Token Queue — GP clinic type screen, all clinic staff roles (spec 6.5:
// "live token queue — walk-in patients get a token number, called in
// order"). Token numbers reset daily (see useInsertTokenQueueEntry).
// Refetches every 5s so the receptionist/doctor see live updates without
// needing realtime subscriptions.
// ─────────────────────────────────────────────────────────────────────────

const STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  waiting: { label: 'Waiting', color: Colors.textMuted, icon: 'time-outline' },
  called: { label: 'Called', color: Colors.warning, icon: 'megaphone-outline' },
  in_consultation: { label: 'In Consultation', color: Colors.info, icon: 'medkit-outline' },
  done: { label: 'Done', color: Colors.primary, icon: 'checkmark-circle' },
  no_show: { label: 'No Show', color: Colors.danger, icon: 'close-circle-outline' },
};

export default function TokenQueueScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: queue = [], isLoading } = useTodayTokenQueue(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const { data: doctors = [] } = useDoctors(clinicId);
  const insertEntry = useInsertTokenQueueEntry();
  const updateEntry = useUpdateTokenQueueEntry();

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ patient_id: '', patient_name: '', patient_phone: '', doctor_id: '' });
  const [selected, setSelected] = useState<any>(null);

  const waitingCount = queue.filter((q: any) => q.status === 'waiting').length;

  const resetForm = () => setForm({ patient_id: '', patient_name: '', patient_phone: '', doctor_id: '' });

  const handleAdd = () => {
    const usingExisting = !!form.patient_id;
    insertEntry.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id || undefined,
      patient_name: usingExisting ? undefined : form.patient_name || 'Walk-in',
      patient_phone: usingExisting ? undefined : form.patient_phone || undefined,
      doctor_id: form.doctor_id || undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
      },
    });
  };

  const handleStatusChange = (status: string) => {
    if (!selected) return;
    updateEntry.mutate({ id: selected.id, status }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setSelected(null); },
    });
  };

  const displayName = (entry: any) => entry.patient?.name || entry.patient_name || 'Patient';

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Token Queue"
        subtitle={`${waitingCount} waiting`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={queue}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="time-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No tokens issued today</Text>
              <Text style={styles.emptySub}>Tap + to add a walk-in patient</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const meta = STATUS_META[item.status] ?? STATUS_META.waiting;
            return (
              <Pressable style={styles.card} onPress={() => setSelected(item)}>
                <View style={styles.tokenCircle}>
                  <Text style={styles.tokenNumber}>{item.token_number}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{displayName(item)}</Text>
                  {!!item.doctor?.name && <Text style={styles.cardMeta}>{item.doctor.name}</Text>}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: meta.color + '20', borderColor: meta.color + '50' }]}>
                  <Ionicons name={meta.icon as any} size={12} color={meta.color} />
                  <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add to Queue</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>Patient</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable style={[styles.chip, !form.patient_id && styles.chipActive]} onPress={() => setForm(p => ({ ...p, patient_id: '' }))}>
                  <Text style={[styles.chipText, !form.patient_id && styles.chipTextActive]}>Walk-in (new)</Text>
                </Pressable>
                {patients.map((p: any) => (
                  <Pressable key={p.id} style={[styles.chip, form.patient_id === p.id && styles.chipActive]} onPress={() => setForm(prev => ({ ...prev, patient_id: p.id }))}>
                    <Text style={[styles.chipText, form.patient_id === p.id && styles.chipTextActive]}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            {!form.patient_id && (
              <>
                <View style={styles.formField}>
                  <Text style={styles.formLabel}>Walk-in Name</Text>
                  <TextInput style={styles.formInput} value={form.patient_name} onChangeText={v => setForm(p => ({ ...p, patient_name: v }))} placeholder="Patient name" placeholderTextColor={Colors.textMuted} />
                </View>
                <View style={styles.formField}>
                  <Text style={styles.formLabel}>Phone</Text>
                  <TextInput style={styles.formInput} value={form.patient_phone} onChangeText={v => setForm(p => ({ ...p, patient_phone: v }))} placeholder="+91 98765 43210" keyboardType="phone-pad" placeholderTextColor={Colors.textMuted} />
                </View>
              </>
            )}

            <Text style={styles.sectionLabel}>Doctor (optional)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable style={[styles.chip, !form.doctor_id && styles.chipActive]} onPress={() => setForm(p => ({ ...p, doctor_id: '' }))}>
                  <Text style={[styles.chipText, !form.doctor_id && styles.chipTextActive]}>Any</Text>
                </Pressable>
                {doctors.map((d: any) => (
                  <Pressable key={d.id} style={[styles.chip, form.doctor_id === d.id && styles.chipActive]} onPress={() => setForm(prev => ({ ...prev, doctor_id: d.id }))}>
                    <Text style={[styles.chipText, form.doctor_id === d.id && styles.chipTextActive]}>{d.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            <Pressable style={[styles.submitBtn, insertEntry.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertEntry.isPending}>
              {insertEntry.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Issue Token</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.statusOverlay} onPress={() => setSelected(null)}>
          <Pressable style={styles.statusSheet} onPress={e => e.stopPropagation()}>
            <Text style={styles.statusSheetTitle}>Token #{selected?.token_number} — {selected ? displayName(selected) : ''}</Text>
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
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border },
  tokenCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.primaryMuted, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.primary + '40' },
  tokenNumber: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.primary },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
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
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  statusOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  statusSheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, gap: 4 },
  statusSheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.text },
  statusSheetSub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, marginBottom: 12 },
  statusOption: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  statusOptionText: { fontFamily: 'Inter_500Medium', fontSize: 14, flex: 1 },
});
