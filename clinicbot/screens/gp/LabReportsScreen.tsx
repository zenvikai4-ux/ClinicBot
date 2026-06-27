import React, { useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { useAuth } from '@/context/AuthContext';
import { useLabReports, useInsertLabReport, useUpdateLabReport, useUploadLabReport, usePatients } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Lab Reports — GP clinic type screen (spec 6.5: "attach report to
// patient profile, trigger immediate WhatsApp delivery to patient").
// Two actions per report: order it (creates the tracking row, no file
// yet) and upload it (attaches a file via Storage AND immediately
// notifies the patient via WhatsApp — see useUploadLabReport). PDF or
// image files both accepted, since lab reports come in either format
// depending on the lab.
//
// SETUP NOTE: create a private Storage bucket named 'lab-reports' in
// the Supabase dashboard before uploads will work.
// ─────────────────────────────────────────────────────────────────────────

const BUCKET = 'lab-reports';

const STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  ordered: { label: 'Ordered', color: Colors.info, icon: 'document-outline' },
  received: { label: 'Received', color: Colors.warning, icon: 'mail-open-outline' },
  reviewed: { label: 'Reviewed', color: Colors.primary, icon: 'checkmark-circle' },
};

export default function LabReportsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.clinic_id;

  const { data: reports = [], isLoading } = useLabReports(clinicId);
  const { data: patients = [] } = usePatients(clinicId);
  const insertReport = useInsertLabReport();
  const updateReport = useUpdateLabReport();
  const uploadReport = useUploadLabReport();

  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState({ patient_id: '', report_name: '', notes: '' });
  const [formError, setFormError] = useState('');
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const resetForm = () => setForm({ patient_id: '', report_name: '', notes: '' });

  const handleAdd = () => {
    setFormError('');
    if (!form.patient_id) { setFormError('Select a patient'); return; }
    if (!form.report_name.trim()) { setFormError('Report name is required'); return; }

    insertReport.mutate({
      clinic_id: clinicId!,
      patient_id: form.patient_id,
      doctor_id: user?.id,
      report_name: form.report_name.trim(),
      notes: form.notes || undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleStatusChange = (status: string) => {
    if (!selected) return;
    updateReport.mutate({ id: selected.id, status }, {
      onSuccess: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setSelected(null); },
    });
  };

  const handleUpload = async (report: any) => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true });
    if (result.canceled || !result.assets?.[0]) return;

    setUploadingId(report.id);
    try {
      const asset = result.assets[0];
      const ext = asset.name?.split('.').pop() || 'pdf';
      const path = `${clinicId}/${report.patient_id}/${Date.now()}.${ext}`;

      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = reject;
        reader.readAsArrayBuffer(blob);
      });

      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, new Uint8Array(arrayBuffer), {
        contentType: asset.mimeType || 'application/octet-stream',
      });
      if (uploadError) throw uploadError;

      const patient = patients.find((p: any) => p.id === report.patient_id);
      await uploadReport.mutateAsync({
        id: report.id, storage_path: path, patient_phone: patient?.phone,
        clinic_id: clinicId!, report_name: report.report_name,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Uploaded', patient?.phone ? 'Report attached and patient notified via WhatsApp.' : 'Report attached. No phone number on file to notify the patient.');
    } catch (e: any) {
      Alert.alert('Upload failed', e.message || 'Could not upload report. Make sure the "lab-reports" storage bucket exists.');
    }
    setUploadingId(null);
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Lab Reports"
        subtitle={`${reports.length} reports`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="flask-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No lab reports yet</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const meta = STATUS_META[item.status] ?? STATUS_META.ordered;
            return (
              <View style={styles.card}>
                <Pressable style={styles.cardTop} onPress={() => setSelected(item)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{item.report_name}</Text>
                    <Text style={styles.cardPatient}>{item.patient?.name}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: meta.color + '20', borderColor: meta.color + '50' }]}>
                    <Ionicons name={meta.icon as any} size={12} color={meta.color} />
                    <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                  </View>
                </Pressable>
                <Text style={styles.cardMeta}>Ordered {item.ordered_at}</Text>
                <Pressable
                  style={[styles.uploadBtn, item.storage_path && { backgroundColor: Colors.primary + '15', borderColor: Colors.primary + '40' }]}
                  onPress={() => handleUpload(item)}
                  disabled={uploadingId === item.id}
                >
                  {uploadingId === item.id ? <ActivityIndicator size="small" color={Colors.primary} /> : (
                    <>
                      <Ionicons name={item.storage_path ? 'document-text' : 'cloud-upload-outline'} size={14} color={Colors.primary} />
                      <Text style={styles.uploadBtnText}>{item.storage_path ? 'Replace File & Re-notify' : 'Attach File & Notify Patient'}</Text>
                    </>
                  )}
                </Pressable>
              </View>
            );
          }}
        />
      )}

      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Order Lab Report</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>Patient</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {patients.map((p: any) => (
                  <Pressable key={p.id} style={[styles.chip, form.patient_id === p.id && styles.chipActive]} onPress={() => setForm(prev => ({ ...prev, patient_id: p.id }))}>
                    <Text style={[styles.chipText, form.patient_id === p.id && styles.chipTextActive]}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Report Name *</Text>
              <TextInput style={styles.formInput} value={form.report_name} onChangeText={v => setForm(p => ({ ...p, report_name: v }))} placeholder="CBC, Lipid Profile, X-Ray..." placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.formField}>
              <Text style={styles.formLabel}>Notes</Text>
              <TextInput style={styles.formInput} value={form.notes} onChangeText={v => setForm(p => ({ ...p, notes: v }))} placeholder="Optional" placeholderTextColor={Colors.textMuted} />
            </View>
            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertReport.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertReport.isPending}>
              {insertReport.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Order Report</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.statusOverlay} onPress={() => setSelected(null)}>
          <Pressable style={styles.statusSheet} onPress={e => e.stopPropagation()}>
            <Text style={styles.statusSheetTitle}>{selected?.report_name}</Text>
            <Text style={styles.statusSheetSub}>Update status</Text>
            {Object.entries(STATUS_META).map(([key, meta]) => (
              <Pressable key={key} style={styles.statusOption} onPress={() => handleStatusChange(key)}>
                <Ionicons name={meta.icon as any} size={18} color={meta.color} />
                <Text style={[styles.statusOptionText, { color: meta.color }]}>{meta.label}</Text>
                {selected?.status === key && <Ionicons name="checkmark" size={16} color={meta.color} />}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPatient: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 8, backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border },
  uploadBtnText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.primary },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border },
  chipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  statusOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  statusSheet: { backgroundColor: Colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, gap: 4 },
  statusSheetTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, color: Colors.text },
  statusSheetSub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted, marginBottom: 12 },
  statusOption: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.border },
  statusOptionText: { fontFamily: 'Inter_500Medium', fontSize: 14, flex: 1 },
});
