import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  usePhysioTreatmentPlans, useInsertPhysioTreatmentPlan, useUpdatePhysioTreatmentPlan,
  useDeletePhysioTreatmentPlan, usePhysioSessionNotes, useInsertPhysioSessionNote,
  usePatients, TreatmentPlanStage,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Treatment Plans (Physio) — dedicated screen, fully separate from
// Dental's Treatment Plans per confirmed decision (Physio needs a
// `goals` field and structured per-session progress notes that Dental's
// version doesn't have). Same staged-plan shape as Dental for
// consistency, plus a Goals field and a chronological session-notes log.
// ─────────────────────────────────────────────────────────────────────────

const STAGE_STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  pending: { label: 'Pending', color: Colors.textMuted, icon: 'ellipse-outline' },
  in_progress: { label: 'In Progress', color: Colors.warning, icon: 'time-outline' },
  completed: { label: 'Completed', color: Colors.primary, icon: 'checkmark-circle' },
};

export default function PhysioTreatmentPlansScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: plans = [], isLoading } = usePhysioTreatmentPlans(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertPlan = useInsertPhysioTreatmentPlan();
  const updatePlan = useUpdatePhysioTreatmentPlan();
  const deletePlan = useDeletePhysioTreatmentPlan();

  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [form, setForm] = useState({ patient_id: '', plan_name: '', goals: '' });
  const [stages, setStages] = useState<TreatmentPlanStage[]>([]);
  const [stageInput, setStageInput] = useState({ name: '', cost: '' });
  const [formError, setFormError] = useState('');

  const { data: sessionNotes = [] } = usePhysioSessionNotes(selected?.id);
  const insertSessionNote = useInsertPhysioSessionNote();
  const [noteText, setNoteText] = useState('');
  const [notePainLevel, setNotePainLevel] = useState(5);

  const resetForm = () => {
    setForm({ patient_id: '', plan_name: '', goals: '' });
    setStages([]);
    setStageInput({ name: '', cost: '' });
    setFormError('');
  };

  const addStage = () => {
    if (!stageInput.name.trim()) return;
    setStages(p => [...p, { name: stageInput.name.trim(), status: 'pending', cost: parseFloat(stageInput.cost) || 0 }]);
    setStageInput({ name: '', cost: '' });
  };
  const removeStage = (i: number) => setStages(p => p.filter((_, idx) => idx !== i));

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.plan_name.trim()) { setFormError('Plan name is required'); return; }
    if (stages.length === 0) { setFormError('Add at least one stage'); return; }

    const totalCost = stages.reduce((s, st) => s + (st.cost || 0), 0);
    insertPlan.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      doctor_id: user?.role === 'doctor' ? user.id : undefined,
      plan_name: form.plan_name.trim(),
      goals: form.goals.trim() || undefined,
      stages,
      total_cost: totalCost,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleStageStatusChange = (plan: any, stageIdx: number, status: string) => {
    const newStages = plan.stages.map((s: TreatmentPlanStage, i: number) =>
      i === stageIdx ? { ...s, status, completed_at: status === 'completed' ? new Date().toISOString() : s.completed_at } : s
    );
    const allCompleted = newStages.every((s: TreatmentPlanStage) => s.status === 'completed');
    updatePlan.mutate({ id: plan.id, stages: newStages, status: allCompleted ? 'completed' : 'active' }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setSelected((prev: any) => prev ? { ...prev, stages: newStages, status: allCompleted ? 'completed' : 'active' } : prev);
      },
    });
  };

  const handleAddSessionNote = () => {
    if (!noteText.trim() || !selected || !clinicId) return;
    insertSessionNote.mutate({
      plan_id: selected.id, clinic_id: clinicId, patient_id: selected.patient_id,
      doctor_id: user?.role === 'doctor' ? user.id : undefined,
      notes: noteText.trim(), pain_level: notePainLevel,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setNoteText(''); setNotePainLevel(5); },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Treatment Plans"
        subtitle={`${plans.length} plans`}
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
              <Ionicons name="list-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No treatment plans yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const completedCount = item.stages.filter((s: TreatmentPlanStage) => s.status === 'completed').length;
            return (
              <Pressable style={styles.card} onPress={() => setSelected(item)}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{item.plan_name}</Text>
                    <Text style={styles.cardPatient}>{item.patient?.name}</Text>
                    {!!item.goals && <Text style={styles.cardGoals} numberOfLines={1}>🎯 {item.goals}</Text>}
                  </View>
                  <View style={[styles.statusBadge, item.status === 'completed' && { backgroundColor: Colors.primary + '20', borderColor: Colors.primary + '50' }]}>
                    <Text style={[styles.statusText, item.status === 'completed' && { color: Colors.primary }]}>{completedCount}/{item.stages.length} stages</Text>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>New Treatment Plan</Text>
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
              <Text style={styles.formLabel}>Plan Name *</Text>
              <TextInput style={styles.formInput} value={form.plan_name} onChangeText={v => setForm(p => ({ ...p, plan_name: v }))} placeholder="Lower Back Rehabilitation" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Treatment Goals</Text>
              <TextInput
                style={[styles.formInput, { height: 70, textAlignVertical: 'top', paddingTop: 10 }]}
                value={form.goals}
                onChangeText={v => setForm(p => ({ ...p, goals: v }))}
                placeholder="e.g. Reduce pain to 2/10, restore full range of motion"
                placeholderTextColor={Colors.textMuted}
                multiline
              />
            </View>

            <Text style={styles.sectionLabel}>Stages</Text>
            {stages.map((s, i) => (
              <View key={i} style={styles.stageRow}>
                <Text style={styles.stageRowText}>{i + 1}. {s.name}</Text>
                <Text style={styles.stageRowCost}>₹{s.cost}</Text>
                <Pressable onPress={() => removeStage(i)}><Ionicons name="close-circle" size={18} color={Colors.danger} /></Pressable>
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              <TextInput style={[styles.formInput, { flex: 2 }]} value={stageInput.name} onChangeText={v => setStageInput(p => ({ ...p, name: v }))} placeholder="Stage name e.g. Initial Assessment" placeholderTextColor={Colors.textMuted} />
              <TextInput style={[styles.formInput, { flex: 1 }]} value={stageInput.cost} onChangeText={v => setStageInput(p => ({ ...p, cost: v }))} placeholder="Cost" keyboardType="numeric" placeholderTextColor={Colors.textMuted} />
              <Pressable style={styles.addStageBtn} onPress={addStage}><Ionicons name="add" size={20} color="#000" /></Pressable>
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

      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{selected?.plan_name}</Text>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <Pressable onPress={() => setPendingDelete(selected)}><Ionicons name="trash-outline" size={20} color={Colors.danger} /></Pressable>
              <Pressable onPress={() => setSelected(null)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
            </View>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.cardPatient}>{selected?.patient?.name}</Text>
            {!!selected?.goals && (
              <View style={styles.goalsBox}>
                <Text style={styles.goalsBoxTitle}>🎯 Treatment Goals</Text>
                <Text style={styles.goalsBoxText}>{selected.goals}</Text>
              </View>
            )}

            <Text style={[styles.sectionLabel, { marginTop: 16 }]}>Stages</Text>
            {selected?.stages.map((s: TreatmentPlanStage, i: number) => {
              const meta = STAGE_STATUS_META[s.status];
              return (
                <View key={i} style={styles.stageCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Ionicons name={meta.icon as any} size={18} color={meta.color} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.stageName}>{s.name}</Text>
                      <Text style={styles.stageCost}>₹{s.cost}</Text>
                    </View>
                  </View>
                  <View style={styles.stageStatusRow}>
                    {Object.keys(STAGE_STATUS_META).map(st => (
                      <Pressable key={st} style={[styles.stageStatusBtn, s.status === st && { backgroundColor: STAGE_STATUS_META[st].color + '20', borderColor: STAGE_STATUS_META[st].color }]} onPress={() => handleStageStatusChange(selected, i, st)}>
                        <Text style={[styles.stageStatusBtnText, s.status === st && { color: STAGE_STATUS_META[st].color }]}>{STAGE_STATUS_META[st].label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              );
            })}

            <Text style={[styles.sectionLabel, { marginTop: 20 }]}>Add Session Note</Text>
            <View style={styles.painScale}>
              <Text style={styles.painScaleLabel}>Pain Level: {notePainLevel}/10</Text>
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {Array.from({ length: 10 }, (_, idx) => idx + 1).map(n => (
                  <Pressable key={n} style={[styles.painDot, { backgroundColor: n <= notePainLevel ? (notePainLevel >= 7 ? Colors.danger : notePainLevel >= 4 ? Colors.warning : Colors.info) : Colors.secondary }]} onPress={() => setNotePainLevel(n)} />
                ))}
              </View>
            </View>
            <TextInput
              style={[styles.formInput, { height: 80, textAlignVertical: 'top', paddingTop: 10, marginBottom: 10 }]}
              value={noteText}
              onChangeText={setNoteText}
              placeholder="Session progress, observations..."
              placeholderTextColor={Colors.textMuted}
              multiline
            />
            <Pressable style={[styles.submitBtn, (insertSessionNote.isPending || !noteText.trim()) && { opacity: 0.6 }]} onPress={handleAddSessionNote} disabled={insertSessionNote.isPending || !noteText.trim()}>
              {insertSessionNote.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Session Note</Text>}
            </Pressable>

            <Text style={[styles.sectionLabel, { marginTop: 20 }]}>Session History</Text>
            {sessionNotes.length === 0 ? (
              <Text style={styles.emptySub}>No session notes yet</Text>
            ) : (
              sessionNotes.map((note: any) => (
                <View key={note.id} style={styles.noteCard}>
                  <View style={styles.noteCardTop}>
                    <Text style={styles.noteDate}>{new Date(note.session_date).toLocaleDateString('en-IN')}</Text>
                    {note.pain_level != null && (
                      <View style={[styles.painBadge, { backgroundColor: (note.pain_level >= 7 ? Colors.danger : note.pain_level >= 4 ? Colors.warning : Colors.info) + '20' }]}>
                        <Text style={[styles.painBadgeText, { color: note.pain_level >= 7 ? Colors.danger : note.pain_level >= 4 ? Colors.warning : Colors.info }]}>Pain {note.pain_level}/10</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.noteText}>{note.notes}</Text>
                </View>
              ))
            )}
            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Treatment Plan"
        message={`Remove "${pendingDelete?.plan_name}"? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        loading={deletePlan.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deletePlan.mutate(pendingDelete.id, {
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
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPatient: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardGoals: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.warning, marginTop: 4 },
  statusBadge: { backgroundColor: Colors.secondary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.border },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textSecondary },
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
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  stageRowText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text },
  stageRowCost: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.primary },
  addStageBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  goalsBox: { backgroundColor: Colors.warning + '10', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.warning + '30', marginTop: 8, marginBottom: 8 },
  goalsBoxTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.warning, marginBottom: 4 },
  goalsBoxText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, lineHeight: 19 },
  stageCard: { backgroundColor: Colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 10, gap: 10 },
  stageName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  stageCost: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  stageStatusRow: { flexDirection: 'row', gap: 6 },
  stageStatusBtn: { flex: 1, paddingVertical: 6, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.background },
  stageStatusBtnText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textSecondary },
  painScale: { marginBottom: 10, gap: 8 },
  painScaleLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text },
  painDot: { width: 22, height: 22, borderRadius: 11 },
  noteCard: { backgroundColor: Colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 8, gap: 6 },
  noteCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  noteDate: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.text },
  painBadge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  painBadgeText: { fontFamily: 'Inter_500Medium', fontSize: 10 },
  noteText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
});
