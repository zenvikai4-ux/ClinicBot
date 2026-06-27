import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  useChronicCarePlans, useInsertChronicCarePlan, useMarkFollowUpDone, usePatients,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Chronic Care — GP clinic type screen (spec 6.5: "chronic care
// follow-up — 30/60/90 day reminder per assigned condition"). Each plan
// tracks which follow-up milestones have been completed; the actual
// WhatsApp reminder send (the "chronic_care_followup" trigger) is
// handled by your backend server, which should poll for plans where
// diagnosed_date + any follow_up_day has passed and that day isn't yet
// in completed_follow_ups.
// ─────────────────────────────────────────────────────────────────────────
function daysSince(dateStr: string) {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
}

export default function ChronicCareScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: plans = [], isLoading } = useChronicCarePlans(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertPlan = useInsertChronicCarePlan();
  const markDone = useMarkFollowUpDone();

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ patient_id: '', condition_name: '', notes: '' });
  const [formError, setFormError] = useState('');

  const resetForm = () => setForm({ patient_id: '', condition_name: '', notes: '' });

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.condition_name.trim()) { setFormError('Condition name is required'); return; }

    insertPlan.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      doctor_id: user?.id,
      condition_name: form.condition_name.trim(),
      notes: form.notes || undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Chronic Care"
        subtitle={`${plans.length} active plans`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={plans}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="heart-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No chronic care plans yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const elapsed = daysSince(item.diagnosed_date);
            const followUps: number[] = item.follow_up_days || [];
            const completed: number[] = item.completed_follow_ups || [];
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{item.patient?.name}</Text>
                    <Text style={styles.cardCondition}>{item.condition_name}</Text>
                  </View>
                  <Text style={styles.cardElapsed}>Day {elapsed}</Text>
                </View>
                <View style={styles.milestoneRow}>
                  {followUps.map((day: number) => {
                    const isDone = completed.includes(day);
                    const isDue = !isDone && elapsed >= day;
                    return (
                      <Pressable
                        key={day}
                        style={[
                          styles.milestone,
                          isDone && { backgroundColor: Colors.primary + '20', borderColor: Colors.primary },
                          isDue && { backgroundColor: Colors.warning + '20', borderColor: Colors.warning },
                        ]}
                        onPress={() => {
                          if (isDone) return;
                          markDone.mutate({ id: item.id, day, completed }, {
                            onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
                          });
                        }}
                      >
                        <Ionicons
                          name={isDone ? 'checkmark-circle' : 'ellipse-outline'}
                          size={14}
                          color={isDone ? Colors.primary : isDue ? Colors.warning : Colors.textMuted}
                        />
                        <Text style={[
                          styles.milestoneText,
                          isDone && { color: Colors.primary },
                          isDue && { color: Colors.warning },
                        ]}>Day {day}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>New Chronic Care Plan</Text>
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
              <Text style={styles.formLabel}>Condition *</Text>
              <TextInput style={styles.formInput} value={form.condition_name} onChangeText={v => setForm(p => ({ ...p, condition_name: v }))} placeholder="Type 2 Diabetes" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Notes</Text>
              <TextInput style={[styles.formInput, { height: 70, textAlignVertical: 'top', paddingTop: 10 }]} value={form.notes} onChangeText={v => setForm(p => ({ ...p, notes: v }))} multiline placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.infoBox}>
              <Ionicons name="information-circle-outline" size={14} color={Colors.info} />
              <Text style={styles.infoText}>Follow-up reminders default to 30, 60, and 90 days after today.</Text>
            </View>
            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertPlan.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertPlan.isPending}>
              {insertPlan.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Create Plan</Text>}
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
  cardCondition: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardElapsed: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary },
  milestoneRow: { flexDirection: 'row', gap: 8 },
  milestone: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, justifyContent: 'center', paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.background },
  milestoneText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textMuted },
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
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 12, backgroundColor: Colors.info + '10', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.info + '30' },
  infoText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, flex: 1, lineHeight: 17 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
});
