import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import {
  usePatients, useDoctors, useInsertPatient, useUpdatePatient, useDeletePatient,
  useInsertActivity, useVisitLogs, useInsertVisitLog,
  useBulkImportPatients, usePatientTypeSummary,
} from '@/lib/hooks';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { ConfirmModal } from '@/components/ConfirmModal';
import { ChatModal } from '@/components/ChatModal';
import { Colors } from '@/constants/colors';
import { useClinicType } from '@/context/ClinicTypeContext';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Patients — core universal screen (spec section 5: "Patient profile —
// name, phone, visit history, notes, assigned branch").
//
// This is the renamed/adapted GymApp `members.tsx`, with one deliberate
// and permanent removal: there is no email/password/login-creation flow
// anywhere on this screen. Patients are never given app accounts. The
// original GymApp screen had a "Client Login" credential flow here —
// that entire code path does not exist in ClinicBot.
// ─────────────────────────────────────────────────────────────────────────

function parseCSV(text: string): Record<string, string>[] {
  const lines = text.trim().split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/[^a-z_]/g, '_'));
  return lines.slice(1).map(line => {
    const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = vals[i] || ''; });
    return row;
  });
}

// ── Bulk Import Modal (paste CSV text) ────────────────────────────────
function ImportModal({ visible, onClose, clinicId, doctorList }: {
  visible: boolean; onClose: () => void; clinicId: string; doctorList: any[];
}) {
  const insets = useSafeAreaInsets();
  const bulkImportPatients = useBulkImportPatients();
  const [csvText, setCsvText] = useState('');
  const [result, setResult] = useState<{ success: number; failed: number; errors: string[] } | null>(null);
  const [importing, setImporting] = useState(false);

  const preview = csvText.trim() ? parseCSV(csvText).slice(0, 3) : [];

  const handleImport = async () => {
    const rows = parseCSV(csvText);
    if (rows.length === 0) { Alert.alert('No data', 'Paste CSV data first'); return; }
    setImporting(true);
    setResult(null);
    try {
      const r = await bulkImportPatients.mutateAsync({ clinic_id: clinicId, rows: rows as any, doctorList });
      setResult(r);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (r.failed === 0) setCsvText('');
    } catch (e: any) {
      Alert.alert('Import failed', e.message);
    }
    setImporting(false);
  };

  const templateCols = 'name,phone,doctor_name';
  const exampleRow = 'Priya Nair,9876543210,Dr. Mehta';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="formSheet" onRequestClose={onClose}>
      <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>Bulk Import Patients</Text>
          <Pressable onPress={onClose}><Ionicons name="close" size={24} color={Colors.text} /></Pressable>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.infoBox}>
            <Ionicons name="information-circle-outline" size={16} color={Colors.info} />
            <View style={{ flex: 1 }}>
              <Text style={styles.infoTitle}>Paste CSV data below</Text>
              <Text style={[styles.infoText, { fontFamily: 'Inter_600SemiBold' }]}>{templateCols}</Text>
              <Text style={styles.infoText}>{exampleRow}</Text>
              <Text style={[styles.infoText, { marginTop: 4 }]}>doctor_name is optional — leave blank if unassigned</Text>
            </View>
          </View>

          <View style={styles.formField}>
            <Text style={styles.formLabel}>Paste CSV Data</Text>
            <TextInput
              style={[styles.formInput, { height: 160, textAlignVertical: 'top', paddingTop: 12, fontFamily: 'Inter_400Regular', fontSize: 13 }]}
              placeholder={`${templateCols}\n${exampleRow}\n...`}
              placeholderTextColor={Colors.textMuted}
              value={csvText}
              onChangeText={setCsvText}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {preview.length > 0 && (
            <View style={[styles.previewBox]}>
              <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary, marginBottom: 6 }}>
                Preview ({parseCSV(csvText).length} rows detected)
              </Text>
              {preview.map((row, i) => (
                <Text key={i} style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.text, marginBottom: 3 }}>
                  {i + 1}. {row.name} — {row.phone}
                </Text>
              ))}
            </View>
          )}

          {result && (
            <View style={[styles.infoBox, { borderColor: result.failed > 0 ? Colors.warning + '40' : Colors.primary + '40', backgroundColor: result.failed > 0 ? Colors.warning + '10' : Colors.primaryMuted }]}>
              <Ionicons name={result.failed > 0 ? 'warning-outline' : 'checkmark-circle'} size={16} color={result.failed > 0 ? Colors.warning : Colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 14, color: Colors.text }}>
                  {result.success} imported, {result.failed} failed
                </Text>
                {result.errors.slice(0, 3).map((e, i) => (
                  <Text key={i} style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.danger, marginTop: 3 }}>{e}</Text>
                ))}
              </View>
            </View>
          )}

          <Pressable
            style={[styles.submitBtn, (importing || !csvText.trim()) && { opacity: 0.5 }]}
            onPress={handleImport}
            disabled={importing || !csvText.trim()}
          >
            {importing ? <ActivityIndicator color="#000" /> : (
              <>
                <Ionicons name="cloud-upload-outline" size={18} color="#000" />
                <Text style={styles.submitBtnText}>Import Patients</Text>
              </>
            )}
          </Pressable>
          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </Modal>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────
export default function PatientsScreen() {
  const { user } = useAuth();
  const { clinicType } = useClinicType();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();

  const clinicId = user?.role === 'super_admin' ? null : user?.clinic_id;

  const { data: patients = [], isLoading } = usePatients(clinicId);
  const { data: doctorList = [] } = useDoctors(clinicId);
  const insertPatient = useInsertPatient();
  const updatePatient = useUpdatePatient();
  const deletePatient = useDeletePatient();
  const insertActivity = useInsertActivity();

  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '', doctor_id: '', notes: '' });
  const [form, setForm] = useState({ name: '', phone: '', doctor_id: '', date_of_birth: '', notes: '' });
  const [formError, setFormError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<any>(null);
  const [chatPatient, setChatPatient] = useState<any>(null);
  const [visitTreatmentName, setVisitTreatmentName] = useState('');

  const { data: visitLogs = [] } = useVisitLogs(clinicId, selected?.id);
  const insertVisitLog = useInsertVisitLog();
  const { data: typeSummary } = usePatientTypeSummary(clinicId, clinicType, selected?.id);

  const filtered = useMemo(() => {
    return patients.filter((p: any) => {
      if (search && !p.name?.toLowerCase().includes(search.toLowerCase()) &&
          !p.phone?.includes(search)) return false;
      return true;
    });
  }, [patients, search]);

  const resetForm = () => {
    setForm({ name: '', phone: '', doctor_id: '', date_of_birth: '', notes: '' });
    setFormError('');
  };

  const handleAdd = () => {
    setFormError('');
    if (!form.name.trim() || !form.phone.trim()) {
      setFormError('Name and phone are required');
      return;
    }
    insertPatient.mutate({
      name: form.name.trim(),
      phone: form.phone.trim(),
      doctor_id: form.doctor_id || null,
      date_of_birth: form.date_of_birth || null,
      notes: form.notes || null,
      clinic_id: clinicId || null,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
        insertActivity.mutate({
          clinic_id: clinicId || null,
          actor_name: user?.name || 'Staff',
          action: 'Added patient',
          details: form.name,
        });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleSaveEdit = () => {
    if (!selected) return;
    updatePatient.mutate({
      id: selected.id,
      name: editForm.name,
      phone: editForm.phone,
      doctor_id: editForm.doctor_id || null,
      notes: editForm.notes || null,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setEditing(false);
        setSelected(null);
      },
    });
  };

  const handleLogVisit = () => {
    if (!selected || !clinicId) return;
    insertVisitLog.mutate({
      clinic_id: clinicId,
      patient_id: selected.id,
      doctor_id: selected.doctor_id || undefined,
      // Skin clinics only: triggers auto-send of a matching care
      // instructions template on visit close (spec requirement). Other
      // clinic types simply don't show the field, so this stays undefined.
      treatment_name: clinicType === 'skin' && visitTreatmentName ? visitTreatmentName : undefined,
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        insertActivity.mutate({
          clinic_id: clinicId,
          actor_name: user?.name || 'Staff',
          action: 'Logged visit',
          details: selected.name,
        });
        setVisitTreatmentName('');
      },
    });
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Patients"
        subtitle={`${patients.length} total`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      <View style={styles.topRow}>
        <Pressable
          style={[styles.alertChip, { borderColor: Colors.info + '40', backgroundColor: Colors.info + '15', marginLeft: 'auto' }]}
          onPress={() => setShowImport(true)}
        >
          <Ionicons name="cloud-upload-outline" size={13} color={Colors.info} />
          <Text style={[styles.alertText, { color: Colors.info }]}>Import</Text>
        </Pressable>
      </View>

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search patients..."
          placeholderTextColor={Colors.textMuted}
          value={search}
          onChangeText={setSearch}
        />
        {!!search && <Pressable onPress={() => setSearch('')}><Ionicons name="close-circle" size={16} color={Colors.textMuted} /></Pressable>}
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
              <Ionicons name="person-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>{search ? 'No patients found' : 'No patients yet'}</Text>
              <Text style={styles.emptySub}>{!search ? 'Tap + to add or Import to bulk upload' : ''}</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const doctor = doctorList.find((d: any) => d.id === item.doctor_id);
            return (
              <Pressable
                style={styles.card}
                onPress={() => {
                  setSelected(item);
                  setEditing(false);
                  setEditForm({
                    name: item.name, phone: item.phone || '',
                    doctor_id: item.doctor_id || '',
                    notes: item.notes || '',
                  });
                }}
              >
                <View style={styles.cardTop}>
                  <View style={styles.cardAvatar}>
                    <Text style={styles.cardAvatarText}>{(item.name || 'P')[0].toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>{item.name}</Text>
                    <Text style={styles.cardPhone}>{item.phone}</Text>
                  </View>
                  <Pressable
                    style={styles.waBtn}
                    onPress={(e) => { e.stopPropagation?.(); setChatPatient(item); }}
                  >
                    <Ionicons name="logo-whatsapp" size={18} color="#25D366" />
                  </Pressable>
                </View>
                {doctor && (
                  <View style={styles.cardMeta}>
                    <View style={styles.metaItem}>
                      <Ionicons name="medkit-outline" size={12} color={Colors.textMuted} />
                      <Text style={styles.metaText}>{doctor.name}</Text>
                    </View>
                  </View>
                )}
              </Pressable>
            );
          }}
        />
      )}

      {/* Add Patient Modal */}
      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add Patient</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>Basic Info</Text>
            {[
              { key: 'name', label: 'Full Name *', placeholder: 'Priya Nair', keyboard: 'default' },
              { key: 'phone', label: 'Phone *', placeholder: '+91 98765 43210', keyboard: 'phone-pad' },
            ].map(f => (
              <View key={f.key} style={styles.formField}>
                <Text style={styles.formLabel}>{f.label}</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder={f.placeholder}
                  placeholderTextColor={Colors.textMuted}
                  value={(form as any)[f.key]}
                  onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                  keyboardType={f.keyboard as any}
                />
              </View>
            ))}

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Date of Birth</Text>
              <DatePicker
                value={form.date_of_birth}
                onChange={v => setForm(p => ({ ...p, date_of_birth: v }))}
                label="Select Date of Birth"
              />
            </View>

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Assign Doctor</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    style={[styles.planChip, !form.doctor_id && styles.planChipActive]}
                    onPress={() => setForm(p => ({ ...p, doctor_id: '' }))}
                  >
                    <Text style={[styles.planChipText, !form.doctor_id && styles.planChipTextActive]}>Unassigned</Text>
                  </Pressable>
                  {doctorList.map((d: any) => (
                    <Pressable
                      key={d.id}
                      style={[styles.planChip, form.doctor_id === d.id && styles.planChipActive]}
                      onPress={() => setForm(p => ({ ...p, doctor_id: d.id }))}
                    >
                      <Text style={[styles.planChipText, form.doctor_id === d.id && styles.planChipTextActive]}>{d.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Notes</Text>
              <TextInput
                style={[styles.formInput, { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
                placeholder="Any general notes about this patient"
                placeholderTextColor={Colors.textMuted}
                value={form.notes}
                onChangeText={v => setForm(p => ({ ...p, notes: v }))}
                multiline
              />
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}
            <Pressable style={[styles.submitBtn, insertPatient.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertPatient.isPending}>
              {insertPatient.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Add Patient</Text>}
            </Pressable>
            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </Modal>

      {/* Patient Detail Modal */}
      <Modal visible={!!selected} animationType="slide" presentationStyle="formSheet" onRequestClose={() => setSelected(null)}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{editing ? 'Edit Patient' : selected?.name}</Text>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              {!editing && (
                <Pressable onPress={() => setEditing(true)}>
                  <Ionicons name="pencil-outline" size={20} color={Colors.primary} />
                </Pressable>
              )}
              <Pressable onPress={() => setPendingDelete(selected)}>
                <Ionicons name="trash-outline" size={20} color={Colors.danger} />
              </Pressable>
              <Pressable onPress={() => setSelected(null)}>
                <Ionicons name="close" size={24} color={Colors.text} />
              </Pressable>
            </View>
          </View>

          {editing ? (
            <ScrollView showsVerticalScrollIndicator={false}>
              {[
                { key: 'name', label: 'Full Name', keyboard: 'default' },
                { key: 'phone', label: 'Phone', keyboard: 'phone-pad' },
              ].map(f => (
                <View key={f.key} style={styles.formField}>
                  <Text style={styles.formLabel}>{f.label}</Text>
                  <TextInput
                    style={styles.formInput}
                    value={(editForm as any)[f.key]}
                    onChangeText={v => setEditForm(p => ({ ...p, [f.key]: v }))}
                    keyboardType={f.keyboard as any}
                  />
                </View>
              ))}
              <View style={styles.formField}>
                <Text style={styles.formLabel}>Assign Doctor</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      style={[styles.planChip, !editForm.doctor_id && styles.planChipActive]}
                      onPress={() => setEditForm(p => ({ ...p, doctor_id: '' }))}
                    >
                      <Text style={[styles.planChipText, !editForm.doctor_id && styles.planChipTextActive]}>Unassigned</Text>
                    </Pressable>
                    {doctorList.map((d: any) => (
                      <Pressable
                        key={d.id}
                        style={[styles.planChip, editForm.doctor_id === d.id && styles.planChipActive]}
                        onPress={() => setEditForm(p => ({ ...p, doctor_id: d.id }))}
                      >
                        <Text style={[styles.planChipText, editForm.doctor_id === d.id && styles.planChipTextActive]}>{d.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              </View>
              <View style={styles.formField}>
                <Text style={styles.formLabel}>Notes</Text>
                <TextInput
                  style={[styles.formInput, { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
                  value={editForm.notes}
                  onChangeText={v => setEditForm(p => ({ ...p, notes: v }))}
                  multiline
                />
              </View>
              <Pressable style={[styles.submitBtn, updatePatient.isPending && { opacity: 0.6 }]} onPress={handleSaveEdit} disabled={updatePatient.isPending}>
                {updatePatient.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Save Changes</Text>}
              </Pressable>
            </ScrollView>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.detailCard}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Phone</Text>
                  <Text style={styles.detailValue}>{selected?.phone}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Doctor</Text>
                  <Text style={styles.detailValue}>{doctorList.find((d: any) => d.id === selected?.doctor_id)?.name || 'Unassigned'}</Text>
                </View>
                {!!selected?.notes && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Notes</Text>
                    <Text style={styles.detailValue}>{selected.notes}</Text>
                  </View>
                )}
              </View>

              {/* Additive, clinic-type-specific summary — see
                  usePatientTypeSummary. Purely informational; doesn't
                  change the core patient fields above. */}
              {!!typeSummary && (
                <View style={[styles.detailCard, { borderLeftWidth: 3, borderLeftColor: Colors.info }]}>
                  {typeSummary.type === 'dental' && (
                    <>
                      <Text style={styles.sectionLabel}>Tooth Chart Summary</Text>
                      {Object.keys(typeSummary.counts).length === 0 ? (
                        <Text style={styles.emptySub}>No tooth chart entries yet</Text>
                      ) : (
                        Object.entries(typeSummary.counts).map(([condition, count]) => (
                          <Text key={condition} style={styles.detailValue}>{condition.replace('_', ' ')}: {count as number}</Text>
                        ))
                      )}
                    </>
                  )}
                  {typeSummary.type === 'wellness' && (
                    <>
                      <Text style={styles.sectionLabel}>Active Package</Text>
                      {typeSummary.package ? (
                        <>
                          <Text style={styles.detailValue}>{typeSummary.package.package_name}</Text>
                          <Text style={styles.emptySub}>{typeSummary.package.sessions_used}/{typeSummary.package.total_sessions} used · expires {typeSummary.package.expires_at}</Text>
                        </>
                      ) : <Text style={styles.emptySub}>No active package</Text>}
                    </>
                  )}
                  {typeSummary.type === 'physio' && (
                    <>
                      <Text style={styles.sectionLabel}>Active Treatment Plan</Text>
                      {typeSummary.plan ? (
                        <>
                          <Text style={styles.detailValue}>{typeSummary.plan.plan_name}</Text>
                          {!!typeSummary.plan.goals && <Text style={styles.emptySub}>🎯 {typeSummary.plan.goals}</Text>}
                        </>
                      ) : <Text style={styles.emptySub}>No active treatment plan</Text>}
                    </>
                  )}
                  {typeSummary.type === 'gp' && (
                    <>
                      <Text style={styles.sectionLabel}>Latest Vitals</Text>
                      {typeSummary.vitals ? (
                        <Text style={styles.detailValue}>
                          {[typeSummary.vitals.blood_pressure && `BP ${typeSummary.vitals.blood_pressure}`, typeSummary.vitals.weight_kg && `${typeSummary.vitals.weight_kg}kg`, typeSummary.vitals.spo2_percent && `SpO2 ${typeSummary.vitals.spo2_percent}%`].filter(Boolean).join(' · ')}
                        </Text>
                      ) : <Text style={styles.emptySub}>No vitals recorded yet</Text>}
                      {typeSummary.chronicPlan && (
                        <Text style={[styles.emptySub, { marginTop: 4 }]}>Chronic care: {typeSummary.chronicPlan.condition_name}</Text>
                      )}
                    </>
                  )}
                  {typeSummary.type === 'skin' && typeSummary.package && (
                    <>
                      <Text style={styles.sectionLabel}>Latest Package</Text>
                      <Text style={styles.detailValue}>{typeSummary.package.package_name}</Text>
                      <Text style={styles.emptySub}>{typeSummary.package.sessions_used}/{typeSummary.package.total_sessions} sessions used</Text>
                    </>
                  )}
                </View>
              )}

              {clinicType === 'skin' && (
                <View style={[styles.formField, { marginTop: 4 }]}>
                  <Text style={styles.formLabel}>Treatment Given (optional)</Text>
                  <TextInput
                    style={styles.formInput}
                    value={visitTreatmentName}
                    onChangeText={setVisitTreatmentName}
                    placeholder="e.g. Chemical Peel — auto-sends matching care instructions"
                    placeholderTextColor={Colors.textMuted}
                  />
                </View>
              )}

              <Pressable
                style={[styles.submitBtn, { backgroundColor: Colors.info }, insertVisitLog.isPending && { opacity: 0.6 }]}
                onPress={handleLogVisit}
                disabled={insertVisitLog.isPending}
              >
                {insertVisitLog.isPending
                  ? <ActivityIndicator color="#fff" />
                  : <><Ionicons name="checkmark-circle-outline" size={18} color="#fff" /><Text style={[styles.submitBtnText, { color: '#fff' }]}>Log Visit Now</Text></>}
              </Pressable>

              <Text style={[styles.sectionLabel, { marginTop: 20 }]}>Visit History</Text>
              {visitLogs.length === 0 ? (
                <Text style={styles.emptySub}>No visits logged yet</Text>
              ) : (
                visitLogs.map((v: any) => (
                  <View key={v.id} style={styles.visitRow}>
                    <Ionicons name="time-outline" size={14} color={Colors.textMuted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.visitDate}>{new Date(v.visited_at).toLocaleString('en-IN')}</Text>
                      {!!v.notes && <Text style={styles.visitNotes}>{v.notes}</Text>}
                    </View>
                  </View>
                ))
              )}
              <View style={{ height: 40 }} />
            </ScrollView>
          )}
        </View>
      </Modal>

      <ImportModal
        visible={showImport}
        onClose={() => setShowImport(false)}
        clinicId={clinicId || ''}
        doctorList={doctorList}
      />

      <ConfirmModal
        visible={!!pendingDelete}
        title="Delete Patient"
        message={`Remove ${pendingDelete?.name} from your patient records?`}
        confirmLabel="Delete"
        destructive
        loading={deletePatient.isPending}
        onConfirm={() => {
          if (!pendingDelete) return;
          deletePatient.mutate(pendingDelete.id, {
            onSuccess: () => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              insertActivity.mutate({ clinic_id: clinicId || null, actor_name: user?.name || 'Staff', action: 'Deleted patient', details: pendingDelete.name });
              setPendingDelete(null);
              setSelected(null);
            },
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />

      {chatPatient && (
        <ChatModal
          visible={!!chatPatient}
          person={chatPatient}
          clinicId={clinicId || ''}
          userId={user?.id || ''}
          onClose={() => setChatPatient(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 10, alignItems: 'center' },
  alertChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1 },
  alertText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 10, marginBottom: 4, backgroundColor: Colors.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, height: 42 },
  searchInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, color: Colors.text },
  card: { backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: Colors.primaryMuted, alignItems: 'center', justifyContent: 'center' },
  cardAvatarText: { fontFamily: 'Inter_700Bold', fontSize: 16, color: Colors.primary },
  cardName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  cardPhone: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  waBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#25D36615', alignItems: 'center', justifyContent: 'center' },
  cardMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
  modal: { flex: 1, backgroundColor: Colors.background, padding: 20 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  modalTitle: { fontFamily: 'Inter_700Bold', fontSize: 20, color: Colors.text, flex: 1 },
  sectionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },
  formField: { gap: 6, marginBottom: 14 },
  formLabel: { fontFamily: 'Inter_500Medium', fontSize: 12, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  formInput: { backgroundColor: Colors.card, borderRadius: 12, height: 46, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 15, color: Colors.text, borderWidth: 1, borderColor: Colors.border },
  planChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.card, borderWidth: 1, borderColor: Colors.border, alignItems: 'center' },
  planChipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  planChipText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textSecondary },
  planChipTextActive: { color: Colors.primary },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, backgroundColor: Colors.dangerMuted, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.danger + '40' },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.danger, flex: 1 },
  submitBtn: { height: 50, backgroundColor: Colors.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 8 },
  submitBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#000' },
  detailCard: { backgroundColor: Colors.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: Colors.border, marginBottom: 16, gap: 12 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  detailLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.textMuted, width: 70 },
  detailValue: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.text, flex: 1 },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 12, backgroundColor: Colors.info + '10', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.info + '30' },
  infoTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.text, marginBottom: 4 },
  infoText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textSecondary, lineHeight: 18 },
  previewBox: { backgroundColor: Colors.primaryMuted, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: Colors.primary + '40', marginBottom: 14 },
  visitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  visitDate: { fontFamily: 'Inter_500Medium', fontSize: 13, color: Colors.text },
  visitNotes: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
});
