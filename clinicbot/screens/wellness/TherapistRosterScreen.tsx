import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, Modal,
  ActivityIndicator, ScrollView, TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useTherapistRoster, useUpsertRosterShift, useDeleteRosterShift, useDoctors } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Therapist Roster — Wellness clinic type screen (spec 6.3: "therapist
// allocation — who's available when"). "Therapist" maps to the Doctor
// role (the universal clinical-staff role), same convention used
// throughout — this screen's label says Therapist for the wellness
// context, but the underlying staff record is a `profiles` row with
// role='doctor'.
// ─────────────────────────────────────────────────────────────────────────
function today(): string { return new Date().toISOString().split('T')[0]; }

export default function TherapistRosterScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const [dateStr, setDateStr] = useState(today());
  const { data: shifts = [], isLoading } = useTherapistRoster(clinicId, dateStr);
  const { data: therapists = [] } = useDoctors(clinicId);
  const upsertShift = useUpsertRosterShift();
  const deleteShift = useDeleteRosterShift();

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ doctor_id: '', start_time: '09:00', end_time: '17:00', notes: '' });
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const unscheduled = therapists.filter((t: any) => !shifts.some((s: any) => s.doctor_id === t.id));

  const handleAdd = () => {
    setFormError('');
    if (!form.doctor_id) { setFormError('Select a therapist'); return; }
    upsertShift.mutate({
      clinic_id: clinicId!,
      doctor_id: form.doctor_id,
      shift_date: dateStr,
      start_time: form.start_time,
      end_time: form.end_time,
      notes: form.notes || undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        setForm({ doctor_id: '', start_time: '09:00', end_time: '17:00', notes: '' });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Therapist Roster"
        subtitle={`${shifts.length} scheduled`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      <View style={styles.dateRow}>
        <DatePicker value={dateStr} onChange={setDateStr} />
        {dateStr !== today() && (
          <Pressable style={styles.todayBtn} onPress={() => setDateStr(today())}>
            <Text style={styles.todayBtnText}>Today</Text>
          </Pressable>
        )}
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={shifts}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="people-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No shifts scheduled for this day</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{item.doctor?.name}</Text>
                <Text style={styles.cardTime}>{item.start_time} – {item.end_time}</Text>
                {!!item.notes && <Text style={styles.cardNotes}>{item.notes}</Text>}
              </View>
              <Pressable onPress={() => setPendingDelete(item)}>
                <Ionicons name="trash-outline" size={18} color={Colors.danger} />
              </Pressable>
            </View>
          )}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setShowAdd(false)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Schedule Shift</Text>
            <Pressable onPress={() => setShowAdd(false)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.sectionLabel}>Therapist</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {therapists.map((t: any) => (
                  <Pressable key={t.id} style={[styles.chip, form.doctor_id === t.id && styles.chipActive]} onPress={() => setForm(p => ({ ...p, doctor_id: t.id }))}>
                    <Text style={[styles.chipText, form.doctor_id === t.id && styles.chipTextActive]}>{t.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Start Time</Text>
                <TextInput style={styles.formInput} value={form.start_time} onChangeText={v => setForm(p => ({ ...p, start_time: v }))} placeholder="09:00" placeholderTextColor={Colors.textMuted} />
              </View>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>End Time</Text>
                <TextInput style={styles.formInput} value={form.end_time} onChangeText={v => setForm(p => ({ ...p, end_time: v }))} placeholder="17:00" placeholderTextColor={Colors.textMuted} />
              </View>
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Notes</Text>
              <TextInput style={styles.formInput} value={form.notes} onChangeText={v => setForm(p => ({ ...p, notes: v }))} placeholder="Optional" placeholderTextColor={Colors.textMuted} />
            </View>
            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, upsertShift.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={upsertShift.isPending}>
              {upsertShift.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Schedule Shift</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Remove Shift"
        message={`Remove ${pendingDelete?.doctor?.name}'s shift for this day?`}
        confirmLabel="Remove"
        destructive
        loading={deleteShift.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteShift.mutate(pendingDelete.id, {
            onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); },
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  todayBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.primaryMuted, borderWidth: 1, borderColor: Colors.primary + '40' },
  todayBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardTime: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.primary, marginTop: 2 },
  cardNotes: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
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
