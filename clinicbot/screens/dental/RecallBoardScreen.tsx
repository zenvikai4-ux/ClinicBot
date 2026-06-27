import React, { useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useRecallSchedule, useSendWhatsAppMessage } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Recall Board — Dental clinic type screen (spec 6.2: "recall board —
// patients due for their 6-month checkup"). Reads recall_schedule rows
// (populated when a doctor logs a visit with recall tracking — that
// write path lives wherever visit completion happens; this screen is the
// read/action surface: see who's due, send a WhatsApp recall reminder).
// ─────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────
// Recall Board — Dental clinic type screen (spec 6.2: "all patients due
// for recall this month and next month in one view"). Grouped by
// calendar month rather than a day-count threshold, matching the spec's
// exact framing. Overdue (past due date, not yet recalled) is kept as
// an additional group since it's clearly still useful to surface, even
// though the spec only explicitly asks for this/next month.
// ─────────────────────────────────────────────────────────────────────────

function isInMonth(dateStr: string, monthOffset: number) {
  const target = new Date();
  target.setMonth(target.getMonth() + monthOffset);
  const d = new Date(dateStr);
  return d.getFullYear() === target.getFullYear() && d.getMonth() === target.getMonth();
}

function isOverdue(dateStr: string) {
  return new Date(dateStr).getTime() < Date.now() && !isInMonth(dateStr, 0);
}

function monthLabel(offset: number) {
  const d = new Date();
  d.setMonth(d.getMonth() + offset);
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

export default function RecallBoardScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data: schedule = [], isLoading } = useRecallSchedule(clinicId);
  const sendWA = useSendWhatsAppMessage();

  const grouped = useMemo(() => {
    const overdue: any[] = [];
    const thisMonth: any[] = [];
    const nextMonth: any[] = [];
    schedule.forEach((s: any) => {
      if (!s.next_recall_date) return;
      if (isOverdue(s.next_recall_date)) overdue.push(s);
      else if (isInMonth(s.next_recall_date, 0)) thisMonth.push(s);
      else if (isInMonth(s.next_recall_date, 1)) nextMonth.push(s);
    });
    return { overdue, thisMonth, nextMonth };
  }, [schedule]);

  const handleSendReminder = (entry: any) => {
    if (!entry.patient?.phone || !clinicId) { Alert.alert('No phone number on file'); return; }
    const message = `Hi ${entry.patient.name}, it's time for your 6-month dental checkup! Please call us or reply to this message to schedule your visit.`;
    sendWA.mutate({ phone: entry.patient.phone, message, clinicId }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); Alert.alert('Sent', 'Recall reminder sent via WhatsApp'); },
      onError: (e: any) => Alert.alert('Failed', e.message),
    });
  };

  const renderGroup = (title: string, items: any[], color: string) => {
    if (items.length === 0) return null;
    return (
      <View style={styles.group} key={title}>
        <View style={styles.groupHeader}>
          <View style={[styles.groupDot, { backgroundColor: color }]} />
          <Text style={styles.groupTitle}>{title}</Text>
          <Text style={styles.groupCount}>{items.length}</Text>
        </View>
        {items.map((entry: any) => (
          <View key={entry.id} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardName}>{entry.patient?.name}</Text>
              <Text style={styles.cardMeta}>Next recall: {entry.next_recall_date}</Text>
            </View>
            <Pressable style={styles.sendBtn} onPress={() => handleSendReminder(entry)} disabled={sendWA.isPending}>
              <Ionicons name="logo-whatsapp" size={16} color="#25D366" />
            </Pressable>
          </View>
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Recall Board" subtitle={`${schedule.length} patients tracked`} />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={[1]}
          keyExtractor={() => 'recall'}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 16 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="calendar-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No patients in recall tracking yet</Text>
            </View>
          }
          renderItem={() => (
            <View style={{ gap: 16 }}>
              {schedule.length === 0 ? (
                <View style={styles.empty}>
                  <Ionicons name="calendar-outline" size={40} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>No patients in recall tracking yet</Text>
                </View>
              ) : (
                <>
                  {renderGroup('Overdue', grouped.overdue, Colors.danger)}
                  {renderGroup(monthLabel(0), grouped.thisMonth, Colors.warning)}
                  {renderGroup(monthLabel(1), grouped.nextMonth, Colors.info)}
                </>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  group: { gap: 8 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupDot: { width: 8, height: 8, borderRadius: 4 },
  groupTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text, flex: 1 },
  groupCount: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.textMuted },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: Colors.border },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#25D36615', alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text, textAlign: 'center' },
});
