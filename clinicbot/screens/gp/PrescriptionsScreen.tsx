import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  usePrescriptions, useInsertPrescription, useSendPrescription,
  usePatients, MedicineItem,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Prescriptions — GP clinic type screen, Doctor only (spec 6.5: "digital
// prescriptions — write and send via WhatsApp").
// ─────────────────────────────────────────────────────────────────────────
export default function PrescriptionsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: prescriptions = [], isLoading } = usePrescriptions(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertRx = useInsertPrescription();
  const sendRx = useSendPrescription();

  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState({ patient_id: '', diagnosis: '', notes: '' });
  const [medicines, setMedicines] = useState<MedicineItem[]>([]);
  const [medInput, setMedInput] = useState({ name: '', dosage: '', frequency: '', duration: '' });
  const [formError, setFormError] = useState('');

  const resetForm = () => {
    setForm({ patient_id: '', diagnosis: '', notes: '' });
    setMedicines([]);
    setMedInput({ name: '', dosage: '', frequency: '', duration: '' });
    setFormError('');
  };

  const addMedicine = () => {
    if (!medInput.name.trim()) return;
    setMedicines(p => [...p, { ...medInput, name: medInput.name.trim() }]);
    setMedInput({ name: '', dosage: '', frequency: '', duration: '' });
  };
  const removeMedicine = (i: number) => setMedicines(p => p.filter((_, idx) => idx !== i));

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (medicines.length === 0) { setFormError('Add at least one medicine'); return; }

    insertRx.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      doctor_id: user?.id,
      diagnosis: form.diagnosis || undefined,
      medicines,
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

  const handleSend = (rx: any) => {
    if (!rx.patient?.phone) { Alert.alert('No phone number on file'); return; }
    sendRx.mutate({
      id: rx.id, phone: rx.patient.phone, diagnosis: rx.diagnosis,
      medicines: rx.medicines, clinic_id: clinicId!,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); Alert.alert('Sent', 'Prescription sent via WhatsApp'); },
      onError: (e: any) => Alert.alert('Failed', e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Prescriptions"
        subtitle={`${prescriptions.length} written`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={prescriptions}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="document-text-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No prescriptions yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <Pressable style={styles.card} onPress={() => setSelected(item)}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.patient?.name}</Text>
                  {!!item.diagnosis && <Text style={styles.cardDiagnosis}>{item.diagnosis}</Text>}
                </View>
                {item.sent_via_whatsapp && <Ionicons name="checkmark-done-circle" size={18} color="#25D366" />}
              </View>
              <Text style={styles.cardMeta}>{item.medicines.length} medicine{item.medicines.length !== 1 ? 's' : ''} · {new Date(item.created_at).toLocaleDateString('en-IN')}</Text>
              <Pressable style={styles.sendBtn} onPress={() => handleSend(item)} disabled={sendRx.isPending}>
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
            <Text style={styles.modalTitle}>New Prescription</Text>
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
              <Text style={styles.formLabel}>Diagnosis</Text>
              <TextInput style={styles.formInput} value={form.diagnosis} onChangeText={v => setForm(p => ({ ...p, diagnosis: v }))} placeholder="Viral fever" placeholderTextColor={Colors.textMuted} />
            </View>

            <Text style={styles.sectionLabel}>Medicines</Text>
            {medicines.map((m, i) => (
              <View key={i} style={styles.medRow}>
                <Text style={styles.medRowText}>{i + 1}. {m.name} {m.dosage ? `(${m.dosage})` : ''}</Text>
                <Pressable onPress={() => removeMedicine(i)}><Ionicons name="close-circle" size={18} color={Colors.danger} /></Pressable>
              </View>
            ))}
            <View style={{ gap: 8, marginBottom: 16 }}>
              <TextInput style={styles.formInput} value={medInput.name} onChangeText={v => setMedInput(p => ({ ...p, name: v }))} placeholder="Medicine name" placeholderTextColor={Colors.textMuted} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[styles.formInput, { flex: 1 }]} value={medInput.dosage} onChangeText={v => setMedInput(p => ({ ...p, dosage: v }))} placeholder="Dosage e.g. 500mg" placeholderTextColor={Colors.textMuted} />
                <TextInput style={[styles.formInput, { flex: 1 }]} value={medInput.frequency} onChangeText={v => setMedInput(p => ({ ...p, frequency: v }))} placeholder="Frequency" placeholderTextColor={Colors.textMuted} />
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput style={[styles.formInput, { flex: 1 }]} value={medInput.duration} onChangeText={v => setMedInput(p => ({ ...p, duration: v }))} placeholder="Duration e.g. 5 days" placeholderTextColor={Colors.textMuted} />
                <Pressable style={styles.addMedBtn} onPress={addMedicine}><Ionicons name="add" size={20} color="#000" /></Pressable>
              </View>
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertRx.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertRx.isPending}>
              {insertRx.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Prescription</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{selected?.patient?.name}</Text>
            <Pressable onPress={() => setSelected(null)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          {!!selected?.diagnosis && <Text style={styles.cardDiagnosis}>{selected.diagnosis}</Text>}
          {selected?.medicines.map((m: MedicineItem, i: number) => (
            <View key={i} style={styles.medDetailRow}>
              <Text style={styles.medDetailName}>{i + 1}. {m.name}</Text>
              <Text style={styles.medDetailMeta}>{[m.dosage, m.frequency, m.duration].filter(Boolean).join(' · ')}</Text>
            </View>
          ))}
          {!!selected?.notes && <Text style={[styles.cardMeta, { marginTop: 12 }]}>{selected.notes}</Text>}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardDiagnosis: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, marginTop: 2 },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted },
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
  medRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border },
  medRowText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text },
  addMedBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  medDetailRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  medDetailName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  medDetailMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
});
