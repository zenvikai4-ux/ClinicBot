import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { ClinicTypeScreen } from '@/constants/clinicTypes';

// ─────────────────────────────────────────────────────────────────────────
// Placeholder shown for a clinic-type-specific screen slot that hasn't
// been built yet. This component should shrink to nothing as each clinic
// type's screens are implemented in Phase 3 — it exists so the tab
// layout has something correct and informative to render today, not a
// blank screen or crash, while build-out is still in progress.
// ─────────────────────────────────────────────────────────────────────────
export function ScreenComingSoon({ screen }: { screen: ClinicTypeScreen | null }) {
  if (!screen) {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Screen" />
        <View style={styles.empty}>
          <Ionicons name="apps-outline" size={40} color={Colors.textMuted} />
          <Text style={styles.emptyText}>No screen configured for this slot</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.container}>
      <ScreenHeader title={screen.label} />
      <View style={styles.empty}>
        <Ionicons name={screen.icon as any} size={40} color={Colors.textMuted} />
        <Text style={styles.emptyText}>{screen.label} is being built</Text>
        <Text style={styles.emptySub}>This clinic-type screen is part of the next build phase.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 40 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text, textAlign: 'center' },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center' },
});
