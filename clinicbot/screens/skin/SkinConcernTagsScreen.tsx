import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import {
  useSkinConcernTags, useInsertSkinConcernTag, useDeleteSkinConcernTag,
  usePatientsWithTags, useUpdatePatientTags,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Skin Concern Tags — Skin clinic type screen (spec 6.1: "selectable
// tags on patient profile used for filtering and targeted campaigns").
// Two tabs: manage the clinic's tag catalog (a fixed, curated list — not
// free text, so staff pick consistent tags like "Acne" rather than
// typing variations), and assign tags to patients / filter by tag.
// ─────────────────────────────────────────────────────────────────────────

const PRESET_COLORS = ['#E07BAA', '#5AC8E8', '#8FBC8F', '#E8A75A', '#6B8FE0', '#E1306C'];

export default function SkinConcernTagsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const clinicId = user?.clinic_id;

  const { data: tags = [], isLoading: loadingTags } = useSkinConcernTags(clinicId);
  const { data: patients = [], isLoading: loadingPatients } = usePatientsWithTags(clinicId);
  const insertTag = useInsertSkinConcernTag();
  const deleteTag = useDeleteSkinConcernTag();
  const updatePatientTags = useUpdatePatientTags();

  const [tab, setTab] = useState<'catalog' | 'patients'>('catalog');
  const [newTagName, setNewTagName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [editingPatient, setEditingPatient] = useState<any>(null);

  const handleAddTag = () => {
    if (!newTagName.trim() || !clinicId) return;
    const color = PRESET_COLORS[tags.length % PRESET_COLORS.length];
    insertTag.mutate({ clinic_id: clinicId, name: newTagName.trim(), color }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setNewTagName(''); },
    });
  };

  const toggleTagOnPatient = (patient: any, tagName: string) => {
    const current: string[] = patient.tags || [];
    const next = current.includes(tagName) ? current.filter(t => t !== tagName) : [...current, tagName];
    updatePatientTags.mutate({ patientId: patient.id, tags: next }, {
      onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    });
  };

  const tagColor = (name: string) => tags.find((t: any) => t.name === name)?.color || Colors.primary;

  const filteredPatients = filterTag ? patients.filter((p: any) => (p.tags || []).includes(filterTag)) : patients;

  return (
    <View style={styles.container}>
      <ScreenHeader title="Skin Concern Tags" subtitle={`${tags.length} tags · ${patients.length} patients`} />

      <View style={styles.tabRow}>
        {(['catalog', 'patients'] as const).map(t => (
          <Pressable key={t} style={[styles.tabBtn, tab === t && styles.tabBtnActive]} onPress={() => setTab(t)}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t === 'catalog' ? 'Tag Catalog' : 'Patients & Filter'}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'catalog' ? (
        <View style={{ flex: 1 }}>
          <View style={styles.addRow}>
            <TextInput
              style={[styles.formInput, { flex: 1 }]}
              value={newTagName}
              onChangeText={setNewTagName}
              placeholder="New tag e.g. Acne, Pigmentation"
              placeholderTextColor={Colors.textMuted}
              onSubmitEditing={handleAddTag}
            />
            <Pressable style={styles.addBtn} onPress={handleAddTag} disabled={insertTag.isPending}>
              {insertTag.isPending ? <ActivityIndicator color="#000" size="small" /> : <Ionicons name="add" size={20} color="#000" />}
            </Pressable>
          </View>

          {loadingTags ? <ActivityIndicator style={{ marginTop: 20 }} color={Colors.primary} /> : (
            <FlatList
              data={tags}
              keyExtractor={(item: any) => item.id}
              contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
              ListEmptyComponent={<Text style={styles.emptyText}>No tags yet — add your first one above</Text>}
              renderItem={({ item }: { item: any }) => (
                <View style={styles.tagCard}>
                  <View style={[styles.tagDot, { backgroundColor: item.color }]} />
                  <Text style={styles.tagName}>{item.name}</Text>
                  <Pressable onPress={() => setPendingDelete(item)}>
                    <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                  </Pressable>
                </View>
              )}
            />
          )}
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable style={[styles.chip, !filterTag && styles.chipActive]} onPress={() => setFilterTag(null)}>
                <Text style={[styles.chipText, !filterTag && styles.chipTextActive]}>All Patients</Text>
              </Pressable>
              {tags.map((t: any) => (
                <Pressable key={t.id} style={[styles.chip, filterTag === t.name && { backgroundColor: t.color + '20', borderColor: t.color }]} onPress={() => setFilterTag(t.name)}>
                  <Text style={[styles.chipText, filterTag === t.name && { color: t.color }]}>{t.name}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>

          {loadingPatients ? <ActivityIndicator style={{ marginTop: 20 }} color={Colors.primary} /> : (
            <FlatList
              data={filteredPatients}
              keyExtractor={(item: any) => item.id}
              contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
              ListEmptyComponent={<Text style={styles.emptyText}>No patients match this filter</Text>}
              renderItem={({ item }: { item: any }) => (
                <Pressable style={styles.patientCard} onPress={() => setEditingPatient(item)}>
                  <Text style={styles.patientName}>{item.name}</Text>
                  <View style={styles.tagWrap}>
                    {(item.tags || []).map((t: string) => (
                      <View key={t} style={[styles.miniTag, { backgroundColor: tagColor(t) + '20', borderColor: tagColor(t) + '50' }]}>
                        <Text style={[styles.miniTagText, { color: tagColor(t) }]}>{t}</Text>
                      </View>
                    ))}
                    {(item.tags || []).length === 0 && <Text style={styles.noTagsText}>No tags yet</Text>}
                  </View>
                </Pressable>
              )}
            />
          )}
        </View>
      )}

      <Modal visible={!!editingPatient} animationType="slide" transparent onRequestClose={() => setEditingPatient(null)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{editingPatient?.name}</Text>
            <Text style={styles.sheetSub}>Tap to add or remove tags</Text>
            <View style={styles.tagWrap}>
              {tags.map((t: any) => {
                const active = (editingPatient?.tags || []).includes(t.name);
                return (
                  <Pressable
                    key={t.id}
                    style={[styles.miniTag, { borderColor: t.color, backgroundColor: active ? t.color + '30' : 'transparent' }]}
                    onPress={() => { toggleTagOnPatient(editingPatient, t.name); setEditingPatient((p: any) => ({ ...p, tags: (p.tags || []).includes(t.name) ? p.tags.filter((x: string) => x !== t.name) : [...(p.tags || []), t.name] })); }}
                  >
                    {active && <Ionicons name="checkmark" size={12} color={t.color} style={{ marginRight: 3 }} />}
                    <Text style={[styles.miniTagText, { color: t.color }]}>{t.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable style={styles.doneBtn} onPress={() => setEditingPatient(null)}>
              <Text style={styles.doneBtnText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Tag"
        message={`Remove "${pendingDelete?.name}" from the catalog? Patients already tagged with it will keep the tag text but it won't appear in the catalog anymore.`}
        confirmLabel="Delete"
        destructive
        loading={deleteTag.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteTag.mutate(pendingDelete.id, { onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); } });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  tabRow: { flexDirection: 'row', marginHorizontal: 16, marginTop: 12, backgroundColor: Colors.card, borderRadius: 10, padding: 4, borderWidth: 1, borderColor: Colors.border },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  tabBtnActive: { backgroundColor: Colors.primary },
  tabText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.textSecondary },
  tabTextActive: { color: '#000' },
  addRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 14 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  addBtn: { width: 46, height: 46, borderRadius: 12, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  tagCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border },
  tagDot: { width: 12, height: 12, borderRadius: 6 },
  tagName: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginTop: 30 },
  filterRow: { flexGrow: 0, marginTop: 12, marginHorizontal: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  patientCard: { backgroundColor: Colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  patientName: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  miniTag: { flexDirection: 'row', alignItems: 'center', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1 },
  miniTagText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  noTagsText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36 },
  sheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: Colors.text },
  sheetSub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, marginBottom: 16 },
  doneBtn: { height: 46, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  doneBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: '#000' },
});
