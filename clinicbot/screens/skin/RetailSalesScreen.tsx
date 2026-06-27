import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useRetailSales, useInsertRetailSaleWithInvoice, usePatients } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Retail Sales — Skin clinic type screen (spec section 6.1: "record
// product sold per visit, tied to billing total"). Uses
// useInsertRetailSaleWithInvoice so a sale can optionally create a
// matching patient_invoices row — previously this screen only logged
// the sale with no link to the patient's bill at all.
// ─────────────────────────────────────────────────────────────────────────
export default function RetailSalesScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: sales = [], isLoading } = useRetailSales(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertSale = useInsertRetailSaleWithInvoice();

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ product_name: '', quantity: '1', unit_price: '', patient_id: '', tieToBilling: true });
  const [formError, setFormError] = useState('');

  const todayTotal = useMemo(() => {
    const todayStr = new Date().toDateString();
    return sales
      .filter((s: any) => new Date(s.sold_at).toDateString() === todayStr)
      .reduce((sum: number, s: any) => sum + (s.total_amount || 0), 0);
  }, [sales]);

  const monthTotal = useMemo(() => {
    const now = new Date();
    return sales
      .filter((s: any) => {
        const d = new Date(s.sold_at);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      })
      .reduce((sum: number, s: any) => sum + (s.total_amount || 0), 0);
  }, [sales]);

  const resetForm = () => {
    setForm({ product_name: '', quantity: '1', unit_price: '', patient_id: '', tieToBilling: true });
    setFormError('');
  };

  const handleAdd = () => {
    setFormError('');
    if (!form.product_name.trim()) { setFormError('Product name is required'); return; }
    const qty = parseInt(form.quantity) || 1;
    const price = parseFloat(form.unit_price) || 0;
    if (price <= 0) { setFormError('Enter a valid unit price'); return; }

    insertSale.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id || undefined,
      product_name: form.product_name.trim(),
      quantity: qty,
      unit_price: price,
      sold_by: user?.id,
      create_invoice: form.tieToBilling && !!form.patient_id,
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
        title="Retail Sales"
        subtitle={`₹${todayTotal.toLocaleString('en-IN')} today`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>₹{todayTotal.toLocaleString('en-IN')}</Text>
          <Text style={styles.statLabel}>Today</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>₹{monthTotal.toLocaleString('en-IN')}</Text>
          <Text style={styles.statLabel}>This Month</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{sales.length}</Text>
          <Text style={styles.statLabel}>Total Sales</Text>
        </View>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={sales}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="pricetags-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No sales recorded yet</Text>
              <Text style={styles.emptySub}>Tap + to log a retail sale</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.product_name}</Text>
                  <Text style={styles.cardMeta}>
                    {item.quantity} × ₹{item.unit_price} {item.patient?.name ? `· ${item.patient.name}` : ''}
                  </Text>
                </View>
                <Text style={styles.cardAmount}>₹{(item.total_amount || 0).toLocaleString('en-IN')}</Text>
              </View>
              <Text style={styles.cardDate}>{new Date(item.sold_at).toLocaleString('en-IN')}</Text>
            </View>
          )}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Log Sale</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Product Name *</Text>
              <TextInput
                style={styles.formInput}
                value={form.product_name}
                onChangeText={v => setForm(p => ({ ...p, product_name: v }))}
                placeholder="Sunscreen SPF 50"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Quantity</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.quantity}
                  onChangeText={v => setForm(p => ({ ...p, quantity: v }))}
                  keyboardType="numeric"
                  placeholderTextColor={Colors.textMuted}
                />
              </View>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Unit Price (₹) *</Text>
                <TextInput
                  style={styles.formInput}
                  value={form.unit_price}
                  onChangeText={v => setForm(p => ({ ...p, unit_price: v }))}
                  keyboardType="numeric"
                  placeholder="850"
                  placeholderTextColor={Colors.textMuted}
                />
              </View>
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Patient (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable style={[styles.chip, !form.patient_id && styles.chipActive]} onPress={() => setForm(p => ({ ...p, patient_id: '' }))}>
                    <Text style={[styles.chipText, !form.patient_id && styles.chipTextActive]}>Walk-in / Anonymous</Text>
                  </Pressable>
                  {patients.map((p: any) => (
                    <Pressable key={p.id} style={[styles.chip, form.patient_id === p.id && styles.chipActive]} onPress={() => setForm(prev => ({ ...prev, patient_id: p.id }))}>
                      <Text style={[styles.chipText, form.patient_id === p.id && styles.chipTextActive]}>{p.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>

            {!!form.patient_id && (
              <Pressable
                style={styles.billingToggle}
                onPress={() => setForm(p => ({ ...p, tieToBilling: !p.tieToBilling }))}
              >
                <Ionicons name={form.tieToBilling ? 'checkbox' : 'square-outline'} size={20} color={form.tieToBilling ? Colors.primary : Colors.textMuted} />
                <Text style={styles.billingToggleText}>Add this sale to {patients.find((p: any) => p.id === form.patient_id)?.name}'s bill</Text>
              </Pressable>
            )}

            {(parseInt(form.quantity) || 0) > 0 && (parseFloat(form.unit_price) || 0) > 0 && (
              <View style={styles.totalPreview}>
                <Text style={styles.totalPreviewLabel}>Total</Text>
                <Text style={styles.totalPreviewValue}>₹{((parseInt(form.quantity) || 0) * (parseFloat(form.unit_price) || 0)).toLocaleString('en-IN')}</Text>
              </View>
            )}

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertSale.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertSale.isPending}>
              {insertSale.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Log Sale</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  statsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
  statBox: { flex: 1, backgroundColor: Colors.card, borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
  statValue: { fontFamily: 'Inter_700Bold', fontSize: 17, color: Colors.primary },
  statLabel: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 4 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardAmount: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.primary },
  cardDate: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  totalPreview: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: Colors.primaryMuted, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.primary + '40', marginBottom: 14 },
  billingToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14, paddingVertical: 4 },
  billingToggleText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary, flex: 1 },
  totalPreviewLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  totalPreviewValue: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.primary },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
});
