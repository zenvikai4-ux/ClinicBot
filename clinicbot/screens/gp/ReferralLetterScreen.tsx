import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useReferralLetters, useInsertReferralLetter, useSendReferralLetter, usePatients } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Referral Letters — GP clinic type screen (spec 6.5: "structured
// referral template, exportable as PDF or shareable via WhatsApp"). PDF
// export is not wired in this pass — the structured data and WhatsApp
// send are; storage_path on referral_letters is ready for a PDF export
// feature to fill in later (same pattern as visit logs/lab reports).
// ─────────────────────────────────────────────────────────────────────────
export default function ReferralLetterScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: referrals = [], isLoading } = useReferralLetters(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertReferral = useInsertReferralLetter();
  const sendReferral = useSendReferralLetter();

  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState({ patient_id: '', referred_to: '', reason: '', clinical_summary: '' });
  const [formError, setFormError] = useState('');

  const resetForm = () => { setForm({ patient_id: '', referred_to: '', reason: '', clinical_summary: '' }); setFormError(''); };

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.referred_to.trim()) { setFormError('Enter who this is referred to'); return; }
    if (!form.reason.trim()) { setFormError('Reason for referral is required'); return; }

    insertReferral.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      doctor_id: user?.role === 'doctor' ? user.id : undefined,
      referred_to: form.referred_to.trim(),
      reason: form.reason.trim(),
      clinical_summary: form.clinical_summary || undefined,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setShowAdd(false); resetForm(); },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleSend = (ref: any) => {
    if (!ref.patient?.phone) { Alert.alert('No phone number on file'); return; }
    sendReferral.mutate({
      id: ref.id, phone: ref.patient.phone, referred_to: ref.referred_to,
      reason: ref.reason, clinical_summary: ref.clinical_summary, clinic_id: clinicId!,
    }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); Alert.alert('Sent', 'Referral letter sent via WhatsApp'); },
      onError: (e: any) => Alert.alert('Failed', e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Referral Letters"
        subtitle={`${referrals.length} referrals`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={referrals}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="document-attach-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No referrals yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <Pressable style={styles.card} onPress={() => setSelected(item)}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.patient?.name}</Text>
                  <Text style={styles.cardMeta}>Referred to {item.referred_to}</Text>
                </View>
                {item.sent_via_whatsapp && <Ionicons name="checkmark-done-circle" size={18} color="#25D366" />}
              </View>
              <Text style={styles.cardReason} numberOfLines={2}>{item.reason}</Text>
              <Pressable style={styles.sendBtn} onPress={() => handleSend(item)} disabled={sendReferral.isPending}>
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
            <Text style={styles.modalTitle}>New Referral</Text>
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
              <Text style={styles.formLabel}>Referred To *</Text>
              <TextInput style={styles.formInput} value={form.referred_to} onChangeText={v => setForm(p => ({ ...p, referred_to: v }))} placeholder="Dr. Sharma, Cardiologist" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Reason for Referral *</Text>
              <TextInput style={styles.formInput} value={form.reason} onChangeText={v => setForm(p => ({ ...p, reason: v }))} placeholder="Suspected arrhythmia, needs ECG evaluation" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Clinical Summary</Text>
              <TextInput
                style={[styles.formInput, { height: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                value={form.clinical_summary}
                onChangeText={v => setForm(p => ({ ...p, clinical_summary: v }))}
                placeholder="Relevant history, findings, and current medications..."
                placeholderTextColor={Colors.textMuted}
                multiline
              />
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertReferral.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertReferral.isPending}>
              {insertReferral.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Create Referral</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Referral Letter</Text>
            <Pressable onPress={() => setSelected(null)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.letterBox}>
              <Text style={styles.letterLabel}>Patient</Text>
              <Text style={styles.letterValue}>{selected?.patient?.name}</Text>
              <Text style={styles.letterLabel}>Referred To</Text>
              <Text style={styles.letterValue}>{selected?.referred_to}</Text>
              <Text style={styles.letterLabel}>Reason</Text>
              <Text style={styles.letterValue}>{selected?.reason}</Text>
              {!!selected?.clinical_summary && (
                <>
                  <Text style={styles.letterLabel}>Clinical Summary</Text>
                  <Text style={styles.letterValue}>{selected.clinical_summary}</Text>
                </>
              )}
            </View>
          </ScrollView>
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
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardReason: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary },
  sendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 8, backgroundColor: '#25D36615', borderWidth: 1, borderColor: '#25D36640' },
  sendBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#25D366' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  letterBox: { backgroundColor: Colors.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.border, gap: 4 },
  letterLabel: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 10 },
  letterValue: { fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text, lineHeight: 20 },
});
