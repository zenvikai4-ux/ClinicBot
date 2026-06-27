import React from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useExpiryAlerts, useSendWhatsAppMessage } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Expiry Alerts Dashboard — Wellness clinic type screen (spec 6.3: "all
// memberships and packages expiring in next 7, 14, or 30 days"). Three
// distinct buckets exactly as the spec specifies, plus an Expired group
// for packages already past their date and not yet renewed/closed out.
// ─────────────────────────────────────────────────────────────────────────
export default function ExpiryAlertsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data, isLoading } = useExpiryAlerts(clinicId);
  const sendWA = useSendWhatsAppMessage();

  const handleRemind = (pkg: any) => {
    if (!pkg.patient?.phone || !clinicId) { Alert.alert('No phone number on file'); return; }
    const message = `Hi ${pkg.patient.name}, your package "${pkg.package_name}" expires on ${pkg.expires_at}. You have ${pkg.total_sessions - pkg.sessions_used} session(s) remaining — book now to use them before they expire!`;
    sendWA.mutate({ phone: pkg.patient.phone, message, clinicId }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); Alert.alert('Sent', 'Reminder sent via WhatsApp'); },
      onError: (e: any) => Alert.alert('Failed', e.message),
    });
  };

  const renderGroup = (title: string, items: any[], color: string, icon: string) => {
    if (!items?.length) return null;
    return (
      <View style={styles.group} key={title}>
        <View style={styles.groupHeader}>
          <Ionicons name={icon as any} size={16} color={color} />
          <Text style={[styles.groupTitle, { color }]}>{title}</Text>
          <Text style={styles.groupCount}>{items.length}</Text>
        </View>
        {items.map((pkg: any) => (
          <View key={pkg.id} style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardName}>{pkg.patient?.name}</Text>
              <Text style={styles.cardMeta}>{pkg.package_name} · expires {pkg.expires_at}</Text>
              <Text style={styles.cardMeta}>{pkg.total_sessions - pkg.sessions_used} session(s) left</Text>
            </View>
            <Pressable style={styles.sendBtn} onPress={() => handleRemind(pkg)} disabled={sendWA.isPending}>
              <Ionicons name="logo-whatsapp" size={16} color="#25D366" />
            </Pressable>
          </View>
        ))}
      </View>
    );
  };

  const totalAlerts = (data?.expired.length ?? 0) + (data?.within7.length ?? 0) + (data?.within14.length ?? 0) + (data?.within30.length ?? 0);

  return (
    <View style={styles.container}>
      <ScreenHeader title="Expiry Alerts" subtitle={`${totalAlerts} packages need attention`} />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={[1]}
          keyExtractor={() => 'alerts'}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 18 }}
          renderItem={() => (
            <View style={{ gap: 18 }}>
              {totalAlerts === 0 ? (
                <View style={styles.empty}>
                  <Ionicons name="checkmark-circle-outline" size={40} color={Colors.primary} />
                  <Text style={styles.emptyText}>No packages expiring soon</Text>
                </View>
              ) : (
                <>
                  {renderGroup('Already Expired', data?.expired ?? [], Colors.danger, 'alert-circle')}
                  {renderGroup('Expiring in 7 Days', data?.within7 ?? [], Colors.danger, 'time-outline')}
                  {renderGroup('Expiring in 14 Days', data?.within14 ?? [], Colors.warning, 'time-outline')}
                  {renderGroup('Expiring in 30 Days', data?.within30 ?? [], Colors.info, 'time-outline')}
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
  groupTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, flex: 1 },
  groupCount: { fontFamily: 'Inter_700Bold', fontSize: 14, color: Colors.textMuted },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: Colors.border },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#25D36615', alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
});
