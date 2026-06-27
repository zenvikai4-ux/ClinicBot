import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useCampaigns, useInsertCampaign, useCancelCampaign } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Campaign Scheduler — Wellness clinic type screen, Clinic Admin only
// (spec 6.3: "campaign scheduling — plan WhatsApp campaigns ahead of
// time"). Distinct from the generic Patient Campaign modal under More
// (which sends immediately) — this schedules a future send. The actual
// send happens server-side: your backend's cron should poll `campaigns`
// for status='scheduled' AND send_at <= now(), broadcast to patients,
// then set status='sent' and sent_count.
// ─────────────────────────────────────────────────────────────────────────

const STATUS_META: Record<string, { label: string; color: string }> = {
  scheduled: { label: 'Scheduled', color: Colors.info },
  sent: { label: 'Sent', color: Colors.primary },
  cancelled: { label: 'Cancelled', color: Colors.textMuted },
  failed: { label: 'Failed', color: Colors.danger },
};

export default function CampaignSchedulerScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: campaigns = [], isLoading } = useCampaigns(clinicId);
  const insertCampaign = useInsertCampaign();
  const cancelCampaign = useCancelCampaign();

  const [showAdd, setShowAdd] = useState(false);
  const [message, setMessage] = useState('');
  const [sendDate, setSendDate] = useState('');
  const [sendTime, setSendTime] = useState('10:00');
  const [formError, setFormError] = useState('');
  const [pendingCancel, setPendingCancel] = useState<any>(null);

  const handleAdd = () => {
    setFormError('');
    if (!message.trim()) { setFormError('Message is required'); return; }
    if (!sendDate) { setFormError('Select a send date'); return; }
    const [hh, mm] = sendTime.split(':').map(Number);
    const sendAt = new Date(`${sendDate}T00:00:00`);
    sendAt.setHours(hh || 10, mm || 0);
    if (sendAt.getTime() < Date.now()) { setFormError('Send time must be in the future'); return; }

    insertCampaign.mutate({
      clinic_id: clinicId!,
      message: message.trim(),
      send_at: sendAt.toISOString(),
      created_by: user?.id,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        setMessage('');
        setSendDate('');
        setSendTime('10:00');
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Campaign Scheduler"
        subtitle={`${campaigns.length} campaigns`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={campaigns}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="megaphone-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No campaigns scheduled yet</Text>
              <Text style={styles.emptySub}>Tap + to plan a WhatsApp campaign ahead of time</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const meta = STATUS_META[item.status] ?? STATUS_META.scheduled;
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardDate}>{new Date(item.send_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
                  <View style={[styles.statusBadge, { backgroundColor: meta.color + '20', borderColor: meta.color + '50' }]}>
                    <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                  </View>
                </View>
                <Text style={styles.cardMessage} numberOfLines={3}>{item.message}</Text>
                {item.status === 'scheduled' && (
                  <Pressable style={styles.cancelBtn} onPress={() => setPendingCancel(item)}>
                    <Ionicons name="close-circle-outline" size={14} color={Colors.danger} />
                    <Text style={styles.cancelBtnText}>Cancel Campaign</Text>
                  </Pressable>
                )}
              </View>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setShowAdd(false)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Schedule Campaign</Text>
            <Pressable onPress={() => setShowAdd(false)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Message *</Text>
              <TextInput
                style={[styles.formInput, { height: 100, textAlignVertical: 'top', paddingTop: 12 }]}
                value={message}
                onChangeText={setMessage}
                multiline
                placeholder="Type your campaign message..."
                placeholderTextColor={Colors.textMuted}
              />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Send Date *</Text>
              <DatePicker value={sendDate} onChange={setSendDate} label="Select send date" />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Send Time (24hr)</Text>
              <TextInput style={styles.formInput} value={sendTime} onChangeText={setSendTime} placeholder="10:00" placeholderTextColor={Colors.textMuted} />
            </View>
            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertCampaign.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertCampaign.isPending}>
              {insertCampaign.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Schedule Campaign</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingCancel}
        title="Cancel Campaign"
        message="This scheduled campaign will not be sent."
        confirmLabel="Cancel Campaign"
        destructive
        loading={cancelCampaign.isPending}
        onConfirm={() => {
          if (!pendingCancel) return;
          cancelCampaign.mutate(pendingCancel.id, {
            onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingCancel(null); },
          });
        }}
        onCancel={() => setPendingCancel(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardDate: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.text, flex: 1 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  cardMessage: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
  cancelBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 8, backgroundColor: Colors.dangerMuted, borderWidth: 1, borderColor: Colors.danger + '30' },
  cancelBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.danger },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center', paddingHorizontal: 30 },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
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
