import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, Modal,
  ActivityIndicator, ScrollView, Image, Alert, TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '@/context/AuthContext';
import { useXrayImages, useInsertXrayImage, useDeleteXrayImage, usePatients } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { ScreenHeader } from '@/components/ScreenHeader';
import { ConfirmModal } from '@/components/ConfirmModal';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// X-ray & Image Upload — Dental clinic type screen, Doctor only (spec
// 6.2: "attach images per visit, stored under patient profile"). Same
// upload pattern as Skin's Photo Gallery, but using a SEPARATE Storage
// bucket ('xray-images', not 'clinic-photos') since X-rays are
// clinically sensitive and shouldn't share a bucket with cosmetic
// before/after photos.
//
// SETUP NOTE: create a private Storage bucket named 'xray-images' in
// the Supabase dashboard before this screen will work.
// ─────────────────────────────────────────────────────────────────────────

const BUCKET = 'xray-images';

function useImageUrl(storagePath: string) {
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

function ImageThumb({ item, onPress }: { item: any; onPress: () => void }) {
  const url = useImageUrl(item.storage_path);
  return (
    <Pressable style={styles.thumbWrap} onPress={onPress}>
      {url ? <Image source={{ uri: url }} style={styles.thumb} /> : (
        <View style={[styles.thumb, styles.thumbLoading]}><ActivityIndicator size="small" color={Colors.textMuted} /></View>
      )}
      {!!item.description && (
        <View style={styles.descBadge}><Text style={styles.descBadgeText} numberOfLines={1}>{item.description}</Text></View>
      )}
    </Pressable>
  );
}

export default function XrayUploadScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: images = [], isLoading } = useXrayImages(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertImage = useInsertXrayImage();
  const deleteImage = useDeleteXrayImage();

  const [filterPatient, setFilterPatient] = useState('');
  const [uploading, setUploading] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pendingPatientId, setPendingPatientId] = useState('');
  const [pendingDescription, setPendingDescription] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [pendingDelete, setPendingDelete] = useState<any>(null);

  const filtered = filterPatient ? images.filter((i: any) => i.patient_id === filterPatient) : images;

  const handlePickAndUpload = async () => {
    if (!pendingPatientId) { Alert.alert('Select a patient first'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.9, base64: true });
    if (result.canceled || !result.assets?.[0]) return;

    setUploading(true);
    try {
      const asset = result.assets[0];
      const ext = asset.uri.split('.').pop() || 'jpg';
      const path = `${clinicId}/${pendingPatientId}/${Date.now()}.${ext}`;
      const base64 = asset.base64;
      if (!base64) throw new Error('Could not read image data');

      const byteArray = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, byteArray, { contentType: `image/${ext}` });
      if (uploadError) throw uploadError;

      await insertImage.mutateAsync({
        clinic_id: clinicId!, patient_id: pendingPatientId, doctor_id: user?.id,
        storage_path: path, description: pendingDescription || undefined,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setShowPicker(false);
      setPendingDescription('');
    } catch (e: any) {
      Alert.alert('Upload failed', e.message || 'Could not upload image. Make sure the "xray-images" storage bucket exists.');
    }
    setUploading(false);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="X-rays & Images"
        subtitle={`${images.length} images`}
        rightAction={{
          icon: <Ionicons name="cloud-upload-outline" size={22} color={Colors.primary} />,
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
              <Ionicons name="image-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No images yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => <ImageThumb item={item} onPress={() => setSelected(item)} />}
        />
      )}

      <Modal visible={showPicker} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setShowPicker(false)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Upload Image</Text>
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
          <View style={styles.formField}>
            <Text style={styles.formLabel}>Description (optional)</Text>
            <TextInput
              style={styles.formInput}
              value={pendingDescription}
              onChangeText={setPendingDescription}
              placeholder="e.g. OPG, post-RCT follow-up"
              placeholderTextColor={Colors.textMuted}
            />
          </View>
          <Pressable
            style={[styles.submitBtn, (uploading || !pendingPatientId) && { opacity: 0.6 }]}
            onPress={handlePickAndUpload}
            disabled={uploading || !pendingPatientId}
          >
            {uploading ? <ActivityIndicator color="#000" /> : (
              <><Ionicons name="image-outline" size={18} color="#000" /><Text style={styles.submitBtnText}>Choose Image from Library</Text></>
            )}
          </Pressable>
        </View>
      </Modal>

      <Modal visible={!!selected} animationType="fade" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.fullOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelected(null)} />
          {selected && <FullImageView item={selected} onDelete={() => setPendingDelete(selected)} />}
          <Pressable style={styles.fullCloseBtn} onPress={() => setSelected(null)}>
            <Ionicons name="close" size={28} color="#fff" />
          </Pressable>
        </View>
      </Modal>

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Image"
        message="This image will be permanently removed."
        confirmLabel="Delete"
        destructive
        loading={deleteImage.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteImage.mutate(pendingDelete.id, {
            onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setPendingDelete(null); setSelected(null); },
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </View>
  );
}

function FullImageView({ item, onDelete }: { item: any; onDelete: () => void }) {
  const url = useImageUrl(item.storage_path);
  return (
    <View style={styles.fullContent}>
      {url ? <Image source={{ uri: url }} style={styles.fullImage} resizeMode="contain" /> : <ActivityIndicator color="#fff" />}
      <View style={styles.fullInfo}>
        <Text style={styles.fullPatientName}>{item.patient?.name}</Text>
        {!!item.description && <Text style={styles.fullMeta}>{item.description}</Text>}
        <Text style={styles.fullMeta}>{new Date(item.taken_at).toLocaleDateString()}</Text>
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
  descBadge: { position: 'absolute', bottom: 6, left: 6, right: 6, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  descBadgeText: { fontFamily: 'Inter_500Medium', fontSize: 9, color: '#fff' },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  formField: { gap: 6, marginBottom: 16 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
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
