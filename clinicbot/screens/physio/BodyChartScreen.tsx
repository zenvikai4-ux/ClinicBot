import React, { useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, Modal, ScrollView,
  ActivityIndicator, TextInput, GestureResponderEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Rect } from 'react-native-svg';
import { useAuth } from '@/context/AuthContext';
import { useBodyChartMarks, useInsertBodyChartMark, useDeleteBodyChartMark, usePatients } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Body Chart — Physio clinic type screen, Doctor only (spec 6.4: "body
// chart — tap to mark pain areas on a body diagram"). A simple SVG
// body outline (front/back toggle); tapping records normalized (0-1)
// coordinates plus a pain level 1-10. Uses react-native-svg, which
// ships with Expo by default.
// ─────────────────────────────────────────────────────────────────────────

const CHART_WIDTH = 240;
const CHART_HEIGHT = 420;

function painColor(level: number) {
  if (level >= 8) return Colors.danger;
  if (level >= 5) return Colors.warning;
  return Colors.info;
}

function BodyOutline({ side }: { side: 'front' | 'back' }) {
  // Simple stylized body outline — head, torso, arms, legs.
  return (
    <Svg width={CHART_WIDTH} height={CHART_HEIGHT} viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}>
      <Circle cx={CHART_WIDTH / 2} cy={36} r={28} fill="none" stroke={Colors.border} strokeWidth={2} />
      <Rect x={CHART_WIDTH / 2 - 45} y={70} width={90} height={130} rx={20} fill="none" stroke={Colors.border} strokeWidth={2} />
      <Rect x={CHART_WIDTH / 2 - 90} y={75} width={35} height={110} rx={16} fill="none" stroke={Colors.border} strokeWidth={2} />
      <Rect x={CHART_WIDTH / 2 + 55} y={75} width={35} height={110} rx={16} fill="none" stroke={Colors.border} strokeWidth={2} />
      <Rect x={CHART_WIDTH / 2 - 40} y={200} width={35} height={180} rx={16} fill="none" stroke={Colors.border} strokeWidth={2} />
      <Rect x={CHART_WIDTH / 2 + 5} y={200} width={35} height={180} rx={16} fill="none" stroke={Colors.border} strokeWidth={2} />
      {side === 'back' && (
        <Ellipse cx={CHART_WIDTH / 2} cy={130} rx={6} ry={50} fill="none" stroke={Colors.border} strokeWidth={1} strokeDasharray="4,4" />
      )}
    </Svg>
  );
}

export default function BodyChartScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: patients = [] } = usePatients(clinicId);
  const [patientId, setPatientId] = useState('');
  const [side, setSide] = useState<'front' | 'back'>('front');
  const { data: marks = [], isLoading } = useBodyChartMarks(patientId || null);
  const insertMark = useInsertBodyChartMark();
  const deleteMark = useDeleteBodyChartMark();

  const [pendingTap, setPendingTap] = useState<{ x: number; y: number } | null>(null);
  const [painLevel, setPainLevel] = useState(5);
  const [noteText, setNoteText] = useState('');
  const [selectedMark, setSelectedMark] = useState<any>(null);

  const sideMarks = marks.filter((m: any) => m.body_side === side);

  const handleChartPress = (e: GestureResponderEvent) => {
    if (!patientId) return;
    const { locationX, locationY } = e.nativeEvent;
    const x = Math.max(0, Math.min(1, locationX / CHART_WIDTH));
    const y = Math.max(0, Math.min(1, locationY / CHART_HEIGHT));
    setPendingTap({ x, y });
    setPainLevel(5);
    setNoteText('');
  };

  const handleSaveMark = () => {
    if (!pendingTap || !patientId || !clinicId) return;
    insertMark.mutate({
      clinic_id: clinicId,
      patient_id: patientId,
      doctor_id: user?.id,
      body_side: side,
      x_position: pendingTap.x,
      y_position: pendingTap.y,
      pain_level: painLevel,
      notes: noteText || undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setPendingTap(null);
      },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Body Chart" />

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
          <Ionicons name="body-outline" size={40} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Select a patient to view their body chart</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.chartScroll} showsVerticalScrollIndicator={false}>
          <View style={styles.sideToggle}>
            {(['front', 'back'] as const).map(s => (
              <Pressable key={s} style={[styles.sideToggleBtn, side === s && styles.sideToggleBtnActive]} onPress={() => setSide(s)}>
                <Text style={[styles.sideToggleText, side === s && styles.sideToggleTextActive]}>{s === 'front' ? 'Front' : 'Back'}</Text>
              </Pressable>
            ))}
          </View>

          {isLoading ? <ActivityIndicator color={Colors.primary} /> : (
            <Pressable onPress={handleChartPress} style={styles.chartWrap}>
              <BodyOutline side={side} />
              {sideMarks.map((m: any) => (
                <Pressable
                  key={m.id}
                  style={[
                    styles.markDot,
                    {
                      left: m.x_position * CHART_WIDTH - 8,
                      top: m.y_position * CHART_HEIGHT - 8,
                      backgroundColor: painColor(m.pain_level || 5),
                    },
                  ]}
                  onPress={() => setSelectedMark(m)}
                />
              ))}
            </Pressable>
          )}
          <Text style={styles.hint}>Tap anywhere on the body to mark a pain point</Text>
        </ScrollView>
      )}

      {/* New mark modal */}
      <Modal visible={!!pendingTap} transparent animationType="fade" onRequestClose={() => setPendingTap(null)}>
        <Pressable style={styles.overlay} onPress={() => setPendingTap(null)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]} onPress={e => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>Mark Pain Point</Text>
            <Text style={styles.sheetSub}>Pain Level: {painLevel}/10</Text>
            <View style={styles.painScale}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map(n => (
                <Pressable key={n} style={[styles.painDot, { backgroundColor: n <= painLevel ? painColor(painLevel) : Colors.secondary }]} onPress={() => setPainLevel(n)} />
              ))}
            </View>
            <TextInput
              style={styles.noteInput}
              placeholder="Notes (optional)"
              placeholderTextColor={Colors.textMuted}
              value={noteText}
              onChangeText={setNoteText}
            />
            <Pressable style={[styles.submitBtn, insertMark.isPending && { opacity: 0.6 }]} onPress={handleSaveMark} disabled={insertMark.isPending}>
              {insertMark.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Mark</Text>}
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* View/delete mark modal */}
      <Modal visible={!!selectedMark} transparent animationType="fade" onRequestClose={() => setSelectedMark(null)}>
        <Pressable style={styles.overlay} onPress={() => setSelectedMark(null)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]} onPress={e => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>Pain Level: {selectedMark?.pain_level}/10</Text>
            {!!selectedMark?.notes && <Text style={styles.sheetSub}>{selectedMark.notes}</Text>}
            <Text style={[styles.sheetSub, { marginTop: 4 }]}>{selectedMark && new Date(selectedMark.marked_at).toLocaleDateString('en-IN')}</Text>
            <Pressable
              style={[styles.submitBtn, { backgroundColor: Colors.danger, marginTop: 16 }]}
              onPress={() => {
                deleteMark.mutate(selectedMark.id, { onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setSelectedMark(null); } });
              }}
            >
              <Text style={[styles.submitBtnText, { color: '#fff' }]}>Remove Mark</Text>
            </Pressable>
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
  chartScroll: { alignItems: 'center', padding: 16, paddingBottom: 40 },
  sideToggle: { flexDirection: 'row', backgroundColor: Colors.card, borderRadius: 10, padding: 4, marginBottom: 16, borderWidth: 1, borderColor: Colors.border },
  sideToggleBtn: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: 8 },
  sideToggleBtnActive: { backgroundColor: Colors.primary },
  sideToggleText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.textSecondary },
  sideToggleTextActive: { color: '#000' },
  chartWrap: { width: CHART_WIDTH, height: CHART_HEIGHT, position: 'relative' },
  markDot: { position: 'absolute', width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: '#fff' },
  hint: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 16, textAlign: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text },
  sheetSub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, marginTop: 4 },
  painScale: { flexDirection: 'row', gap: 6, marginVertical: 16 },
  painDot: { width: 24, height: 24, borderRadius: 12 },
  noteInput: { backgroundColor: Colors.background, borderRadius: 10, height: 44, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text, borderWidth: 1, borderColor: Colors.border, marginBottom: 8 },
  submitBtn: { height: 48, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#000' },
});
