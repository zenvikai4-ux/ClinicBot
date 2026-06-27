import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, Modal,
  ActivityIndicator, TextInput, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  usePhysioEquipmentBays, useInsertPhysioEquipmentBay, useDeletePhysioEquipmentBay,
  usePhysioEquipmentBookings,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Equipment & Bay Allocation — Physio clinic type screen (spec 6.4:
// "assign specific equipment or physio bay to each appointment slot").
// Same pattern as Wellness's Rooms & Bays, kept as its own table/screen
// since physio bays and equipment are a distinct resource type.
// ─────────────────────────────────────────────────────────────────────────
function today(): string { return new Date().toISOString().split('T')[0]; }

export default function EquipmentBayScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const [dateStr, setDateStr] = useState(today());
  const { data: resources = [], isLoading } = usePhysioEquipmentBays(clinicId);
  const { data: bookings = [] } = usePhysioEquipmentBookings(clinicId, dateStr);
  const insertResource = useInsertPhysioEquipmentBay();
  const deleteResource = useDeletePhysioEquipmentBay();

  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'bay' | 'equipment'>('bay');
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const bookingsFor = (resourceId: string) => bookings.filter((b: any) => b.resource_id === resourceId);

  const handleAdd = () => {
    if (!newName.trim() || !clinicId) { Alert.alert('Enter a name'); return; }
    insertResource.mutate({ clinic_id: clinicId, name: newName.trim(), resource_type: newType }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setShowAdd(false); setNewName(''); },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Equipment & Bays"
        subtitle={`${resources.length} resources`}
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
          data={resources}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="grid-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No equipment or bays set up yet</Text>
              <Text style={styles.emptySub}>Tap + to add your first one</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const resBookings = bookingsFor(item.id);
            const isFree = resBookings.length === 0;
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Ionicons name={item.resource_type === 'bay' ? 'grid-outline' : 'barbell-outline'} size={16} color={Colors.textMuted} />
                  <Text style={styles.cardName}>{item.name}</Text>
                  <View style={[styles.typeBadge]}><Text style={styles.typeBadgeText}>{item.resource_type}</Text></View>
                  <Pressable onPress={() => setPendingDelete(item)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                  </Pressable>
                </View>
                <Text style={[styles.cardStatus, { color: isFree ? Colors.primary : Colors.warning }]}>
                  {isFree ? 'Free all day' : `${resBookings.length} booking${resBookings.length !== 1 ? 's' : ''}`}
                </Text>
                {resBookings.map((b: any) => (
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
            <Text style={styles.sheetTitle}>Add Equipment / Bay</Text>
            <TextInput style={styles.formInput} value={newName} onChangeText={setNewName} placeholder="Treatment Bay 1 / TENS Machine" placeholderTextColor={Colors.textMuted} autoFocus />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 16 }}>
              {(['bay', 'equipment'] as const).map(t => (
                <Pressable key={t} style={[styles.typeChip, newType === t && styles.typeChipActive]} onPress={() => setNewType(t)}>
                  <Text style={[styles.typeChipText, newType === t && styles.typeChipTextActive]}>{t === 'bay' ? 'Bay' : 'Equipment'}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={[styles.submitBtn, insertResource.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertResource.isPending}>
              {insertResource.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Add</Text>}
            </Pressable>
            <Pressable style={styles.cancelBtn} onPress={() => setShowAdd(false)}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Remove Resource"
        message={`Remove "${pendingDelete?.name}"?`}
        confirmLabel="Remove"
        destructive
        loading={deleteResource.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteResource.mutate(pendingDelete.id, { onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); } });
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
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text, flex: 1 },
  typeBadge: { backgroundColor: Colors.secondary, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  typeBadgeText: { fontFamily: 'Inter_500Medium', fontSize: 10, color: Colors.textMuted, textTransform: 'capitalize' },
  cardStatus: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  bookingTime: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginLeft: 26 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 4 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, color: Colors.text, marginBottom: 12 },
  formInput: { backgroundColor: Colors.background, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  typeChip: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border },
  typeChipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  typeChipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  typeChipTextActive: { color: Colors.primary },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  cancelBtn: { height: 46, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: Colors.textMuted },
});
