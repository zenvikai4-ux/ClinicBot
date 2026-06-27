import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  useCareInstructions, useInsertCareInstruction, useSendCareInstruction,
  useDeleteCareInstruction, usePatients,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Care Instructions — Skin clinic type screen (spec section 6.1:
// "post-treatment care instructions, sent via WhatsApp"). Two parts:
// reusable templates (is_template=true, no patient) and a log of what
// was actually sent to a specific patient (is_template=false, patient_id
// set, sent_at populated).
// ─────────────────────────────────────────────────────────────────────────
export default function CareInstructionsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: templates = [], isLoading } = useCareInstructions(clinicId, true);
  const { data: patients = [] } = usePatients(clinicId);
  const insertItem = useInsertCareInstruction();
  const sendItem = useSendCareInstruction();
  const deleteItem = useDeleteCareInstruction();

  const [tab, setTab] = useState<'templates' | 'send'>('templates');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ treatment_name: '', instructions: '' });
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const [sendPatientId, setSendPatientId] = useState('');
  const [sendTemplateId, setSendTemplateId] = useState('');
  const [sendText, setSendText] = useState('');
  const [sendSuccess, setSendSuccess] = useState(false);

  const handleAddTemplate = () => {
    setFormError('');
    if (!form.instructions.trim()) { setFormError('Instructions are required'); return; }
    insertItem.mutate({
      clinic_id: clinicId!,
      treatment_name: form.treatment_name || undefined,
      instructions: form.instructions.trim(),
      is_template: true,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        setForm({ treatment_name: '', instructions: '' });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleSend = () => {
    if (!sendPatientId) { Alert.alert('Select a patient'); return; }
    if (!sendText.trim()) { Alert.alert('Enter or select care instructions'); return; }
    const patient = patients.find((p: any) => p.id === sendPatientId);
    if (!patient?.phone) { Alert.alert('Patient has no phone number on file'); return; }

    sendItem.mutate({
      clinic_id: clinicId!,
      patient_id: sendPatientId,
      template_id: sendTemplateId || undefined,
      instructions: sendText.trim(),
      phone: patient.phone,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setSendSuccess(true);
        setTimeout(() => { setSendSuccess(false); setSendText(''); setSendPatientId(''); setSendTemplateId(''); }, 2000);
      },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Care Instructions" />

      <View style={styles.tabRow}>
        {(['templates', 'send'] as const).map(t => (
          <Pressable key={t} style={[styles.tabBtn, tab === t && styles.tabBtnActive]} onPress={() => setTab(t)}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t === 'templates' ? 'Templates' : 'Send to Patient'}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'templates' ? (
        isLoading ? <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} /> : (
          <FlatList
            data={templates}
            keyExtractor={(item: any) => item.id}
            contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <Pressable style={styles.addBar} onPress={() => setShowAdd(true)}>
                <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
                <Text style={styles.addBarText}>New Template</Text>
              </Pressable>
            }
            ListEmptyComponent={
              <View style={styles.empty}>
                <Ionicons name="document-text-outline" size={40} color={Colors.textMuted} />
                <Text style={styles.emptyText}>No templates yet</Text>
              </View>
            }
            renderItem={({ item }: { item: any }) => (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardName}>{item.treatment_name || 'General Care Instructions'}</Text>
                  <Pressable onPress={() => setPendingDelete(item)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                  </Pressable>
                </View>
                <Text style={styles.cardBody}>{item.instructions}</Text>
              </View>
            )}
          />
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: tabBarHeight + 20 }}>
          <Text style={styles.sectionLabel}>Patient</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {patients.map((p: any) => (
                <Pressable key={p.id} style={[styles.chip, sendPatientId === p.id && styles.chipActive]} onPress={() => setSendPatientId(p.id)}>
                  <Text style={[styles.chipText, sendPatientId === p.id && styles.chipTextActive]}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          <Text style={styles.sectionLabel}>Start from Template (optional)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {templates.map((t: any) => (
                <Pressable
                  key={t.id}
                  style={[styles.chip, sendTemplateId === t.id && styles.chipActive]}
                  onPress={() => { setSendTemplateId(t.id); setSendText(t.instructions); }}
                >
                  <Text style={[styles.chipText, sendTemplateId === t.id && styles.chipTextActive]}>{t.treatment_name || 'General'}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          <Text style={styles.sectionLabel}>Instructions</Text>
          <TextInput
            style={[styles.formInput, { height: 140, textAlignVertical: 'top', paddingTop: 12 }]}
            value={sendText}
            onChangeText={setSendText}
            multiline
            placeholder="Type care instructions to send via WhatsApp..."
            placeholderTextColor={Colors.textMuted}
          />

          {sendSuccess && (
            <View style={styles.successBox}>
              <Ionicons name="checkmark-circle" size={16} color={Colors.primary} />
              <Text style={styles.successText}>Sent via WhatsApp</Text>
            </View>
          )}

          <Pressable
            style={[styles.submitBtn, { backgroundColor: '#25D366' }, sendItem.isPending && { opacity: 0.6 }]}
            onPress={handleSend}
            disabled={sendItem.isPending}
          >
            {sendItem.isPending ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="logo-whatsapp" size={18} color="#fff" />
                <Text style={[styles.submitBtnText, { color: '#fff' }]}>Send via WhatsApp</Text>
              </>
            )}
          </Pressable>
        </ScrollView>
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setShowAdd(false)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>New Template</Text>
            <Pressable onPress={() => setShowAdd(false)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <View style={styles.formField}>
            <Text style={styles.formLabel}>Treatment Name</Text>
            <TextInput
              style={styles.formInput}
              value={form.treatment_name}
              onChangeText={v => setForm(p => ({ ...p, treatment_name: v }))}
              placeholder="e.g. Chemical Peel"
              placeholderTextColor={Colors.textMuted}
            />
          </View>
          <View style={styles.formField}>
            <Text style={styles.formLabel}>Instructions *</Text>
            <TextInput
              style={[styles.formInput, { height: 140, textAlignVertical: 'top', paddingTop: 12 }]}
              value={form.instructions}
              onChangeText={v => setForm(p => ({ ...p, instructions: v }))}
              multiline
              placeholder="Avoid sun exposure for 48 hours. Apply sunscreen..."
              placeholderTextColor={Colors.textMuted}
            />
          </View>
          {!!formError && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
              <Text style={styles.errorText}>{formError}</Text>
            </View>
          )}
          <Pressable style={[styles.submitBtn, insertItem.isPending && { opacity: 0.6 }]} onPress={handleAddTemplate} disabled={insertItem.isPending}>
            {insertItem.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Template</Text>}
          </Pressable>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Template"
        message="This template will be permanently removed."
        confirmLabel="Delete"
        destructive
        loading={deleteItem.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteItem.mutate(pendingDelete.id, {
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
  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginTop: 12, backgroundColor: Colors.card, borderRadius: 10, padding: 4, borderWidth: 1, borderColor: Colors.border },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  tabBtnActive: { backgroundColor: Colors.primary },
  tabText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.textSecondary },
  tabTextActive: { color: '#000' },
  addBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.primaryMuted, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.primary + '40', marginBottom: 4 },
  addBarText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.primary },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardBody: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  successBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Colors.primaryMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.primary + '40' },
  successText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.primary },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
});
