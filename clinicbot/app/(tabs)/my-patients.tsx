import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Pressable, FlatList,
  TextInput, ActivityIndicator, Modal, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useDoctorPatients, useVisitLogs, useInsertVisitLog } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// My Patients — Doctor's own assigned patients (spec Table 1: "Doctor:
// Own patients + clinic-type specific clinical screens — Today's queue,
// patient profile, visit notes, prescriptions + all type-specific
// screens"). This is the renamed/adapted GymApp `clients.tsx`, with the
// gym-specific session_time/morning-evening filter and broadcast-to-my-
// clients feature removed (those were gym/trainer-specific, not part of
// the clinic spec's Doctor role).
// ─────────────────────────────────────────────────────────────────────────
export default function MyPatientsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const { data: patients = [], isLoading } = useDoctorPatients(user?.clinic_id, user?.id);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [noteText, setNoteText] = useState('');

  const { data: visitLogs = [] } = useVisitLogs(user?.clinic_id, selected?.id);
  const insertVisitLog = useInsertVisitLog();

  const filtered = useMemo(() => {
    return patients.filter((p: any) => !search || p.name?.toLowerCase().includes(search.toLowerCase()));
  }, [patients, search]);

  const handleAddNote = () => {
    if (!noteText.trim() || !selected || !user?.clinic_id) return;
    insertVisitLog.mutate(
      { clinic_id: user.clinic_id, patient_id: selected.id, doctor_id: user.id, notes: noteText.trim() },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setNoteText('');
        },
        onError: (e: any) => Alert.alert('Failed to save note', e.message),
      }
    );
  };

  if (isLoading) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="My Patients" />
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      </View>
    );
  }

  if (patients.length === 0) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="My Patients" />
        <View style={styles.empty}>
          <Ionicons name="people-outline" size={48} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>No patients assigned</Text>
          <Text style={styles.emptySub}>Ask the clinic admin to assign patients to you</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="My Patients"
        subtitle={`${patients.length} patient${patients.length !== 1 ? 's' : ''} assigned`}
      />

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search your patients..."
          placeholderTextColor={Colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item: any) => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }: { item: any }) => (
          <Pressable style={styles.card} onPress={() => setSelected(item)}>
            <View style={styles.cardAvatar}>
              <Text style={styles.cardAvatarText}>{(item.name || 'P')[0].toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardName}>{item.name}</Text>
              <Text style={styles.cardPhone}>{item.phone}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
          </Pressable>
        )}
      />

      {/* Patient quick-view: visit history + add note */}
      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{selected?.name}</Text>
            <Pressable onPress={() => setSelected(null)}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {!!selected?.notes && (
              <View style={styles.noticeBox}>
                <Ionicons name="document-text-outline" size={14} color={Colors.info} />
                <Text style={styles.noticeText}>{selected.notes}</Text>
              </View>
            )}

            <Text style={styles.sectionLabel}>Add Visit Note</Text>
            <TextInput
              style={styles.noteInput}
              placeholder="Clinical notes for this visit..."
              placeholderTextColor={Colors.textMuted}
              value={noteText}
              onChangeText={setNoteText}
              multiline
            />
            <Pressable
              style={[styles.submitBtn, (insertVisitLog.isPending || !noteText.trim()) && { opacity: 0.6 }]}
              onPress={handleAddNote}
              disabled={insertVisitLog.isPending || !noteText.trim()}
            >
              {insertVisitLog.isPending
                ? <ActivityIndicator color="#000" />
                : <Text style={styles.submitBtnText}>Save Visit Note</Text>}
            </Pressable>

            <Text style={[styles.sectionLabel, { marginTop: 24 }]}>Visit History</Text>
            {visitLogs.length === 0 ? (
              <Text style={styles.emptySub}>No visits logged yet</Text>
            ) : (
              visitLogs.map((v: any) => (
                <View key={v.id} style={styles.visitRow}>
                  <Ionicons name="time-outline" size={14} color={Colors.textMuted} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.visitDate}>{new Date(v.visited_at).toLocaleString('en-IN')}</Text>
                    {!!v.notes && <Text style={styles.visitNotes}>{v.notes}</Text>}
                  </View>
                </View>
              ))
            )}
            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 10, marginBottom: 4, backgroundColor: Colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, height: 42 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border },
  cardAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.primaryMuted, alignItems: 'center', justifyContent: 'center' },
  cardAvatarText: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.primary },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPhone: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 40 },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center' },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text, flex: 1 },
  noticeBox: { flexDirection: 'row', gap: 8, backgroundColor: Colors.info + '10', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: Colors.info + '30', marginBottom: 16 },
  noticeText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.text, flex: 1, lineHeight: 18 },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  noteInput: { backgroundColor: Colors.card, borderRadius: 12, minHeight: 90, paddingHorizontal: 14, paddingTop: 12, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border, textAlignVertical: 'top', marginBottom: 12 },
  submitBtn: { height: 48, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#000' },
  visitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  visitDate: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text },
  visitNotes: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
});
