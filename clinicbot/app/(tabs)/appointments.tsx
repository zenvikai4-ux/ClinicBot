import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, Pressable, TextInput,
  Modal, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { usePatients, useDoctors, useInsertActivity, useClinicServices } from '@/lib/hooks';
import { useClinicType } from '@/context/ClinicTypeContext';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DatePicker } from '@/components/DatePicker';
import { Colors } from '@/constants/colors';
import { useTabBarHeight } from '@/lib/useTabBarHeight';
import * as Haptics from 'expo-haptics';

// ─────────────────────────────────────────────────────────────────────────
// Appointments — core screen, all clinic staff roles (spec: "Appointments
// board — daily view of scheduled and walk-in patients"). This is a
// genuinely NEW screen: GymApp had no scheduling concept at all, so there
// was nothing to rename here. Built fresh against the `appointments`
// table (see MIGRATIONS_CLINICBOT.sql).
//
// Local hooks (not in lib/hooks.ts) are kept here since this table is
// specific to this screen's board view; if other screens need it later
// it should move to lib/hooks.ts.
// ─────────────────────────────────────────────────────────────────────────

function useAppointments(clinicId?: string | null, dateStr?: string) {
  return useQuery({
    queryKey: ['appointments', clinicId, dateStr],
    enabled: !!clinicId,
    queryFn: async () => {
      let q = supabase.from('appointments').select('*').eq('clinic_id', clinicId!).order('scheduled_at');
      if (dateStr) {
        const start = `${dateStr}T00:00:00`;
        const end = `${dateStr}T23:59:59`;
        q = q.gte('scheduled_at', start).lte('scheduled_at', end);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

function useInsertAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (appt: any) => {
      const { data, error } = await supabase.from('appointments').insert(appt).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appointments'] }),
  });
}

function useUpdateAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('appointments').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appointments'] }),
  });
}

const STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  scheduled: { label: 'Scheduled', color: Colors.textMuted, icon: 'calendar-outline' },
  confirmed: { label: 'Confirmed', color: Colors.info, icon: 'checkmark-circle-outline' },
  checked_in: { label: 'Checked In', color: Colors.warning, icon: 'log-in-outline' },
  completed: { label: 'Completed', color: Colors.primary, icon: 'checkmark-done-outline' },
  cancelled: { label: 'Cancelled', color: Colors.danger, icon: 'close-circle-outline' },
  no_show: { label: 'No Show', color: Colors.danger, icon: 'alert-circle-outline' },
};

function today(): string { return new Date().toISOString().split('T')[0]; }

export default function AppointmentsScreen() {
  const { user } = useAuth();
  const tabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const clinicId = user?.role === 'super_admin' ? null : user?.clinic_id;

  const [dateStr, setDateStr] = useState(today());
  const { data: appointments = [], isLoading } = useAppointments(clinicId, dateStr);
  const { data: patients = [] } = usePatients(clinicId);
  const { data: doctors = [] } = useDoctors(clinicId);
  const insertAppointment = useInsertAppointment();
  const updateAppointment = useUpdateAppointment();
  const insertActivity = useInsertActivity();
  const { clinicType } = useClinicType();
  // "What's being booked" picker — clinic_services is generic, so this
  // works the same way for any clinic type that has services defined,
  // without hardcoding which types get to see it.
  const { data: clinicServices = [] } = useClinicServices(clinicId);

  const [showAdd, setShowAdd] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState({
    patient_id: '', patient_name: '', patient_phone: '',
    doctor_id: '', time: '10:00', appointment_type: 'in_clinic' as 'in_clinic' | 'home_visit',
    service_name: '',
  });
  const [formError, setFormError] = useState('');

  const sorted = useMemo(
    () => [...appointments].sort((a: any, b: any) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime()),
    [appointments]
  );

  const resetForm = () => {
    setForm({ patient_id: '', patient_name: '', patient_phone: '', doctor_id: '', time: '10:00', appointment_type: 'in_clinic', service_name: '' });
    setFormError('');
  };

  const handleAdd = () => {
    setFormError('');
    const usingExisting = !!form.patient_id;
    if (!usingExisting && (!form.patient_name.trim() || !form.patient_phone.trim())) {
      setFormError('Select a patient or enter walk-in name and phone');
      return;
    }
    const [hh, mm] = form.time.split(':').map(Number);
    const scheduledAt = new Date(`${dateStr}T00:00:00`);
    scheduledAt.setHours(hh || 10, mm || 0);

    insertAppointment.mutate({
      clinic_id: clinicId,
      patient_id: form.patient_id || null,
      patient_name: usingExisting ? null : form.patient_name.trim(),
      patient_phone: usingExisting ? null : form.patient_phone.trim(),
      doctor_id: form.doctor_id || null,
      scheduled_at: scheduledAt.toISOString(),
      appointment_type: form.appointment_type,
      service_name: form.service_name || null,
      status: 'scheduled',
    }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowAdd(false);
        resetForm();
        insertActivity.mutate({
          clinic_id: clinicId,
          actor_name: user?.name || 'Staff',
          action: 'Booked appointment',
          details: usingExisting ? patients.find((p: any) => p.id === form.patient_id)?.name : form.patient_name,
        });
      },
      onError: (e: any) => setFormError(e.message),
    });
  };

  const handleStatusChange = (status: string) => {
    if (!selected) return;
    updateAppointment.mutate({ id: selected.id, status }, {
      onSuccess: () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setSelected(null);
      },
    });
  };

  const displayName = (appt: any) => appt.patient_name || patients.find((p: any) => p.id === appt.patient_id)?.name || 'Patient';
  const doctorName = (appt: any) => doctors.find((d: any) => d.id === appt.doctor_id)?.name;

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Appointments"
        subtitle={`${appointments.length} on ${dateStr === today() ? 'today' : dateStr}`}
        rightAction={{
          icon: <Ionicons name="add" size={22} color={Colors.primary} />,
          onPress: () => { Haptics.selectionAsync(); setShowAdd(true); },
        }}
      />

      <View style={styles.dateRow}>
        <DatePicker value={dateStr} onChange={setDateStr} />
        {dateStr !== today() && (
          <Pressable style={styles.todayBtn} onPress={() => setDateStr(today())}>
            <Text style={styles.todayBtnText}>Today</Text>
          </Pressable>
        )}
      </View>

      {/* GP clinics run mostly on walk-ins rather than scheduled slots —
          surface a direct shortcut to the Token Queue instead of asking
          staff to book a time slot for every walk-in patient. */}
      {clinicType === 'gp' && (
        <Pressable style={styles.gpQueueBanner} onPress={() => router.push('/(tabs)/type-primary' as any)}>
          <Ionicons name="time-outline" size={16} color={Colors.info} />
          <Text style={styles.gpQueueBannerText}>Walk-in patient? Use the Token Queue instead of booking a time slot.</Text>
          <Ionicons name="chevron-forward" size={14} color={Colors.info} />
        </Pressable>
      )}

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={(item: any) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: tabBarHeight + 20, gap: 10 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="calendar-outline" size={40} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No appointments for this day</Text>
              <Text style={styles.emptySub}>Tap + to schedule one</Text>
            </View>
          }
          renderItem={({ item }: { item: any }) => {
            const meta = STATUS_META[item.status] ?? STATUS_META.scheduled;
            const time = new Date(item.scheduled_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
            return (
              <Pressable style={styles.card} onPress={() => setSelected(item)}>
                <View style={styles.timeCol}>
                  <Text style={styles.timeText}>{time}</Text>
                  {item.appointment_type === 'home_visit' && (
                    <Ionicons name="home-outline" size={12} color={Colors.warning} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.patientName}>{displayName(item)}</Text>
                  {!!item.service_name && <Text style={styles.doctorName}>{item.service_name}</Text>}
                  {!!doctorName(item) && <Text style={styles.doctorName}>{doctorName(item)}</Text>}
                </View>
                <View style={[styles.statusBadge, { backgroundColor: meta.color + '20', borderColor: meta.color + '50' }]}>
                  <Ionicons name={meta.icon as any} size={12} color={meta.color} />
                  <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {/* Add appointment modal */}
      <Modal visible={showAdd} animationType="slide" presentationStyle="formSheet" onRequestClose={() => { setShowAdd(false); resetForm(); }}>
        <View style={[styles.modal, { paddingTop: insets.top + 16 }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Book Appointment</Text>
            <Pressable onPress={() => { setShowAdd(false); resetForm(); }}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>Patient</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  style={[styles.chip, !form.patient_id && styles.chipActive]}
                  onPress={() => setForm(p => ({ ...p, patient_id: '' }))}
                >
                  <Text style={[styles.chipText, !form.patient_id && styles.chipTextActive]}>Walk-in (new)</Text>
                </Pressable>
                {patients.map((p: any) => (
                  <Pressable
                    key={p.id}
                    style={[styles.chip, form.patient_id === p.id && styles.chipActive]}
                    onPress={() => setForm(prev => ({ ...prev, patient_id: p.id }))}
                  >
                    <Text style={[styles.chipText, form.patient_id === p.id && styles.chipTextActive]}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            {!form.patient_id && (
              <>
                <View style={styles.formField}>
                  <Text style={styles.formLabel}>Walk-in Name *</Text>
                  <TextInput
                    style={styles.formInput}
                    value={form.patient_name}
                    onChangeText={v => setForm(p => ({ ...p, patient_name: v }))}
                    placeholder="Patient name"
                    placeholderTextColor={Colors.textMuted}
                  />
                </View>
                <View style={styles.formField}>
                  <Text style={styles.formLabel}>Phone *</Text>
                  <TextInput
                    style={styles.formInput}
                    value={form.patient_phone}
                    onChangeText={v => setForm(p => ({ ...p, patient_phone: v }))}
                    placeholder="+91 98765 43210"
                    placeholderTextColor={Colors.textMuted}
                    keyboardType="phone-pad"
                  />
                </View>
              </>
            )}

            <Text style={styles.sectionLabel}>Doctor</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable
                  style={[styles.chip, !form.doctor_id && styles.chipActive]}
                  onPress={() => setForm(p => ({ ...p, doctor_id: '' }))}
                >
                  <Text style={[styles.chipText, !form.doctor_id && styles.chipTextActive]}>Any</Text>
                </Pressable>
                {doctors.map((d: any) => (
                  <Pressable
                    key={d.id}
                    style={[styles.chip, form.doctor_id === d.id && styles.chipActive]}
                    onPress={() => setForm(prev => ({ ...prev, doctor_id: d.id }))}
                  >
                    <Text style={[styles.chipText, form.doctor_id === d.id && styles.chipTextActive]}>{d.name}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            {clinicServices.length > 0 && (
              <View style={styles.formField}>
                <Text style={styles.formLabel}>Service / Treatment (optional)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Pressable
                      style={[styles.chip, !form.service_name && styles.chipActive]}
                      onPress={() => setForm(p => ({ ...p, service_name: '' }))}
                    >
                      <Text style={[styles.chipText, !form.service_name && styles.chipTextActive]}>None</Text>
                    </Pressable>
                    {clinicServices.map((svc: any) => (
                      <Pressable
                        key={svc.id}
                        style={[styles.chip, form.service_name === svc.name && styles.chipActive]}
                        onPress={() => setForm(p => ({ ...p, service_name: svc.name }))}
                      >
                        <Text style={[styles.chipText, form.service_name === svc.name && styles.chipTextActive]}>{svc.name}{svc.duration ? ` (${svc.duration})` : ''}</Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              </View>
            )}

            <View style={styles.formField}>
              <Text style={styles.formLabel}>Time (24hr)</Text>
              <TextInput
                style={styles.formInput}
                value={form.time}
                onChangeText={v => setForm(p => ({ ...p, time: v }))}
                placeholder="10:00"
                placeholderTextColor={Colors.textMuted}
              />
            </View>

            <Text style={styles.sectionLabel}>Type</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              {([
                { key: 'in_clinic', label: 'In Clinic' },
                { key: 'home_visit', label: 'Home Visit' },
              ] as const).map(t => (
                <Pressable
                  key={t.key}
                  style={[styles.chip, { flex: 1, alignItems: 'center' }, form.appointment_type === t.key && styles.chipActive]}
                  onPress={() => setForm(p => ({ ...p, appointment_type: t.key }))}
                >
                  <Text style={[styles.chipText, form.appointment_type === t.key && styles.chipTextActive]}>{t.label}</Text>
                </Pressable>
              ))}
            </View>

            {!!formError && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={14} color={Colors.danger} />
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            )}

            <Pressable style={[styles.submitBtn, insertAppointment.isPending && { opacity: 0.6 }]} onPress={handleAdd} disabled={insertAppointment.isPending}>
              {insertAppointment.isPending ? <ActivityIndicator color="#000" /> : <Text style={styles.submitBtnText}>Book Appointment</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>

      {/* Status change modal */}
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.statusOverlay} onPress={() => setSelected(null)}>
          <Pressable style={styles.statusSheet} onPress={e => e.stopPropagation()}>
            <Text style={styles.statusSheetTitle}>{selected ? displayName(selected) : ''}</Text>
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
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  todayBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: Colors.primaryMuted, borderWidth: 1, borderColor: Colors.primary + '40' },
  todayBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: Colors.primary },
  gpQueueBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, backgroundColor: Colors.info + '10', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: Colors.info + '30' },
  gpQueueBannerText: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.info, flex: 1 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: Colors.border },
  timeCol: { alignItems: 'center', gap: 4, width: 56 },
  timeText: { fontFamily: 'Inter_700Bold', fontSize: 13, color: Colors.text },
  patientName: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: Colors.text },
  doctorName: { fontFamily: 'Inter_400Regular', fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 11 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 8 },
  emptyText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: Colors.text },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, color: Colors.textMuted },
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
