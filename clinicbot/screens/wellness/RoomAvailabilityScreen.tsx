import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, Modal,
  ActivityIndicator, TextInput, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useRoomsBays, useInsertRoom, useDeleteRoom, useRoomBookings } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Rooms & Bays — Wellness clinic type screen (spec 6.3: "room/bay
// availability — which treatment rooms are free when"). Simple
// inventory + a same-day booking count, rather than a full calendar
// grid (keeps this screen scannable on mobile, matching the spec's
// framing of a quick front-desk reference tool, not a scheduling engine
// — appointments.tsx already handles the actual scheduling).
// ─────────────────────────────────────────────────────────────────────────
function today(): string { return new Date().toISOString().split('T')[0]; }

export default function RoomAvailabilityScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const [dateStr, setDateStr] = useState(today());
  const { data: rooms = [], isLoading } = useRoomsBays(clinicId);
  const { data: bookings = [] } = useRoomBookings(clinicId, dateStr);
  const insertRoom = useInsertRoom();
  const deleteRoom = useDeleteRoom();

  const [showAdd, setShowAdd] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const bookingsFor = (roomId: string) => bookings.filter((b: any) => b.room_id === roomId);

  const handleAdd = () => {
    if (!roomName.trim()) { Alert.alert('Enter a room name'); return; }
    insertRoom.mutate({ clinic_id: clinicId!, name: roomName.trim() }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setShowAdd(false); setRoomName(''); },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Rooms & Bays"
        subtitle={`${rooms.length} rooms`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      <View style={styles.dateRow}>
        <DatePicker value={dateStr} onChange={setDateStr} />
        {dateStr !== today() && (
          <Pressable style={styles.todayBtn} onPress={() => setDateStr(today())}>
            <Text style={styles.todayBtnText}>Today</Text>
          </Pressable>
        )}
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={rooms}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="grid-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No rooms set up yet</Text>
              <Text style={styles.emptySub}>Tap + to add your first treatment room</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const roomBookings = bookingsFor(item.id);
            const isFree = roomBookings.length === 0;
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={[styles.statusDot, { backgroundColor: isFree ? Colors.primary : Colors.warning }]} />
                  <Text style={styles.cardName}>{item.name}</Text>
                  <Pressable onPress={() => setPendingDelete(item)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                  </Pressable>
                </View>
                <Text style={[styles.cardStatus, { color: isFree ? Colors.primary : Colors.warning }]}>
                  {isFree ? 'Free all day' : `${roomBookings.length} booking${roomBookings.length !== 1 ? 's' : ''}`}
                </Text>
                {roomBookings.map((b: any) => (
                  <Text key={b.id} style={styles.bookingTime}>{b.start_time} – {b.end_time}</Text>
                ))}
              </View>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" transparent onRequestClose={() => setShowAdd(false)}>
        <View style={styles.overlay}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
            <Text style={styles.sheetTitle}>Add Room / Bay</Text>
            <TextInput
              style={styles.formInput}
              value={roomName}
              onChangeText={setRoomName}
              placeholder="Treatment Room 1"
              placeholderTextColor={Colors.textMuted}
              autoFocus
            />
            <Pressable style={[styles.submitBtn, insertRoom.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertRoom.isPending}>
              {insertRoom.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Add Room</Text>}
            </Pressable>
            <Pressable style={styles.cancelBtn} onPress={() => setShowAdd(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Remove Room"
        message={`Remove "${pendingDelete?.name}"? Existing bookings for this room will remain but lose their room link.`}
        confirmLabel="Remove"
        destructive
        loading={deleteRoom.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteRoom.mutate(pendingDelete.id, {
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
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  todayBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.primaryMuted, borderWidth: 1, borderColor: Colors.primary + '40' },
  todayBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text, flex: 1 },
  cardStatus: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  bookingTime: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginLeft: 19 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text },
  formInput: { backgroundColor: Colors.background, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  cancelBtn: { height: 46, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted },
});
