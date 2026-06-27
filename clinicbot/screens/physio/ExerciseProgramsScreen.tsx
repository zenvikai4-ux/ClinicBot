import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  useExercisePrograms, useInsertExerciseProgram, useSendExerciseProgram,
  useDeleteExerciseProgram, usePatients, ExerciseItem,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Exercise Programs — Physio clinic type screen, Doctor only (spec 6.4:
// "home exercise programs — assign exercises, send via WhatsApp").
// ─────────────────────────────────────────────────────────────────────────
export default function ExerciseProgramsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: programs = [], isLoading } = useExercisePrograms(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertProgram = useInsertExerciseProgram();
  const sendProgram = useSendExerciseProgram();
  const deleteProgram = useDeleteExerciseProgram();

  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [form, setForm] = useState({ patient_id: '', program_name: '', notes: '' });
  const [exercises, setExercises] = useState<ExerciseItem[]>([]);
  const [exInput, setExInput] = useState({ name: '', sets: '3', reps: '10' });
  const [formError, setFormError] = useState('');

  const resetForm = () => {
    setForm({ patient_id: '', program_name: '', notes: '' });
    setExercises([]);
    setExInput({ name: '', sets: '3', reps: '10' });
    setFormError('');
  };

  const addExercise = () => {
    if (!exInput.name.trim()) return;
    setExercises(p => [...p, { name: exInput.name.trim(), sets: parseInt(exInput.sets) || undefined, reps: parseInt(exInput.reps) || undefined }]);
    setExInput({ name: '', sets: '3', reps: '10' });
  };
  const removeExercise = (i: number) => setExercises(p => p.filter((_, idx) => idx !== i));

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.program_name.trim()) { setFormError('Program name is required'); return; }
    if (exercises.length === 0) { setFormError('Add at least one exercise'); return; }

    insertProgram.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      doctor_id: user?.id,
      program_name: form.program_name.trim(),
      exercises,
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

  const handleSend = (program: any) => {
    if (!program.patient?.phone) { Alert.alert('No phone number on file for this patient'); return; }
    sendProgram.mutate({
      id: program.id, phone: program.patient.phone,
      program_name: program.program_name, exercises: program.exercises, clinic_id: clinicId!,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); Alert.alert('Sent', 'Exercise program sent via WhatsApp'); },
      onError: (e: any) => Alert.alert('Failed', e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Exercise Programs"
        subtitle={`${programs.length} programs`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={programs}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="fitness-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No exercise programs yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <Pressable style={styles.card} onPress={() => setSelected(item)}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.program_name}</Text>
                  <Text style={styles.cardPatient}>{item.patient?.name} · {item.exercises.length} exercises</Text>
                </View>
                {item.sent_via_whatsapp && <Ionicons name="checkmark-done-circle" size={18} color="#25D366" />}
              </View>
              <Pressable style={styles.sendBtn} onPress={() => handleSend(item)} disabled={sendProgram.isPending}>
                <Ionicons name="logo-whatsapp" size={14} color="#25D366" />
                <Text style={styles.sendBtnText}>{item.sent_via_whatsapp ? 'Resend' : 'Send'} via WhatsApp</Text>
              </Pressable>
            </Pressable>
          )}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>New Exercise Program</Text>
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
              <Text style={styles.formLabel}>Program Name *</Text>
              <TextInput style={styles.formInput} value={form.program_name} onChangeText={v => setForm(p => ({ ...p, program_name: v }))} placeholder="Lower Back Strengthening" placeholderTextColor={Colors.textMuted} />
            </View>

            <Text style={styles.sectionLabel}>Exercises</Text>
            {exercises.map((ex, i) => (
              <View key={i} style={styles.exRow}>
                <Text style={styles.exRowText}>{i + 1}. {ex.name} {ex.sets ? `— ${ex.sets}x${ex.reps}` : ''}</Text>
                <Pressable onPress={() => removeExercise(i)}><Ionicons name="close-circle" size={18} color={Colors.danger} /></Pressable>
              </View>
            ))}
            <View style={{ gap: 8, marginBottom: 16 }}>
              <TextInput style={styles.formInput} value={exInput.name} onChangeText={v => setExInput(p => ({ ...p, name: v }))} placeholder="Exercise name e.g. Bridges" placeholderTextColor={Colors.textMuted} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[styles.formInput, { flex: 1 }]} value={exInput.sets} onChangeText={v => setExInput(p => ({ ...p, sets: v }))} placeholder="Sets" keyboardType="numeric" placeholderTextColor={Colors.textMuted} />
                <TextInput style={[styles.formInput, { flex: 1 }]} value={exInput.reps} onChangeText={v => setExInput(p => ({ ...p, reps: v }))} placeholder="Reps" keyboardType="numeric" placeholderTextColor={Colors.textMuted} />
                <Pressable style={styles.addExBtn} onPress={addExercise}><Ionicons name="add" size={20} color="#000" /></Pressable>
              </View>
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertProgram.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertProgram.isPending}>
              {insertProgram.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Create Program</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{selected?.program_name}</Text>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <Pressable onPress={() => setPendingDelete(selected)}><Ionicons name="trash-outline" size={20} color={Colors.danger} /></Pressable>
              <Pressable onPress={() => setSelected(null)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
            </View>
          </View>
          <Text style={styles.cardPatient}>{selected?.patient?.name}</Text>
          {selected?.exercises.map((ex: ExerciseItem, i: number) => (
            <View key={i} style={styles.exDetailRow}>
              <Text style={styles.exDetailName}>{i + 1}. {ex.name}</Text>
              {!!ex.sets && <Text style={styles.exDetailMeta}>{ex.sets} sets × {ex.reps} reps</Text>}
            </View>
          ))}
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Program"
        message={`Remove "${pendingDelete?.program_name}"?`}
        confirmLabel="Delete"
        destructive
        loading={deleteProgram.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteProgram.mutate(pendingDelete.id, {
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
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPatient: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  sendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 8, backgroundColor: '#25D36615', borderWidth: 1, borderColor: '#25D36640' },
  sendBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#25D366' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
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
  exRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  exRowText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text },
  addExBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  exDetailRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  exDetailName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  exDetailMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
});
