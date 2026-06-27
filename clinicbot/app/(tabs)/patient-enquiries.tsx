import React, { useState, useMemo, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Pressable, TextInput,
  FlatList, Modal, ActivityIndicator, KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  usePatientEnquiries, useInsertPatientEnquiry, useUpdatePatientEnquiry, useDeletePatientEnquiry,
  useInsertActivity, useEnquiryConversations,
  useInsertEnquiryConversation, useSendWhatsAppMessage,
} from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Patient Enquiries — core screen, Clinic Admin (spec: "Lead pipeline —
// capture, score, and follow up on new patient enquiries" is listed under
// Core Features for ALL clinic types, with no module gate — unlike
// GymApp, where this was gated behind a "WhatsApp lead management"
// module). This is the renamed/adapted GymApp `leads.tsx`.
// ─────────────────────────────────────────────────────────────────────────

type EnquiryStatus =
  | 'new' | 'ai_chatting' | 'interested' | 'handoff'
  | 'visit_scheduled' | 'visited' | 'converted' | 'lost';

const STATUS_ORDER: EnquiryStatus[] = [
  'new', 'ai_chatting', 'interested', 'handoff',
  'visit_scheduled', 'visited', 'converted', 'lost',
];

const STATUS_LABELS: Record<EnquiryStatus, string> = {
  new: 'New',
  ai_chatting: 'AI Chatting',
  interested: 'Interested',
  handoff: 'Handoff',
  visit_scheduled: 'Visit Scheduled',
  visited: 'Visited',
  converted: 'Converted',
  lost: 'Lost',
};

const STATUS_COLORS: Record<EnquiryStatus, string> = {
  new: Colors.textMuted,
  ai_chatting: Colors.info,
  interested: Colors.warning,
  handoff: '#E1306C',
  visit_scheduled: Colors.purple,
  visited: Colors.primary,
  converted: '#22C55E',
  lost: Colors.danger,
};

const MANUAL_STAGES: EnquiryStatus[] = ['handoff', 'visit_scheduled', 'visited', 'converted', 'lost'];

const SOURCE_ICONS: Record<string, string> = {
  whatsapp: 'logo-whatsapp',
  instagram: 'logo-instagram',
  website: 'globe-outline',
  missed_call: 'call-outline',
  manual: 'person-add-outline',
};

// ── Enquiry Detail Modal ────────────────────────────────────────────────
function EnquiryDetailModal({
  enquiry, onClose, onUpdateStatus, onDelete,
}: {
  enquiry: any;
  onClose: () => void;
  onUpdateStatus: (status: EnquiryStatus) => void;
  onDelete: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { data: conversations = [], isLoading: loadingConvos } = useEnquiryConversations(enquiry?.id);
  const insertConvo = useInsertEnquiryConversation();
  const sendWA = useSendWhatsAppMessage();
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const canReply = enquiry && !['new', 'ai_chatting'].includes(enquiry.status);

  const handleSend = async () => {
    if (!replyText.trim() || !enquiry) return;
    setSending(true);
    try {
      await sendWA.mutateAsync({ phone: enquiry.phone, message: replyText.trim(), clinicId: enquiry.clinic_id });
      await insertConvo.mutateAsync({ enquiry_id: enquiry.id, clinic_id: enquiry.clinic_id, role: 'owner', message: replyText.trim() });
      await supabase.from('patient_enquiries').update({ owner_last_replied_at: new Date().toISOString() }).eq('id', enquiry.id);
      setReplyText('');
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300);
    } catch (e: any) {
      Alert.alert('Failed to send', e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={!!enquiry} animationType="slide" presentationStyle="formSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[detailStyles.container, { paddingTop: insets.top + 8 }]}>
          <View style={detailStyles.header}>
            <Pressable onPress={onClose} style={detailStyles.closeBtn}>
              <Ionicons name="chevron-down" size={22} color={Colors.text} />
            </Pressable>
            <Text style={detailStyles.headerTitle}>{enquiry?.name}</Text>
            <Pressable onPress={onDelete} style={detailStyles.deleteBtn}>
              <Ionicons name="trash-outline" size={18} color={Colors.danger} />
            </Pressable>
          </View>

          <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: canReply ? 80 : 40 }}>

            {enquiry?.status === 'handoff' && (
              <View style={detailStyles.handoffAlert}>
                <Ionicons name="alert-circle" size={18} color="#E1306C" />
                <Text style={detailStyles.handoffText}>
                  AI has handed off this enquiry — they're ready to speak with staff. Reply below!
                </Text>
              </View>
            )}

            {['new', 'ai_chatting'].includes(enquiry?.status) && (
              <View style={{ backgroundColor: Colors.info + '15', borderRadius: 10, padding: 12, flexDirection: 'row', gap: 8, alignItems: 'center', borderWidth: 1, borderColor: Colors.info + '30' }}>
                <Ionicons name="eye-outline" size={16} color={Colors.info} />
                <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, flex: 1 }}>AI is handling this conversation. You can observe below.</Text>
              </View>
            )}

            <View style={detailStyles.card}>
              {[
                { icon: SOURCE_ICONS[enquiry?.source] || 'person-outline', label: 'Source', value: enquiry?.source?.replace('_', ' '), color: enquiry?.source === 'whatsapp' ? '#25D366' : enquiry?.source === 'instagram' ? '#E1306C' : Colors.textMuted },
                { icon: 'call-outline', label: 'Phone', value: enquiry?.phone, color: Colors.textMuted },
                enquiry?.goal && { icon: 'medical-outline', label: 'Interested In', value: enquiry.goal, color: Colors.textMuted },
              ].filter(Boolean).map((item: any, i) => (
                <View key={i}>
                  {i > 0 && <View style={detailStyles.divider} />}
                  <View style={detailStyles.infoRow}>
                    <Ionicons name={item.icon as any} size={15} color={item.color} />
                    <Text style={detailStyles.infoLabel}>{item.label}</Text>
                    <Text style={detailStyles.infoValue}>{item.value}</Text>
                  </View>
                </View>
              ))}
            </View>

            <View style={detailStyles.card}>
              <Text style={detailStyles.sectionTitle}>Stage</Text>
              <View style={[detailStyles.stagePill, { backgroundColor: STATUS_COLORS[enquiry?.status as EnquiryStatus] + '20' }]}>
                <Text style={[detailStyles.stagePillText, { color: STATUS_COLORS[enquiry?.status as EnquiryStatus] }]}>
                  {STATUS_LABELS[enquiry?.status as EnquiryStatus]}
                </Text>
              </View>
              <Text style={detailStyles.stageHint}>
                {MANUAL_STAGES.includes(enquiry?.status) ? '👤 Managed by staff.' : '🤖 Managed by AI.'}
              </Text>
            </View>

            {MANUAL_STAGES.includes(enquiry?.status) && (
              <View style={detailStyles.card}>
                <Text style={detailStyles.sectionTitle}>Move to Stage</Text>
                <View style={detailStyles.stageButtons}>
                  {MANUAL_STAGES.map(s => (
                    <Pressable key={s} style={[detailStyles.stageBtn, enquiry?.status === s && { backgroundColor: STATUS_COLORS[s] + '20', borderColor: STATUS_COLORS[s] }]} onPress={() => { if (enquiry?.status !== s) onUpdateStatus(s); }}>
                      <Text style={[detailStyles.stageBtnText, enquiry?.status === s && { color: STATUS_COLORS[s], fontFamily: 'Inter_600SemiBold' }]}>{STATUS_LABELS[s]}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            <View style={detailStyles.card}>
              <Text style={detailStyles.sectionTitle}>{canReply ? 'Conversation' : 'AI Conversation'}</Text>
              {loadingConvos ? <ActivityIndicator color={Colors.primary} /> : conversations.length === 0 ? (
                <Text style={detailStyles.emptyConvo}>No messages yet.</Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {conversations.map((msg: any) => (
                    <View key={msg.id} style={[detailStyles.bubble,
                      msg.role === 'ai' ? detailStyles.bubbleAI
                      : msg.role === 'owner' ? { backgroundColor: '#25D36620', alignSelf: 'flex-end' as const, borderBottomRightRadius: 4 }
                      : detailStyles.bubbleLead,
                    ]}>
                      <Text style={detailStyles.bubbleRole}>{msg.role === 'ai' ? '🤖 AI' : msg.role === 'owner' ? '👤 Staff' : '💬 Patient'}</Text>
                      <Text style={detailStyles.bubbleText}>{msg.message}</Text>
                      <Text style={detailStyles.bubbleTime}>{new Date(msg.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

          </ScrollView>

          {canReply && (
            <View style={{ flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.background }}>
              <TextInput
                style={{ flex: 1, backgroundColor: Colors.card, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text, borderWidth: 1, borderColor: Colors.border, maxHeight: 100 }}
                placeholder="Type a message..."
                placeholderTextColor={Colors.textMuted}
                value={replyText}
                onChangeText={setReplyText}
                multiline
              />
              <Pressable
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: !replyText.trim() || sending ? Colors.border : Colors.primary, alignItems: 'center', justifyContent: 'center' }}
                onPress={handleSend}
                disabled={!replyText.trim() || sending}
              >
                {sending ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="send" size={18} color="#fff" />}
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────
export default function PatientEnquiriesScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const { data: enquiries = [], isLoading } = usePatientEnquiries(user?.clinic_id);
  const insertEnquiry = useInsertPatientEnquiry();
  const updateEnquiry = useUpdatePatientEnquiry();
  const deleteEnquiry = useDeletePatientEnquiry();
  const insertActivity = useInsertActivity();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<EnquiryStatus | 'all'>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', source: 'manual', goal: '' });
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [selectedEnquiry, setSelectedEnquiry] = useState<any>(null);

  const filtered = useMemo(() => {
    return enquiries.filter((l: any) => {
      if (filter !== 'all' && l.status !== filter) return false;
      if (search && !l.name.toLowerCase().includes(search.toLowerCase()) &&
        !l.phone?.includes(search)) return false;
      return true;
    });
  }, [enquiries, filter, search]);

  const pipelineCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    STATUS_ORDER.forEach(s => { counts[s] = enquiries.filter((l: any) => l.status === s).length; });
    return counts;
  }, [enquiries]);

  const handoffCount = pipelineCounts['handoff'] || 0;

  const handleUpdateStatus = (status: EnquiryStatus) => {
    if (!selectedEnquiry) return;
    updateEnquiry.mutate({ id: selectedEnquiry.id, status }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setSelectedEnquiry((l: any) => ({ ...l, status }));
        insertActivity.mutate({
          clinic_id: user?.clinic_id || null,
          actor_name: user?.name || 'Admin',
          action: 'Enquiry stage updated',
          details: `${selectedEnquiry.name} → ${STATUS_LABELS[status]}`,
        });
      },
    });
  };

  const handleAdd = () => {
    setFormError('');
    if (!form.name || !form.phone) { setFormError('Name and phone are required'); return; }

    insertEnquiry.mutate({
      name: form.name, phone: form.phone,
      source: form.source, goal: form.goal,
      clinic_id: user?.clinic_id || null,
      status: 'new',
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        setForm({ name: '', phone: '', source: 'manual', goal: '' });
        insertActivity.mutate({
          clinic_id: user?.clinic_id || null,
          actor_name: user?.name || 'Admin',
          action: 'Added new enquiry',
          details: form.name,
        });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Patient Enquiries"
        subtitle={`${enquiries.length} total`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {handoffCount > 0 && (
        <View style={styles.handoffBanner}>
          <Ionicons name="alert-circle" size={16} color="#E1306C" />
          <Text style={styles.handoffBannerText}>{handoffCount} enquiry{handoffCount !== 1 ? 'ies' : ''} waiting for your reply</Text>
        </View>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pipelineRow} contentContainerStyle={styles.pipelineContent}>
        {(['all', ...STATUS_ORDER] as const).map(s => (
          <Pressable
            key={s}
            style={styles.pipelineChip}
            onPress={() => { setFilter(s as any); Haptics.selectionAsync(); }}
          >
            {s === 'handoff' && pipelineCounts.handoff > 0 && <View style={styles.handoffDot} />}
            <Text style={[styles.pipelineCount, { color: s === 'all' ? Colors.text : STATUS_COLORS[s as EnquiryStatus] }]}>
              {s === 'all' ? enquiries.length : pipelineCounts[s] || 0}
            </Text>
            <Text style={styles.pipelineLabel}>{s === 'all' ? 'All' : STATUS_LABELS[s as EnquiryStatus]}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search enquiries..."
          placeholderTextColor={Colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
        {filter !== 'all' && (
          <Pressable style={styles.clearFilter} onPress={() => setFilter('all')}>
            <Text style={styles.clearFilterText}>Clear filter</Text>
          </Pressable>
        )}
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="person-add-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No enquiries found</Text>
              <Text style={styles.emptySub}>Tap + to add one manually</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <Pressable
              style={[styles.leadCard, item.status === 'handoff' && styles.leadCardHandoff]}
              onPress={() => setSelectedEnquiry(item)}
            >
              <View style={styles.leadTop}>
                <View style={[styles.leadAvatar, { backgroundColor: STATUS_COLORS[item.status as EnquiryStatus] + '20' }]}>
                  <Text style={[styles.leadAvatarText, { color: STATUS_COLORS[item.status as EnquiryStatus] }]}>{(item.name || 'P')[0].toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.leadName}>{item.name}</Text>
                  <View style={styles.leadMeta}>
                    <Ionicons name={(SOURCE_ICONS[item.source] || 'person-outline') as any} size={11} color={Colors.textMuted} />
                    <Text style={styles.leadPhone}>{item.phone}</Text>
                  </View>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: STATUS_COLORS[item.status as EnquiryStatus] + '20', borderColor: STATUS_COLORS[item.status as EnquiryStatus] + '50' }]}>
                  <Text style={[styles.statusBadgeText, { color: STATUS_COLORS[item.status as EnquiryStatus] }]}>{STATUS_LABELS[item.status as EnquiryStatus]}</Text>
                </View>
              </View>
              {!!item.goal && <Text style={styles.leadGoal}>Interested in: {item.goal}</Text>}
              <View style={styles.leadFooter}>
                <Text style={styles.leadTime}>{new Date(item.created_at).toLocaleDateString('en-IN')}</Text>
                {item.status === 'handoff' ? (
                  <View style={styles.handoffTag}>
                    <Ionicons name="alert-circle" size={11} color="#E1306C" />
                    <Text style={styles.handoffTagText}>Needs reply</Text>
                  </View>
                ) : MANUAL_STAGES.includes(item.status) ? (
                  <View style={styles.manualTag}>
                    <Text style={styles.manualTagText}>Staff managed</Text>
                  </View>
                ) : (
                  <View style={styles.aiTag}>
                    <Ionicons name="sparkles-outline" size={11} color={Colors.info} />
                    <Text style={styles.aiTagText}>AI managed</Text>
                  </View>
                )}
              </View>
            </Pressable>
          )}
        />
      )}

      {/* Add Enquiry Modal */}
      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setShowAdd(false)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add Enquiry</Text>
            <Pressable onPress={() => setShowAdd(false)}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {[
              { key: 'name', label: 'Full Name *', placeholder: 'Anita Rao', keyboard: 'default' },
              { key: 'phone', label: 'Phone *', placeholder: '+91 98765 43210', keyboard: 'phone-pad' },
              { key: 'goal', label: 'Interested In', placeholder: 'e.g. Laser treatment', keyboard: 'default' },
            ].map(f => (
              <View key={f.key} style={styles.formField}>
                <Text style={styles.formLabel}>{f.label}</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder={f.placeholder}
                  placeholderTextColor={Colors.textMuted}
                  value={(form as any)[f.key]}
                  onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                  keyboardType={f.keyboard as any}
                />
              </View>
            ))}
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Source</Text>
              <View style={styles.sourceRow}>
                {Object.keys(SOURCE_ICONS).map(s => (
                  <Pressable
                    key={s}
                    style={[styles.sourceChip, form.source === s && styles.sourceChipActive]}
                    onPress={() => setForm(p => ({ ...p, source: s }))}
                  >
                    <Ionicons name={SOURCE_ICONS[s] as any} size={14} color={form.source === s ? Colors.primary : Colors.textSecondary} />
                    <Text style={[styles.sourceChipText, form.source === s && { color: Colors.primary }]}>{s.replace('_', ' ')}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={styles.infoBox}>
              <Ionicons name="flash-outline" size={14} color={Colors.info} />
              <Text style={styles.infoBoxText}>Manually added enquiries start at "New". WhatsApp/Instagram enquiries are auto-captured and AI-managed through the pipeline.</Text>
            </View>
            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertEnquiry.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertEnquiry.isPending}>
              {insertEnquiry.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Add Enquiry</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      {selectedEnquiry && (
        <EnquiryDetailModal
          enquiry={selectedEnquiry}
          onClose={() => setSelectedEnquiry(null)}
          onUpdateStatus={handleUpdateStatus}
          onDelete={() => { setPendingDelete(selectedEnquiry); setSelectedEnquiry(null); }}
        />
      )}

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Enquiry"
        message={`Remove ${pendingDelete?.name} from the pipeline?`}
        confirmLabel="Delete"
        destructive
        loading={deleteEnquiry.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteEnquiry.mutate(pendingDelete.id, {
            onSuccess: () => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              insertActivity.mutate({ clinic_id: user?.clinic_id || null, actor_name: user?.name || 'Admin', action: 'Deleted enquiry', details: pendingDelete.name });
              setPendingDelete(null);
            },
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  handoffBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, backgroundColor: '#E1306C' + '15', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E1306C' + '30' },
  handoffBannerText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: '#E1306C', flex: 1 },
  pipelineRow: { flexGrow: 0, marginTop: 10 },
  pipelineContent: { paddingHorizontal: 16, gap: 8, paddingBottom: 4 },
  pipelineChip: { alignItems: 'center', backgroundColor: Colors.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: Colors.border, minWidth: 70, position: 'relative' },
  pipelineCount: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  pipelineLabel: { fontFamily: 'Inter_400Regular', fontSize: 9, color: Colors.textMuted, marginTop: 2, textAlign: 'center' },
  handoffDot: { position: 'absolute', top: 6, right: 6, width: 7, height: 7, borderRadius: 4, backgroundColor: '#E1306C' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, marginBottom: 4, backgroundColor: Colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, height: 42 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text },
  clearFilter: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: Colors.primaryMuted },
  clearFilterText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.primary },
  leadCard: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  leadCardHandoff: { borderColor: '#E1306C50', backgroundColor: '#E1306C08' },
  leadTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  leadAvatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  leadAvatarText: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  leadName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  leadMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  leadPhone: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  statusBadgeText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  leadGoal: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  leadFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 8 },
  leadTime: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted, flex: 1 },
  handoffTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E1306C15', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  handoffTagText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: '#E1306C' },
  manualTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.secondary, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  manualTagText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.textMuted },
  aiTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.info + '15', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  aiTagText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: Colors.info },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 10 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  formField: { gap: 6, marginBottom: 16 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  sourceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sourceChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  sourceChipActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  sourceChipText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'capitalize' },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 12, backgroundColor: Colors.info + '10', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.info + '30' },
  infoBoxText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, flex: 1, lineHeight: 17 },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
});

const detailStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  closeBtn: { padding: 4, marginRight: 8 },
  headerTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text, flex: 1 },
  deleteBtn: { padding: 4 },
  handoffAlert: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#E1306C15', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#E1306C40' },
  handoffText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: '#E1306C', flex: 1, lineHeight: 18 },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 4 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  infoLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textMuted, width: 80 },
  infoValue: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, flex: 1 },
  divider: { height: 1, backgroundColor: Colors.border },
  stagePill: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, marginBottom: 6 },
  stagePillText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  stageHint: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted },
  stageButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stageBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.background },
  stageBtnText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textSecondary },
  emptyConvo: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center', paddingVertical: 12 },
  bubble: { borderRadius: 12, padding: 10, maxWidth: '85%', gap: 4 },
  bubbleAI: { backgroundColor: Colors.info + '15', alignSelf: 'flex-start' },
  bubbleLead: { backgroundColor: Colors.primaryMuted, alignSelf: 'flex-end' },
  bubbleRole: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: Colors.textMuted },
  bubbleText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, lineHeight: 18 },
  bubbleTime: { fontFamily: 'Inter_400Regular', fontSize: 10, color: Colors.textMuted, alignSelf: 'flex-end' },
});
