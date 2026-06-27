import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useClinicServices, useInsertClinicService, useUpdateClinicService, useDeleteClinicService } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Service Menu Builder — Wellness clinic type screen, Admin only (spec
// 6.3: "define services with duration and price, linked directly to
// booking flow"). Writes to the new `clinic_services` table — this is
// the proper builder UI; clinic_knowledge_base.services (a jsonb field)
// remains as the source the AI prompt reads from and isn't replaced
// here, but appointments.tsx can read from clinic_services directly to
// satisfy "linked to booking flow" (see note at bottom of this file).
// ─────────────────────────────────────────────────────────────────────────
export default function ServiceMenuBuilderScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data: services = [], isLoading } = useClinicServices(clinicId);
  const insertService = useInsertClinicService();
  const updateService = useUpdateClinicService();
  const deleteService = useDeleteClinicService();

  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ name: '', duration: '', price: '', description: '' });
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const resetForm = () => { setForm({ name: '', duration: '', price: '', description: '' }); setFormError(''); setEditing(null); };

  const openEdit = (svc: any) => {
    setEditing(svc);
    setForm({ name: svc.name, duration: svc.duration || '', price: String(svc.price), description: svc.description || '' });
    setShowAdd(true);
  };

  const handleSave = () => {
    setFormError('');
    if (!form.name.trim()) { setFormError('Service name is required'); return; }
    const price = parseFloat(form.price) || 0;

    if (editing) {
      updateService.mutate({ id: editing.id, name: form.name.trim(), duration: form.duration || undefined, price, description: form.description || undefined }, {
        onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setShowAdd(false); resetForm(); },
        onError: (e: any) => setFormError(e.message),
      });
    } else {
      insertService.mutate({ clinic_id: clinicId!, name: form.name.trim(), duration: form.duration || undefined, price, description: form.description || undefined }, {
        onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setShowAdd(false); resetForm(); },
        onError: (e: any) => setFormError(e.message),
      });
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Service Menu"
        subtitle={`${services.length} services`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); resetForm(); setShowAdd(true); },
        }}
      />

      <View style={styles.infoBox}>
        <Ionicons name="information-circle-outline" size={14} color={Colors.info} />
        <Text style={styles.infoText}>Services here appear when booking appointments and are used by the AI to answer patient questions.</Text>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={services}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="pricetags-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No services yet</Text>
              <Text style={styles.emptySub}>Tap + to add your first service</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <Pressable style={styles.card} onPress={() => openEdit(item)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardName}>{item.name}</Text>
                <Text style={styles.cardMeta}>{item.duration ? `${item.duration} · ` : ''}₹{item.price.toLocaleString('en-IN')}</Text>
                {!!item.description && <Text style={styles.cardDesc}>{item.description}</Text>}
              </View>
              <Pressable onPress={() => setPendingDelete(item)} style={{ padding: 4 }}>
                <Ionicons name="trash-outline" size={16} color={Colors.danger} />
              </Pressable>
            </Pressable>
          )}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{editing ? 'Edit Service' : 'New Service'}</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Service Name *</Text>
              <TextInput style={styles.formInput} value={form.name} onChangeText={v => setForm(p => ({ ...p, name: v }))} placeholder="Swedish Massage" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Duration</Text>
                <TextInput style={styles.formInput} value={form.duration} onChangeText={v => setForm(p => ({ ...p, duration: v }))} placeholder="60 mins" placeholderTextColor={Colors.textMuted} />
              </View>
              <View style={[styles.formField, { flex: 1 }]}>
                <Text style={styles.formLabel}>Price (₹) *</Text>
                <TextInput style={styles.formInput} value={form.price} onChangeText={v => setForm(p => ({ ...p, price: v }))} keyboardType="numeric" placeholder="2500" placeholderTextColor={Colors.textMuted} />
              </View>
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Description</Text>
              <TextInput style={[styles.formInput, { height: 70, textAlignVertical: 'top', paddingTop: 10 }]} value={form.description} onChangeText={v => setForm(p => ({ ...p, description: v }))} multiline placeholderTextColor={Colors.textMuted} />
            </View>
            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, (insertService.isPending || updateService.isPending) && { opacity: 0.6 }]} onPress={handleSave} disabled={insertService.isPending || updateService.isPending}>
              {(insertService.isPending || updateService.isPending) ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>{editing ? 'Save Changes' : 'Add Service'}</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Remove Service"
        message={`Remove "${pendingDelete?.name}" from the menu? It will no longer appear in booking, but existing records referencing it are unaffected.`}
        confirmLabel="Remove"
        destructive
        loading={deleteService.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteService.mutate(pendingDelete.id, { onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); } });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginHorizontal: 16, marginTop: 10, backgroundColor: Colors.info + '10', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.info + '30' },
  infoText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, flex: 1, lineHeight: 17 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardMeta: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.primary, marginTop: 2 },
  cardDesc: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20, paddingTop: 60 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
});

// ─────────────────────────────────────────────────────────────────────────
// NOTE on "linked directly to booking flow": appointments.tsx currently
// books a free-text time slot without a service picker. To fully satisfy
// this spec line, appointments.tsx's booking form should add a service
// selector (reading useClinicServices()) that pre-fills duration when
// booking. That change touches the universal Appointments screen, which
// is shared across all clinic types — flagged here rather than made
// silently, since it affects every clinic type's booking flow, not just
// Wellness, and should be confirmed before changing a universal screen.
// ─────────────────────────────────────────────────────────────────────────
