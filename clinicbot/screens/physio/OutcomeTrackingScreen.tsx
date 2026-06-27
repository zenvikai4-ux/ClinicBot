import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import {
  usePhysioTreatmentPlans, usePhysioOutcomeGoals, useInsertPhysioOutcomeGoal,
  useUpdatePhysioOutcomeGoal, useDeletePhysioOutcomeGoal,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Outcomes & Goals — Physio clinic type screen (spec 6.4: "mark
// treatment goals as achieved, pending, or revised with notes"). Pick a
// treatment plan, see/add its discrete goals, change status with a tap.
// ─────────────────────────────────────────────────────────────────────────

const STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  pending: { label: 'Pending', color: Colors.textMuted, icon: 'ellipse-outline' },
  achieved: { label: 'Achieved', color: Colors.primary, icon: 'checkmark-circle' },
  revised: { label: 'Revised', color: Colors.warning, icon: 'create-outline' },
};

export default function OutcomeTrackingScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data: plans = [] } = usePhysioTreatmentPlans(clinicId);
  const [planId, setPlanId] = useState('');
  const { data: goals = [], isLoading } = usePhysioOutcomeGoals(planId || null);
  const insertGoal = useInsertPhysioOutcomeGoal();
  const updateGoal = useUpdatePhysioOutcomeGoal();
  const deleteGoal = useDeletePhysioOutcomeGoal();

  const [showAdd, setShowAdd] = useState(false);
  const [goalText, setGoalText] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [statusNotes, setStatusNotes] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const selectedPlan = plans.find((p: any) => p.id === planId);

  const handleAddGoal = () => {
    if (!goalText.trim() || !planId || !clinicId || !selectedPlan) return;
    insertGoal.mutate({ clinic_id: clinicId, plan_id: planId, patient_id: selectedPlan.patient_id, goal_text: goalText.trim() }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setShowAdd(false); setGoalText(''); },
    });
  };

  const handleStatusChange = (status: string) => {
    if (!selected) return;
    updateGoal.mutate({ id: selected.id, plan_id: planId, status, notes: statusNotes || selected.notes }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setSelected(null); setStatusNotes(''); },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Outcomes & Goals"
        rightAction={planId ? {
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        } : undefined}
      />

      <Text style={styles.sectionLabel}>Select Treatment Plan</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.planRow}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {plans.map((p: any) => (
            <Pressable key={p.id} style={[styles.chip, planId === p.id && styles.chipActive]} onPress={() => setPlanId(p.id)}>
              <Text style={[styles.chipText, planId === p.id && styles.chipTextActive]}>{p.patient?.name} — {p.plan_name}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {!planId ? (
        <View style={styles.empty}>
          <Ionicons name="trending-up-outline" size={40} color={Colors.textMuted} />
          <Text style={styles.emptyText}>Select a treatment plan to view its goals</Text>
        </View>
      ) : isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={goals}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="flag-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No goals yet — tap + to add one</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const meta = STATUS_META[item.status] ?? STATUS_META.pending;
            return (
              <Pressable style={styles.card} onPress={() => { setSelected(item); setStatusNotes(item.notes || ''); }}>
                <Ionicons name={meta.icon as any} size={20} color={meta.color} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.goalText}>{item.goal_text}</Text>
                  {!!item.notes && <Text style={styles.goalNotes}>{item.notes}</Text>}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: meta.color + '20', borderColor: meta.color + '50' }]}>
                  <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" transparent onRequestClose={() => setShowAdd(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>New Goal</Text>
            <TextInput
              style={[styles.formInput, { height: 70, textAlignVertical: 'top', paddingTop: 10 }]}
              value={goalText}
              onChangeText={setGoalText}
              placeholder="e.g. Walk 500m without pain"
              placeholderTextColor={Colors.textMuted}
              multiline
              autoFocus
            />
            <Pressable style={[styles.submitBtn, (insertGoal.isPending || !goalText.trim()) && { opacity: 0.6 }]} onPress={handleAddGoal} disabled={insertGoal.isPending || !goalText.trim()}>
              {insertGoal.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Add Goal</Text>}
            </Pressable>
            <Pressable style={styles.cancelBtn} onPress={() => { setShowAdd(false); setGoalText(''); }}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{selected?.goal_text}</Text>
            <View style={styles.statusOptions}>
              {Object.entries(STATUS_META).map(([key, meta]) => (
                <Pressable key={key} style={[styles.statusOptionBtn, selected?.status === key && { backgroundColor: meta.color + '20', borderColor: meta.color }]} onPress={() => handleStatusChange(key)}>
                  <Ionicons name={meta.icon as any} size={16} color={meta.color} />
                  <Text style={[styles.statusOptionText, selected?.status === key && { color: meta.color }]}>{meta.label}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={[styles.formInput, { height: 60, textAlignVertical: 'top', paddingTop: 10, marginTop: 12 }]}
              value={statusNotes}
              onChangeText={setStatusNotes}
              placeholder="Notes (optional)"
              placeholderTextColor={Colors.textMuted}
              multiline
            />
            <Pressable
              style={[styles.cancelBtn, { backgroundColor: Colors.dangerMuted, marginTop: 12 }]}
              onPress={() => { setPendingDelete(selected); setSelected(null); }}
            >
              <Text style={[styles.cancelBtnText, { color: Colors.danger }]}>Delete Goal</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Goal"
        message="This goal will be permanently removed."
        confirmLabel="Delete"
        destructive
        loading={deleteGoal.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteGoal.mutate({ id: pendingDelete.id, plan_id: planId }, {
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
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginHorizontal: 16, marginTop: 12, marginBottom: 8 },
  planRow: { flexGrow: 0, marginHorizontal: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 40 },
  emptyText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted, textAlign: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border },
  goalText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  goalNotes: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: Colors.text, marginBottom: 16 },
  formInput: { backgroundColor: Colors.background, borderRadius: 12, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  submitBtn: { height: 48, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#000' },
  cancelBtn: { height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, marginTop: 8 },
  cancelBtnText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted },
  statusOptions: { flexDirection: 'row', gap: 8 },
  statusOptionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.background },
  statusOptionText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary },
});
