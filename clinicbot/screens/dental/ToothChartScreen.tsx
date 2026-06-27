import React, { useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, Modal, ScrollView,
  ActivityIndicator, TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useToothChart, useUpsertToothMark, usePatients } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Tooth Chart — Dental clinic type screen, Doctor only (spec section 6.2:
// "digital tooth chart — tap a tooth to mark condition"). Uses FDI
// notation (two-digit, 11-48): first digit = quadrant (1=upper right,
// 2=upper left, 3=lower left, 4=lower right), second digit = position
// from the midline (1=center incisor ... 8=third molar).
// ─────────────────────────────────────────────────────────────────────────

const CONDITIONS = [
  { key: 'healthy', label: 'Healthy', color: Colors.textMuted },
  { key: 'cavity', label: 'Cavity', color: Colors.danger },
  { key: 'filled', label: 'Filled', color: Colors.info },
  { key: 'crown', label: 'Crown', color: Colors.warning },
  { key: 'root_canal', label: 'Root Canal', color: '#E1306C' },
  { key: 'extracted', label: 'Extracted', color: '#444' },
  { key: 'missing', label: 'Missing', color: '#222' },
  { key: 'implant', label: 'Implant', color: Colors.purple },
  { key: 'bridge', label: 'Bridge', color: '#8FBC8F' },
];

function conditionColor(c: string) {
  return CONDITIONS.find(x => x.key === c)?.color ?? Colors.textMuted;
}

// Quadrant layout: upper right (18-11), upper left (21-28), lower left (38-31), lower right (41-48)
const UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11];
const UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28];
const LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38];
const LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41];

function Tooth({ number, condition, onPress }: { number: number; condition: string; onPress: () => void }) {
  const color = conditionColor(condition);
  return (
    <Pressable style={styles.tooth} onPress={onPress}>
      <View style={[styles.toothShape, { borderColor: color, backgroundColor: condition === 'healthy' ? Colors.card : color + '30' }]}>
        <Text style={[styles.toothNum, { color }]}>{number}</Text>
      </View>
    </Pressable>
  );
}

export default function ToothChartScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: patients = [] } = usePatients(clinicId);
  const [patientId, setPatientId] = useState('');
  const { data: marks = [], isLoading } = useToothChart(patientId || null);
  const upsertMark = useUpsertToothMark();

  const [selectedTooth, setSelectedTooth] = useState<number | null>(null);
  const [noteText, setNoteText] = useState('');

  const markFor = (n: number) => marks.find((m: any) => m.tooth_number === n);

  const handleSetCondition = (condition: string) => {
    if (!selectedTooth || !patientId || !clinicId) return;
    upsertMark.mutate({
      clinic_id: clinicId,
      patient_id: patientId,
      tooth_number: selectedTooth,
      condition,
      notes: noteText || undefined,
      doctor_id: user?.id,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setSelectedTooth(null);
        setNoteText('');
      },
    });
  };

  const selectedMark = selectedTooth ? markFor(selectedTooth) : null;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Tooth Chart" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.patientRow}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {patients.map((p: any) => (
            <Pressable key={p.id} style={[styles.chip, patientId === p.id && styles.chipActive]} onPress={() => setPatientId(p.id)}>
              <Text style={[styles.chipText, patientId === p.id && styles.chipTextActive]}>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {!patientId ? (
        <View style={styles.empty}>
          <Ionicons name="grid-outline" size={40} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Select a patient to view their tooth chart</Text>
        </View>
      ) : isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <ScrollView contentContainerStyle={styles.chartContainer} showsVerticalScrollIndicator={false}>
          <Text style={styles.archLabel}>Upper Arch</Text>
          <View style={styles.archRow}>
            {UPPER_RIGHT.map(n => (
              <Tooth key={n} number={n} condition={String(markFor(n)?.condition || 'healthy')} onPress={() => { setSelectedTooth(n); }} />
            ))}
            <View style={styles.midline} />
            {UPPER_LEFT.map(n => (
              <Tooth key={n} number={n} condition={String(markFor(n)?.condition || 'healthy')} onPress={() => { setSelectedTooth(n); }} />
            ))}
          </View>

          <Text style={[styles.archLabel, { marginTop: 24 }]}>Lower Arch</Text>
          <View style={styles.archRow}>
            {LOWER_RIGHT.map(n => (
              <Tooth key={n} number={n} condition={String(markFor(n)?.condition || 'healthy')} onPress={() => { setSelectedTooth(n); }} />
            ))}
            <View style={styles.midline} />
            {LOWER_LEFT.map(n => (
              <Tooth key={n} number={n} condition={String(markFor(n)?.condition || 'healthy')} onPress={() => { setSelectedTooth(n); }} />
            ))}
          </View>

          <View style={styles.legend}>
            <Text style={styles.legendTitle}>Legend</Text>
            <View style={styles.legendGrid}>
              {CONDITIONS.map(c => (
                <View key={c.key} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: c.color }]} />
                  <Text style={styles.legendText}>{c.label}</Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      )}

      <Modal visible={!!selectedTooth} animationType="slide" transparent onRequestClose={() => setSelectedTooth(null)}>
        <Pressable style={styles.overlay} onPress={() => setSelectedTooth(null)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]} onPress={e => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>Tooth #{selectedTooth}</Text>
            <Text style={styles.sheetSub}>Select condition</Text>
            <View style={styles.conditionGrid}>
              {CONDITIONS.map(c => (
                <Pressable
                  key={c.key}
                  style={[styles.conditionBtn, selectedMark?.condition === c.key && { borderColor: c.color, backgroundColor: c.color + '20' }]}
                  onPress={() => handleSetCondition(c.key)}
                >
                  <View style={[styles.legendDot, { backgroundColor: c.color }]} />
                  <Text style={styles.conditionBtnText}>{c.label}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.noteInput}
              placeholder="Notes (optional)"
              placeholderTextColor={Colors.textMuted}
              value={noteText}
              onChangeText={setNoteText}
              defaultValue={selectedMark?.notes || ''}
            />
            {upsertMark.isPending && <ActivityIndicator color={Colors.primary} style={{ marginTop: 8 }} />}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  patientRow: { flexGrow: 0, marginTop: 10, marginHorizontal: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 40 },
  emptyText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted, textAlign: 'center' },
  chartContainer: { padding: 16, paddingBottom: 40, alignItems: 'center' },
  archLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  archRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  midline: { width: 1, height: 30, backgroundColor: Colors.border, marginHorizontal: 4 },
  tooth: { padding: 2 },
  toothShape: { width: 30, height: 38, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  toothNum: { fontFamily: 'Inter_600SemiBold', fontSize: 10 },
  legend: { marginTop: 30, width: '100%', backgroundColor: Colors.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.border },
  legendTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.text, marginBottom: 10 },
  legendGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6, width: '45%' },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text },
  sheetSub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, marginBottom: 16 },
  conditionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  conditionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.background, borderWidth: 1.5, borderColor: Colors.border },
  conditionBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.text },
  noteInput: { backgroundColor: Colors.background, borderRadius: 10, height: 44, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
});
