import React, { useState } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, Modal, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { usePatientPackageSummary } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// ─────────────────────────────────────────────────────────────────────────
// Session Tracker — Skin clinic type screen (spec 6.1: "tap patient to
// see all packages, sessions used and remaining"). This is the
// per-patient drill-down view, separate from the Treatment Package
// Board (which shows all packages across all patients at a glance).
// No new table — aggregates the existing treatment_packages data,
// grouped by patient (see usePatientPackageSummary).
// ─────────────────────────────────────────────────────────────────────────
export default function SessionTrackerScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data: summaries = [], isLoading } = usePatientPackageSummary(clinicId);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any>(null);

  const filtered = summaries.filter((s: any) => !search || s.patient?.name?.toLowerCase().includes(search.toLowerCase()));

  return (
    <View style={styles.container}>
      <ScreenHeader title="Session Tracker" subtitle={`${summaries.length} patients with packages`} />

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search patients..."
          placeholderTextColor={Colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item: any) => item.patient?.id ?? Math.random().toString()}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="person-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No patients with packages yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const totalRemaining = item.packages.reduce((s: number, p: any) => s + (p.total_sessions - p.sessions_used), 0);
            return (
              <Pressable style={styles.card} onPress={() => setSelected(item)}>
                <View style={styles.cardAvatar}>
                  <Text style={styles.cardAvatarText}>{(item.patient?.name || 'P')[0].toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardName}>{item.patient?.name}</Text>
                  <Text style={styles.cardMeta}>{item.packages.length} package{item.packages.length !== 1 ? 's' : ''}</Text>
                </View>
                <View style={[styles.remainingBadge, totalRemaining <= 2 && { backgroundColor: Colors.warning + '20', borderColor: Colors.warning + '50' }]}>
                  <Text style={[styles.remainingText, totalRemaining <= 2 && { color: Colors.warning }]}>{totalRemaining} left</Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={styles.modal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{selected?.patient?.name}</Text>
            <Pressable onPress={() => setSelected(null)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          {selected?.packages.map((pkg: any) => {
            const remaining = pkg.total_sessions - pkg.sessions_used;
            const progress = pkg.total_sessions ? pkg.sessions_used / pkg.total_sessions : 0;
            return (
              <View key={pkg.id} style={styles.pkgCard}>
                <View style={styles.cardTop}>
                  <Text style={styles.pkgName}>{pkg.package_name}</Text>
                  <Text style={styles.pkgRemaining}>{remaining} left</Text>
                </View>
                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${progress * 100}%` }]} />
                </View>
                <Text style={styles.cardMeta}>{pkg.sessions_used}/{pkg.total_sessions} sessions used</Text>
              </View>
            );
          })}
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
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  remainingBadge: { backgroundColor: Colors.secondary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: Colors.border },
  remainingText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textSecondary },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20, paddingTop: 60 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  pkgCard: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8, marginBottom: 10 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pkgName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  pkgRemaining: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary },
  progressBarBg: { height: 6, backgroundColor: Colors.secondary, borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: Colors.primary, borderRadius: 3 },
});
