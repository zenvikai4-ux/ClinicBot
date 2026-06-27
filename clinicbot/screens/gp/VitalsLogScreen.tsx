import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useVitalsLog, useInsertVitals, usePatients } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Vitals Log — GP clinic type screen (spec 6.5: "record BP, weight,
// temperature, SpO2 per visit, visible in patient history"). Simple
// per-visit entry form + a chronological list, filterable by patient.
// ─────────────────────────────────────────────────────────────────────────
export default function VitalsLogScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: patients = [] } = usePatients(clinicId);
  const [filterPatient, setFilterPatient] = useState('');
  const { data: vitals = [], isLoading } = useVitalsLog(clinicId, filterPatient || null);
  const insertVitals = useInsertVitals();

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ patient_id: '', blood_pressure: '', weight_kg: '', temperature_c: '', spo2_percent: '' });
  const [formError, setFormError] = useState('');

  const resetForm = () => { setForm({ patient_id: '', blood_pressure: '', weight_kg: '', temperature_c: '', spo2_percent: '' }); setFormError(''); };

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.blood_pressure && !form.weight_kg && !form.temperature_c && !form.spo2_percent) {
      setFormError('Enter at least one measurement');
      return;
    }
    insertVitals.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      recorded_by: user?.id,
      blood_pressure: form.blood_pressure || undefined,
      weight_kg: form.weight_kg ? parseFloat(form.weight_kg) : undefined,
      temperature_c: form.temperature_c ? parseFloat(form.temperature_c) : undefined,
      spo2_percent: form.spo2_percent ? parseFloat(form.spo2_percent) : undefined,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setShowAdd(false); resetForm(); },
      onError: (e: any) => setFormError(e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Vitals Log"
        subtitle={`${vitals.length} entries`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable style={[styles.chip, !filterPatient && styles.chipActive]} onPress={() => setFilterPatient('')}>
            <Text style={[styles.chipText, !filterPatient && styles.chipTextActive]}>All Patients</Text>
          </Pressable>
          {patients.map((p: any) => (
            <Pressable key={p.id} style={[styles.chip, filterPatient === p.id && styles.chipActive]} onPress={() => setFilterPatient(p.id)}>
              <Text style={[styles.chipText, filterPatient === p.id && styles.chipTextActive]}>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={vitals}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="pulse-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No vitals recorded yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardName}>{item.patient?.name}</Text>
                <Text style={styles.cardDate}>{new Date(item.recorded_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
              </View>
              <View style={styles.vitalsRow}>
                {!!item.blood_pressure && (
                  <View style={styles.vitalItem}>
                    <Ionicons name="heart-outline" size={14} color={Colors.danger} />
                    <Text style={styles.vitalText}>{item.blood_pressure} mmHg</Text>
                  </View>
                )}
                {item.weight_kg != null && (
                  <View style={styles.vitalItem}>
                    <Ionicons name="scale-outline" size={14} color={Colors.info} />
                    <Text style={styles.vitalText}>{item.weight_kg} kg</Text>
                  </View>
                )}
                {item.temperature_c != null && (
                  <View style={styles.vitalItem}>
                    <Ionicons name="thermometer-outline" size={14} color={Colors.warning} />
                    <Text style={styles.vitalText}>{item.temperature_c}°C</Text>
                  </View>
                )}
                {item.spo2_percent != null && (
                  <View style={styles.vitalItem}>
                    <Ionicons name="water-outline" size={14} color={Colors.primary} />
                    <Text style={styles.vitalText}>SpO2 {item.spo2_percent}%</Text>
                  </View>
                )}
              </View>
            </View>
          )}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Record Vitals</Text>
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
              <Text style={styles.formLabel}>Blood Pressure (mmHg)</Text>
              <TextInput style={styles.formInput} value={form.blood_pressure} onChangeText={v => setForm(p => ({ ...p, blood_pressure: v }))} placeholder="120/80" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Weight (kg)</Text>
                <TextInput style={styles.formInput} value={form.weight_kg} onChangeText={v => setForm(p => ({ ...p, weight_kg: v }))} keyboardType="numeric" placeholder="68" placeholderTextColor={Colors.textMuted} />
              </View>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Temp (°C)</Text>
                <TextInput style={styles.formInput} value={form.temperature_c} onChangeText={v => setForm(p => ({ ...p, temperature_c: v }))} keyboardType="numeric" placeholder="37.0" placeholderTextColor={Colors.textMuted} />
              </View>
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>SpO2 (%)</Text>
              <TextInput style={styles.formInput} value={form.spo2_percent} onChangeText={v => setForm(p => ({ ...p, spo2_percent: v }))} keyboardType="numeric" placeholder="98" placeholderTextColor={Colors.textMuted} />
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertVitals.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertVitals.isPending}>
              {insertVitals.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Vitals</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  filterRow: { flexGrow: 0, marginTop: 10, marginHorizontal: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 10 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardDate: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted },
  vitalsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  vitalItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  vitalText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
});
