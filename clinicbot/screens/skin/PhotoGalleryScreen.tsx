import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, Modal,
  ActivityIndicator, ScrollView, Image, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '@/context/AuthContext';
import { usePhotoGallery, useInsertPhoto, useDeletePhoto, usePatients } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Photo Gallery — Skin clinic type screen, Doctor only (spec section 6.1:
// "before/after photo records"). Images are uploaded to a Supabase
// Storage bucket named 'clinic-photos'; this screen stores the resulting
// storage path in `photo_gallery.storage_path` and reads a signed URL
// back for display.
//
// IMPORTANT SETUP NOTE: create a Storage bucket called 'clinic-photos' in
// the Supabase dashboard (private, not public) before this screen will
// work — it is not created by the SQL migration since Storage buckets
// are configured separately from SQL tables.
// ─────────────────────────────────────────────────────────────────────────

const BUCKET = 'clinic-photos';

function usePhotoUrl(storagePath: string) {
  const [url, setUrl] = useState<string | null>(null);
  React.useEffect(() => {
    let active = true;
    supabase.storage.from(BUCKET).createSignedUrl(storagePath, 3600).then(({ data }) => {
      if (active && data?.signedUrl) setUrl(data.signedUrl);
    });
    return () => { active = false; };
  }, [storagePath]);
  return url;
}

function PhotoThumb({ item, onPress }: { item: any; onPress: () => void }) {
  const url = usePhotoUrl(item.storage_path);
  return (
    <Pressable style={styles.thumbWrap} onPress={onPress}>
      {url ? (
        <Image source={{ uri: url }} style={styles.thumb} />
      ) : (
        <View style={[styles.thumb, styles.thumbLoading]}>
          <ActivityIndicator size="small" color={Colors.textMuted} />
        </View>
      )}
      <View style={[styles.typeBadge, item.photo_type === 'after' && { backgroundColor: Colors.primary + '90' }]}>
        <Text style={styles.typeBadgeText}>{item.photo_type === 'after' ? 'After' : 'Before'}</Text>
      </View>
    </Pressable>
  );
}

export default function PhotoGalleryScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: photos = [], isLoading } = usePhotoGallery(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertPhoto = useInsertPhoto();
  const deletePhoto = useDeletePhoto();

  const [filterPatient, setFilterPatient] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pendingType, setPendingType] = useState<'before' | 'after'>('before');
  const [pendingPatientId, setPendingPatientId] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const filtered = filterPatient ? photos.filter((p: any) => p.patient_id === filterPatient) : photos;

  const handlePickAndUpload = async () => {
    if (!pendingPatientId) { Alert.alert('Select a patient first'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;

    setUploading(true);
    try {
      const asset = result.assets[0];
      const ext = asset.uri.split('.').pop() || 'jpg';
      const path = `${clinicId}/${pendingPatientId}/${Date.now()}.${ext}`;
      const base64 = asset.base64;
      if (!base64) throw new Error('Could not read image data');

      const byteArray = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, byteArray, {
        contentType: `image/${ext}`,
      });
      if (uploadError) throw uploadError;

      await insertPhoto.mutateAsync({
        clinic_id: clinicId!,
        patient_id: pendingPatientId,
        doctor_id: user?.id,
        storage_path: path,
        photo_type: pendingType,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowPicker(false);
    } catch (e: any) {
      Alert.alert('Upload failed', e.message || 'Could not upload photo. Make sure the "clinic-photos" storage bucket exists.');
    }
    setUploading(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Photo Gallery"
        subtitle={`${photos.length} photos`}
        rightAction={{
          icon: <Ionicons name="camera-outline" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowPicker(true); },
        }}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable style={[styles.chip, !filterPatient && styles.chipActive]} onPress={() => setFilterPatient('')}>
            <Text style={[styles.chipText, !filterPatient && styles.chipTextActive]}>All Patients</Text>
          </Pressable>
          {patients.map((p: any) => (
            <Pressable key={p.id} style={[styles.chip, filterPatient === p.id && styles.chipActive]} onPress={() => setFilterPatient(p.id)}>
              <Text style={[styles.chipText, filterPatient === p.id && styles.chipTextActive]}>{p.name}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item: any) => item.id}
          numColumns={3}
          contentContainerStyle={{ padding: 12, paddingBottom: tabBarHeight + 20 }}
          columnWrapperStyle={{ gap: 8 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="images-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No photos yet</Text>
              <Text style={styles.emptySub}>Tap the camera icon to add before/after photos</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => (
            <PhotoThumb item={item} onPress={() => setSelected(item)} />
          )}
        />
      )}

      {/* Upload modal */}
      <Modal visible={showPicker} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setShowPicker(false)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add Photo</Text>
            <Pressable onPress={() => setShowPicker(false)}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <Text style={styles.sectionLabel}>Patient</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {patients.map((p: any) => (
                <Pressable key={p.id} style={[styles.chip, pendingPatientId === p.id && styles.chipActive]} onPress={() => setPendingPatientId(p.id)}>
                  <Text style={[styles.chipText, pendingPatientId === p.id && styles.chipTextActive]}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <Text style={styles.sectionLabel}>Photo Type</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
            {(['before', 'after'] as const).map(t => (
              <Pressable key={t} style={[styles.chip, { flex: 1, alignItems: 'center' }, pendingType === t && styles.chipActive]} onPress={() => setPendingType(t)}>
                <Text style={[styles.chipText, pendingType === t && styles.chipTextActive]}>{t === 'before' ? 'Before' : 'After'}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            style={[styles.submitBtn, (uploading || !pendingPatientId) && { opacity: 0.6 }]}
            onPress={handlePickAndUpload}
            disabled={uploading || !pendingPatientId}
          >
            {uploading ? <ActivityIndicator color="#000" /> : (
              <>
                <Ionicons name="image-outline" size={18} color="#000" />
                <Text style={styles.submitBtnText}>Choose Photo from Library</Text>
              </>
            )}
          </Pressable>
        </View>
      </Modal>

      {/* Full view modal */}
      <Modal visible={!!selected} animationType="fade" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.fullOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelected(null)} />
          {selected && <FullPhotoView item={selected} onDelete={() => setPendingDelete(selected)} />}
          <Pressable style={styles.fullCloseBtn} onPress={() => setSelected(null)}>
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Photo"
        message="This photo will be permanently removed."
        confirmLabel="Delete"
        destructive
        loading={deletePhoto.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deletePhoto.mutate(pendingDelete.id, {
            onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); setSelected(null); },
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

function FullPhotoView({ item, onDelete }: { item: any; onDelete: () => void }) {
  const url = usePhotoUrl(item.storage_path);
  return (
    <View style={styles.fullContent}>
      {url ? <Image source={{ uri: url }} style={styles.fullImage} resizeMode="contain" /> : <ActivityIndicator color="#fff" />}
      <View style={styles.fullInfo}>
        <Text style={styles.fullPatientName}>{item.patient?.name}</Text>
        <Text style={styles.fullMeta}>{item.photo_type === 'after' ? 'After' : 'Before'} · {new Date(item.taken_at).toLocaleDateString()}</Text>
      </View>
      <Pressable style={styles.fullDeleteBtn} onPress={onDelete}>
        <Ionicons name="trash-outline" size={16} color="#fff" />
        <Text style={styles.fullDeleteText}>Delete</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  filterRow: { flexGrow: 0, marginTop: 10, marginHorizontal: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  thumbWrap: { flex: 1, aspectRatio: 1, position: 'relative', marginBottom: 8 },
  thumb: { width: '100%', height: '100%', borderRadius: 10, backgroundColor: Colors.card },
  thumbLoading: { alignItems: 'center', justifyContent: 'center' },
  typeBadge: { position: 'absolute', bottom: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  typeBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 10, color: '#fff' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, textAlign: 'center', paddingHorizontal: 30 },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  fullOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  fullContent: { width: '100%', alignItems: 'center', padding: 20 },
  fullImage: { width: '100%', height: 400, borderRadius: 12 },
  fullInfo: { marginTop: 16, alignItems: 'center' },
  fullPatientName: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#fff' },
  fullMeta: { fontFamily: 'Inter_400Regular', fontSize: 13, color: '#aaa', marginTop: 4 },
  fullDeleteBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, backgroundColor: Colors.danger, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  fullDeleteText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#fff' },
  fullCloseBtn: { position: 'absolute', top: 50, right: 20, padding: 8 },
});
