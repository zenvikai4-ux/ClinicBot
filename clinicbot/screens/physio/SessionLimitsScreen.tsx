import React, { useMemo } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { usePhysioSessionAlerts } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// ─────────────────────────────────────────────────────────────────────────
// Session Limit Tracker — Physio clinic type screen (spec 6.4: "set
// session cap per plan, track count, alert staff at 80% and 100%").
// Reuses Skin's `treatment_packages` table for the session cap/count
// (same shape applies directly); this screen adds the explicit 80%/100%
// threshold framing the spec asks for, replacing an earlier version that
// only grouped by raw remaining-session count.
// ─────────────────────────────────────────────────────────────────────────
export default function SessionLimitsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data: packages = [], isLoading } = usePhysioSessionAlerts(clinicId);

  const sorted = useMemo(() => [...packages].sort((a: any, b: any) => b.percentUsed - a.percentUsed), [packages]);

  const full = sorted.filter((p: any) => p.alertLevel === 'full');
  const warning = sorted.filter((p: any) => p.alertLevel === 'warning');
  const ok = sorted.filter((p: any) => p.alertLevel === 'ok');

  const renderSection = (title: string, items: any[], color: string, icon: string) => {
    if (items.length === 0) return null;
    return (
      <View style={styles.section} key={title}>
        <View style={styles.sectionHeader}>
          <Ionicons name={icon as any} size={16} color={color} />
          <Text style={[styles.sectionTitle, { color }]}>{title}</Text>
          <Text style={styles.sectionCount}>{items.length}</Text>
        </View>
        {items.map((p: any) => (
          <View key={p.id} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardName}>{p.patient?.name}</Text>
              <Text style={styles.cardPackage}>{p.package_name}</Text>
              <View style={styles.progressBarBg}>
                <View style={[styles.progressBarFill, { width: `${Math.min(100, p.percentUsed * 100)}%`, backgroundColor: color }]} />
              </View>
            </View>
            <View style={[styles.remainingBadge, { backgroundColor: color + '20', borderColor: color + '50' }]}>
              <Text style={[styles.remainingText, { color }]}>{Math.round(p.percentUsed * 100)}%</Text>
            </View>
          </View>
        ))}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="Session Limits" subtitle={`${packages.length} plans tracked`} />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={[1]}
          keyExtractor={() => 'limits'}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 16 }}
          renderItem={() => (
            <View style={{ gap: 20 }}>
              {packages.length === 0 ? (
                <View style={styles.empty}>
                  <Ionicons name="speedometer-outline" size={40} color={Colors.textMuted} />
                  <Text style={styles.emptyText}>No session plans yet</Text>
                </View>
              ) : (
                <>
                  {renderSection('100% — Limit Reached', full, Colors.danger, 'alert-circle')}
                  {renderSection('80%+ — Approaching Limit', warning, Colors.warning, 'warning-outline')}
                  {renderSection('Within Limit', ok, Colors.primary, 'checkmark-circle-outline')}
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
  section: { gap: 8 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, flex: 1 },
  sectionCount: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.textMuted },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: Colors.border },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  cardPackage: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2, marginBottom: 6 },
  progressBarBg: { height: 5, backgroundColor: Colors.secondary, borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: 3 },
  remainingBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1 },
  remainingText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
});
