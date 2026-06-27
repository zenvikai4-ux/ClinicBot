import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator, TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { usePatients } from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ChatModal } from '@/components/ChatModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';

// ─────────────────────────────────────────────────────────────────────────
// Receptionist WhatsApp Inbox — core screen (spec: "Receptionist WhatsApp
// inbox — view and reply to incoming patient messages"). GymApp never had
// a dedicated inbox tab; chat was only reachable by opening a specific
// member/trainer's card and tapping a WhatsApp icon (see ChatModal usage
// in members.tsx/trainers.tsx). This screen is genuinely new: a top-level
// conversations list, grouped by patient phone number, most recent first.
// ─────────────────────────────────────────────────────────────────────────

function useConversationSummaries(clinicId?: string | null) {
  return useQuery({
    queryKey: ['conversation_summaries', clinicId],
    enabled: !!clinicId,
    refetchInterval: 8000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('direct_messages')
        .select('*')
        .eq('clinic_id', clinicId!)
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw error;

      // Group by phone, keep most recent message per phone
      const byPhone = new Map<string, any>();
      (data ?? []).forEach((m: any) => {
        if (!byPhone.has(m.to_phone)) byPhone.set(m.to_phone, m);
      });
      return Array.from(byPhone.values());
    },
  });
}

function timeAgo(dateStr: string) {
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(dateStr).toLocaleDateString('en-IN');
}

export default function InboxScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.role === 'super_admin' ? null : user?.clinic_id;

  const { data: conversations = [], isLoading } = useConversationSummaries(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const [search, setSearch] = useState('');
  const [chatPerson, setChatPerson] = useState<any>(null);

  const enriched = conversations.map((c: any) => {
    const patient = patients.find((p: any) => p.phone?.replace(/\D/g, '').endsWith(c.to_phone?.replace(/\D/g, '')));
    return { ...c, patientName: patient?.name || c.to_phone };
  });

  const filtered = enriched.filter((c: any) =>
    !search || c.patientName?.toLowerCase().includes(search.toLowerCase()) || c.to_phone?.includes(search)
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title="Inbox" subtitle="Patient WhatsApp conversations" />

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search conversations..."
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
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="chatbubbles-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No conversations yet</Text>
              <Text style={styles.emptySub}>Patient WhatsApp messages will appear here</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <Pressable
              style={styles.card}
              onPress={() => setChatPerson({ name: item.patientName, phone: item.to_phone })}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{(item.patientName || 'P')[0].toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={styles.name}>{item.patientName}</Text>
                  <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
                </View>
                <Text style={styles.preview} numberOfLines={1}>
                  {item.direction === 'outbound' ? 'You: ' : ''}{item.message}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}

      {chatPerson && (
        <ChatModal
          visible={!!chatPerson}
          person={chatPerson}
          clinicId={clinicId || ''}
          userId={user?.id || ''}
          onClose={() => setChatPerson(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 10, marginBottom: 4, backgroundColor: Colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, height: 42 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#25D36620', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Inter_700Bold', fontSize: 16, color: '#25D366' },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  time: { fontFamily: 'Inter_400Regular', fontSize: 11, color: Colors.textMuted },
  preview: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary, marginTop: 3 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
});
