import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import {
  useProcedurePriceList, useInsertProcedurePrice, useDeleteProcedurePrice,
  useTreatmentPlans, usePatients,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Procedure Cost Estimator — Dental clinic type screen (spec 6.2: "quick
// fee estimate for patient based on selected treatment plan"). Two
// tabs: Quick Estimate (pick a patient's existing treatment plan and
// see the total, or build an ad-hoc estimate from the price catalog
// without committing to a plan) and Price Catalog (manage the clinic's
// procedure price list, used both here and when building new
// treatment plan stages).
// ─────────────────────────────────────────────────────────────────────────
export default function CostEstimatorScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data: priceList = [], isLoading: loadingPrices } = useProcedurePriceList(clinicId);
  const { data: plans = [] } = useTreatmentPlans(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertPrice = useInsertProcedurePrice();
  const deletePrice = useDeleteProcedurePrice();

  const [tab, setTab] = useState<'estimate' | 'catalog'>('estimate');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [adHocSelected, setAdHocSelected] = useState<Set<string>>(new Set());
  const [newProc, setNewProc] = useState({ procedure_name: '', estimated_cost: '' });
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const selectedPlan = plans.find((p: any) => p.id === selectedPlanId);
  const planTotal = selectedPlan?.total_cost ?? 0;

  const adHocTotal = priceList
    .filter((p: any) => adHocSelected.has(p.id))
    .reduce((sum: number, p: any) => sum + (p.estimated_cost || 0), 0);

  const toggleAdHoc = (id: string) => {
    setAdHocSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleAddProcedure = () => {
    if (!newProc.procedure_name.trim() || !clinicId) return;
    insertPrice.mutate({
      clinic_id: clinicId,
      procedure_name: newProc.procedure_name.trim(),
      estimated_cost: parseFloat(newProc.estimated_cost) || 0,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setNewProc({ procedure_name: '', estimated_cost: '' }); },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Cost Estimator" />

      <View style={styles.tabRow}>
        {(['estimate', 'catalog'] as const).map(t => (
          <Pressable key={t} style={[styles.tabBtn, tab === t && styles.tabBtnActive]} onPress={() => setTab(t)}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t === 'estimate' ? 'Quick Estimate' : 'Price Catalog'}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'estimate' ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: tabBarHeight + 20 }}>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>From an Existing Treatment Plan</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable style={[styles.chip, !selectedPlanId && styles.chipActive]} onPress={() => setSelectedPlanId('')}>
                  <Text style={[styles.chipText, !selectedPlanId && styles.chipTextActive]}>None</Text>
                </Pressable>
                {plans.map((p: any) => (
                  <Pressable key={p.id} style={[styles.chip, selectedPlanId === p.id && styles.chipActive]} onPress={() => setSelectedPlanId(p.id)}>
                    <Text style={[styles.chipText, selectedPlanId === p.id && styles.chipTextActive]}>{p.patient?.name} — {p.plan_name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            {selectedPlan && (
              <View style={styles.totalCard}>
                <Text style={styles.totalLabel}>{selectedPlan.plan_name} — {selectedPlan.stages.length} stages</Text>
                <Text style={styles.totalValue}>₹{planTotal.toLocaleString('en-IN')}</Text>
              </View>
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Or Build an Ad-Hoc Estimate</Text>
            <Text style={styles.sectionSub}>Select procedures from the catalog to total up a quick quote without creating a plan</Text>
            {priceList.map((proc: any) => {
              const active = adHocSelected.has(proc.id);
              return (
                <Pressable key={proc.id} style={styles.procRow} onPress={() => toggleAdHoc(proc.id)}>
                  <Ionicons name={active ? 'checkbox' : 'square-outline'} size={20} color={active ? Colors.primary : Colors.textMuted} />
                  <Text style={styles.procName}>{proc.procedure_name}</Text>
                  <Text style={styles.procCost}>₹{proc.estimated_cost.toLocaleString('en-IN')}</Text>
                </Pressable>
              );
            })}
            {adHocSelected.size > 0 && (
              <View style={styles.totalCard}>
                <Text style={styles.totalLabel}>{adHocSelected.size} procedure{adHocSelected.size !== 1 ? 's' : ''} selected</Text>
                <Text style={styles.totalValue}>₹{adHocTotal.toLocaleString('en-IN')}</Text>
              </View>
            )}
          </View>
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={styles.addRow}>
            <TextInput
              style={[styles.formInput, { flex: 2 }]}
              value={newProc.procedure_name}
              onChangeText={v => setNewProc(p => ({ ...p, procedure_name: v }))}
              placeholder="Procedure name"
              placeholderTextColor={Colors.textMuted}
            />
            <TextInput
              style={[styles.formInput, { flex: 1 }]}
              value={newProc.estimated_cost}
              onChangeText={v => setNewProc(p => ({ ...p, estimated_cost: v }))}
              placeholder="₹"
              keyboardType="numeric"
              placeholderTextColor={Colors.textMuted}
            />
            <Pressable style={styles.addBtn} onPress={handleAddProcedure} disabled={insertPrice.isPending}>
              {insertPrice.isPending ? <ActivityIndicator color="#000" size="small" /> : <Ionicons name="add" size={20} color="#000" />}
            </Pressable>
          </View>

          {loadingPrices ? <ActivityIndicator style={{ marginTop: 20 }} color={Colors.primary} /> : (
            <FlatList
              data={priceList}
              keyExtractor={(item: any) => item.id}
              contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
              ListEmptyComponent={<Text style={styles.emptyText}>No procedures in your price catalog yet</Text>}
              renderItem={({ item }: { item: any }) => (
                <View style={styles.catalogCard}>
                  <Text style={styles.procName}>{item.procedure_name}</Text>
                  <Text style={styles.procCost}>₹{item.estimated_cost.toLocaleString('en-IN')}</Text>
                  <Pressable onPress={() => setPendingDelete(item)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                  </Pressable>
                </View>
              )}
            />
          )}
        </View>
      )}

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Procedure"
        message={`Remove "${pendingDelete?.procedure_name}" from the price catalog?`}
        confirmLabel="Delete"
        destructive
        loading={deletePrice.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deletePrice.mutate(pendingDelete.id, { onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); } });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginTop: 12, backgroundColor: Colors.card, borderRadius: 10, padding: 4, borderWidth: 1, borderColor: Colors.border },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  tabBtnActive: { backgroundColor: Colors.primary },
  tabText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.textSecondary },
  tabTextActive: { color: '#000' },
  section: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 10 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  sectionSub: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginBottom: 4 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  totalCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: Colors.primaryMuted, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.primary + '40' },
  totalLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text, flex: 1 },
  totalValue: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.primary },
  procRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  procName: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text },
  procCost: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary },
  addRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 14 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  addBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  catalogCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginTop: 30 },
});
