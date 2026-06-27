import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';

// Global flag to suppress auth state changes during STAFF creation
// (doctor/receptionist signup) — never used for patients, since patients
// never get an auth account at all.
export let suppressAuthEvents = false;
export const setSuppressAuthEvents = (val: boolean) => { suppressAuthEvents = val; };

// ── CLINICS (was: gyms) ─────────────────────────────────────────────────
export function useClinics() {
  return useQuery({
    queryKey: ['clinics'],
    queryFn: async () => {
      const { data, error } = await supabase.from('clinics').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Single-clinic fetch — used by clinic_admin/doctor/receptionist screens
// that only need their own clinic's record, avoiding the need to pull
// every clinic in the system the way useClinics() does for Super Admin.
export function useClinic(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('clinics').select('*').eq('id', clinicId!).single();
      if (error) throw error;
      return data;
    },
  });
}

export function useUpdateClinic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('clinics').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinics'] }),
  });
}

export function useDeleteClinic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('clinics').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinics'] }),
  });
}

// ── CLINIC STATS (doctor + patient count per clinic) ────────────────────
export function useClinicStats(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_stats', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const [{ count: doctorCount }, { count: receptionistCount }, { count: patientCount }] = await Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('clinic_id', clinicId!).eq('role', 'doctor'),
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('clinic_id', clinicId!).eq('role', 'receptionist'),
        supabase.from('patients').select('*', { count: 'exact', head: true }).eq('clinic_id', clinicId!),
      ]);
      return {
        doctorCount: doctorCount ?? 0,
        receptionistCount: receptionistCount ?? 0,
        patientCount: patientCount ?? 0,
      };
    },
  });
}

// ── PATIENT ENQUIRIES (was: leads) ───────────────────────────────────────
export function usePatientEnquiries(clinicId?: string | null) {
  return useQuery({
    queryKey: ['patient_enquiries', clinicId],
    queryFn: async () => {
      let q = supabase.from('patient_enquiries').select('*').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPatientEnquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (enquiry: any) => {
      // Server-side duplicate check: if an enquiry with same phone+clinic
      // already exists, surface that instead of creating a duplicate.
      if (enquiry.phone && enquiry.clinic_id) {
        const normalizedPhone = enquiry.phone.replace(/\s+/g, '');
        const { data: existing } = await supabase
          .from('patient_enquiries')
          .select('id')
          .eq('clinic_id', enquiry.clinic_id)
          .ilike('phone', normalizedPhone)
          .maybeSingle();
        if (existing) throw new Error('An enquiry with this phone number already exists.');
      }
      const { data, error } = await supabase.from('patient_enquiries').insert(enquiry).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patient_enquiries'] }),
  });
}

export function useUpdatePatientEnquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('patient_enquiries').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patient_enquiries'] }),
  });
}

export function useDeletePatientEnquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('patient_enquiries').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patient_enquiries'] }),
  });
}

// Enquiry conversations (AI chat history) — was: lead_conversations
export function useEnquiryConversations(enquiryId?: string | null) {
  return useQuery({
    queryKey: ['enquiry_conversations', enquiryId],
    enabled: !!enquiryId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('enquiry_conversations')
        .select('*')
        .eq('enquiry_id', enquiryId!)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 5000,
  });
}

export function useInsertEnquiryConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (msg: { enquiry_id: string; clinic_id: string; role: string; message: string }) => {
      const { data, error } = await supabase.from('enquiry_conversations').insert(msg).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['enquiry_conversations', vars.enquiry_id] }),
  });
}

// ── WHATSAPP SEND (calls the ClinicBot backend server — see schema doc) ──
export function useSendWhatsAppMessage() {
  return useMutation({
    mutationFn: async ({ phone, message, clinicId }: { phone: string; message: string; clinicId: string }) => {
      const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
      const res = await fetch(`${CLINICBOT_SERVER}/send-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, message, clinic_id: clinicId }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to send message');
      }
      return res.json();
    },
  });
}

// ── DIRECT MESSAGES (receptionist <-> patient WhatsApp inbox) ───────────
export function useDirectMessages(phone?: string | null, clinicId?: string | null) {
  return useQuery({
    queryKey: ['direct_messages', phone, clinicId],
    enabled: !!phone && !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('direct_messages')
        .select('*')
        .eq('clinic_id', clinicId!)
        .eq('to_phone', phone!)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 5000,
  });
}

export function useInsertDirectMessage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (msg: { clinic_id: string; from_id?: string; to_phone: string; message: string; direction: string }) => {
      const { data, error } = await supabase.from('direct_messages').insert(msg).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['direct_messages', vars.to_phone, vars.clinic_id] }),
  });
}

// ── CLINIC KNOWLEDGE BASE (was: gym_knowledge_base) ──────────────────────
export function useClinicKnowledge(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_knowledge', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clinic_knowledge_base')
        .select('*')
        .eq('clinic_id', clinicId!)
        .single();
      if (error && error.code !== 'PGRST116') throw error;
      return data ?? null;
    },
  });
}

export function useUpsertClinicKnowledge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (knowledge: any) => {
      const { data, error } = await supabase
        .from('clinic_knowledge_base')
        .upsert(knowledge, { onConflict: 'clinic_id' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['clinic_knowledge', vars.clinic_id] }),
  });
}

// ── CLINIC AUTOMATION CONFIG (was: gym_automation_config) ────────────────
export function useClinicAutomationConfig(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_automation_config', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clinic_automation_config')
        .select('*')
        .eq('clinic_id', clinicId!)
        .single();
      if (error && error.code !== 'PGRST116') throw error;
      return data ?? null;
    },
  });
}

export function useUpsertClinicAutomationConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (config: any) => {
      const { data, error } = await supabase
        .from('clinic_automation_config')
        .upsert(config, { onConflict: 'clinic_id' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['clinic_automation_config', vars.clinic_id] }),
  });
}

// ── PATIENTS (was: members) ──────────────────────────────────────────────
export function usePatients(clinicId?: string | null) {
  return useQuery({
    queryKey: ['patients', clinicId],
    queryFn: async () => {
      let q = supabase
        .from('patients')
        .select('*')
        .order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patient: any) => {
      const { data, error } = await supabase.from('patients').insert(patient).select().single();
      if (error) throw error;
      // Trigger welcome WhatsApp message via the ClinicBot backend server
      if (data?.id && patient.clinic_id) {
        const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
        fetch(`${CLINICBOT_SERVER}/patient/welcome`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patient_id: data.id, clinic_id: patient.clinic_id }),
        }).catch(e => console.warn('Welcome message trigger failed:', e.message));
      }
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patients'] }),
  });
}

export function useUpdatePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('patients').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patients'] }),
  });
}

export function useDeletePatient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('patients').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patients'] }),
  });
}

// ── DOCTORS (was: trainers — profiles with role='doctor') ───────────────
export function useDoctors(clinicId?: string | null) {
  return useQuery({
    queryKey: ['doctors', clinicId],
    queryFn: async () => {
      let q = supabase
        .from('profiles')
        .select('*')
        .eq('role', 'doctor')
        .order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ── RECEPTIONISTS (profiles with role='receptionist') ───────────────────
export function useReceptionists(clinicId?: string | null) {
  return useQuery({
    queryKey: ['receptionists', clinicId],
    queryFn: async () => {
      let q = supabase
        .from('profiles')
        .select('*')
        .eq('role', 'receptionist')
        .order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ── PROFILES ──────────────────────────────────────────────────────────
export function useProfiles(clinicId?: string | null) {
  return useQuery({
    queryKey: ['profiles', clinicId],
    queryFn: async () => {
      let q = supabase.from('profiles').select('*').order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ── PATIENTS ASSIGNED TO A DOCTOR (was: useClientProfiles) ───────────────
// Returns the doctor's own patients (or all clinic patients for admin/
// receptionist), without any patient-self-service profile data attached —
// that no longer exists. Each clinic type builds its own clinical record
// tables on top of `patients`, keyed by patient_id.
export function useDoctorPatients(clinicId?: string | null, doctorId?: string | null) {
  return useQuery({
    queryKey: ['doctor_patients', clinicId, doctorId],
    queryFn: async () => {
      let q = supabase
        .from('patients')
        .select('*')
        .order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (doctorId) q = q.eq('doctor_id', doctorId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ── ACTIVITY LOG ──────────────────────────────────────────────────────
export function useActivityLog(clinicId?: string | null) {
  return useQuery({
    queryKey: ['activity_log', clinicId],
    queryFn: async () => {
      let q = supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(50);
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertActivity() {
  return useMutation({
    mutationFn: async (activity: { clinic_id?: string | null; actor_name: string; action: string; details?: string | null }) => {
      const { error } = await supabase.from('activity_log').insert(activity);
      if (error) throw error;
    },
  });
}

// ── INVOICES (clinic SUBSCRIPTION invoices — Zenvik billing the clinic,
// NOT patient billing. See patient_invoices below for patient billing.) ──
export function useInvoices() {
  return useQuery({
    queryKey: ['invoices'],
    retry: 1,
    queryFn: async () => {
      let { data, error } = await supabase
        .from('invoices')
        .select('*, clinic:clinics(id, name)')
        .order('created_at', { ascending: false });
      if (!error) return data ?? [];

      const res2 = await supabase
        .from('invoices')
        .select('*')
        .order('created_at', { ascending: false });
      if (!res2.error) return res2.data ?? [];

      if (
        res2.error.message?.includes('does not exist') ||
        res2.error.code === '42P01' ||
        res2.error.code === 'PGRST116'
      ) {
        return [];
      }
      throw res2.error;
    },
  });
}

export function useInsertInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (invoice: any) => {
      const { data, error } = await supabase.from('invoices').insert(invoice).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invoices'] }),
  });
}

export function useUpdateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('invoices').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invoices'] }),
  });
}

// ── PATIENT INVOICES (NEW — Billing & Payments core screen per spec) ─────
// This did not exist in GymApp at all. GymApp only billed the gym owner
// for the platform subscription; it never billed members for anything.
// ClinicBot needs patient-level billing (invoice generation, payment
// status, history per patient) as a universal core screen.
export function usePatientInvoices(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['patient_invoices', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('patient_invoices').select('*').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPatientInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (invoice: {
      clinic_id: string; patient_id: string; amount: number;
      description?: string; status?: string;
    }) => {
      const { data, error } = await supabase
        .from('patient_invoices')
        .insert({ status: 'pending', ...invoice })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patient_invoices'] }),
  });
}

export function useUpdatePatientInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('patient_invoices').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patient_invoices'] }),
  });
}

// ── CLINIC SUBSCRIPTIONS (was: gym_subscriptions) ────────────────────────
export function useClinicSubscriptions() {
  return useQuery({
    queryKey: ['clinic_subscriptions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clinic_subscriptions')
        .select('*, clinic:clinics(id, name)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertClinicSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sub: any) => {
      const { data, error } = await supabase.from('clinic_subscriptions').insert(sub).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinic_subscriptions'] }),
  });
}

export function useUpdateClinicSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('clinic_subscriptions').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinic_subscriptions'] }),
  });
}

export function useUpsertClinicSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      clinic_id: string; start_date: string; end_date: string;
      amount: number; plan: string;
    }) => {
      const { data, error } = await supabase
        .from('clinic_subscriptions')
        .upsert({
          clinic_id: params.clinic_id,
          plan: params.plan,
          amount: params.amount,
          status: 'active',
          start_date: params.start_date,
          end_date: params.end_date,
        }, { onConflict: 'clinic_id' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinic_subscriptions'] }),
  });
}

export function useDeleteClinicSubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('clinic_subscriptions').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinic_subscriptions'] }),
  });
}

export function useClinicSubscriptionByClinic(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_subscription_single', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clinic_subscriptions')
        .select('*')
        .eq('clinic_id', clinicId!)
        .order('created_at', { ascending: false })
        .limit(1);
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}

// ── MODULES (global module catalog — unchanged) ──────────────────────────
export function useModules() {
  return useQuery({
    queryKey: ['modules'],
    queryFn: async () => {
      const { data, error } = await supabase.from('modules').select('*').order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ── CLINIC MODULES (was: gym_modules) — Super Admin assigns, Clinic Admin
// reads only. Service version: confirmed, matches existing pattern. ──────
export function useClinicModules(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_modules', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clinic_modules')
        .select('*, module:modules(id, name, description)')
        .eq('clinic_id', clinicId!);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useUpsertClinicModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clinic_id, module_id, is_enabled }: { clinic_id: string; module_id: string; is_enabled: boolean }) => {
      const { data, error } = await supabase
        .from('clinic_modules')
        .upsert({ clinic_id, module_id, is_enabled }, { onConflict: 'clinic_id,module_id' })
        .select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['clinic_modules', vars.clinic_id] });
      qc.invalidateQueries({ queryKey: ['clinic_module_price', vars.clinic_id] });
    },
  });
}

// ── ENABLED MODULE NAMES FOR A CLINIC (was: useEnabledModules) ───────────
export function useEnabledModules(clinicId?: string | null) {
  return useQuery({
    queryKey: ['enabled_modules', clinicId],
    enabled: !!clinicId,
    staleTime: 60000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clinic_modules')
        .select('is_enabled, module:modules(name)')
        .eq('clinic_id', clinicId!)
        .eq('is_enabled', true);
      if (error) throw error;
      const names = new Set((data ?? []).map((cm: any) => cm.module?.name ?? ''));
      return names;
    },
  });
}

export function useInsertModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (mod: { name: string; description?: string; price: number }) => {
      const { data, error } = await supabase.from('modules').insert(mod).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['modules'] }),
  });
}

export function useDeleteModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('modules').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['modules'] }),
  });
}

export function useUpdateModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; name?: string; description?: string; price?: number }) => {
      const { data, error } = await supabase.from('modules').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['modules'] }),
  });
}

// ── CLINIC MODULE PRICE TOTAL (was: useGymModulePrice) ────────────────────
export function useClinicModulePrice(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_module_price', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clinic_modules')
        .select('is_enabled, module:modules(id, price)')
        .eq('clinic_id', clinicId!)
        .eq('is_enabled', true);
      if (error) throw error;
      const total = (data ?? []).reduce((sum: number, cm: any) => sum + (cm.module?.price ?? 0), 0);
      return total;
    },
  });
}

// ── AUTO GENERATE CLINIC SUBSCRIPTION INVOICE ────────────────────────────
export function useAutoInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clinic_id, amount, description }: { clinic_id: string; amount: number; description?: string }) => {
      const now = new Date();
      const due = new Date(now);
      due.setDate(due.getDate() + 30);
      const insertData: any = {
        clinic_id,
        amount,
        status: 'pending',
        due_date: due.toISOString().split('T')[0],
      };
      if (description) insertData.description = description;
      const { data, error } = await supabase.from('invoices').insert(insertData).select().single();
      if (error) {
        if (error.message?.includes('description') || error.code === '42703') {
          const { data: data2, error: error2 } = await supabase.from('invoices').insert({
            clinic_id, amount, status: 'pending', due_date: due.toISOString().split('T')[0],
          }).select().single();
          if (error2) throw error2;
          return data2;
        }
        throw error;
      }
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invoices'] }),
  });
}

export function useLatestInvoice(clinicId?: string | null) {
  return useQuery({
    queryKey: ['latest_invoice', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('*')
        .eq('clinic_id', clinicId!)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

// ── WHATSAPP LOGS ──────────────────────────────────────────────────────
export function useWhatsappLogs() {
  return useQuery({
    queryKey: ['whatsapp_logs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('whatsapp_logs')
        .select('*, clinic:clinics(id, name)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertWhatsappLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (log: { clinic_id: string; message: string; phone?: string; status?: string }) => {
      const { data, error } = await supabase.from('whatsapp_logs').insert(log).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['whatsapp_logs'] }),
  });
}

// ── WHATSAPP TEMPLATES (per clinic-type trigger templates) ───────────────
export function useWhatsappTemplates(clinicType?: string | null) {
  return useQuery({
    queryKey: ['whatsapp_templates', clinicType],
    queryFn: async () => {
      let q = supabase.from('whatsapp_templates').select('*').order('created_at');
      if (clinicType) q = q.or(`clinic_type.eq.${clinicType},clinic_type.is.null`);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useUpdateWhatsappTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase
        .from('whatsapp_templates')
        .update(update)
        .eq('id', id)
        .select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['whatsapp_templates'] }),
  });
}

// ── STAFF NOTIFICATIONS (was: notifications — patient/member_id removed,
// recipient is now always a staff profile id or clinic-wide) ────────────
export function useStaffNotifications(profileId?: string | null, clinicId?: string | null) {
  return useQuery({
    queryKey: ['staff_notifications', profileId, clinicId],
    enabled: !!(profileId || clinicId),
    queryFn: async () => {
      let q = supabase
        .from('staff_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (profileId && clinicId) {
        // Staff member: see notifications addressed to them OR clinic-wide
        q = q.or(`recipient_id.eq.${profileId},and(clinic_id.eq.${clinicId},recipient_id.is.null)`);
      } else if (clinicId) {
        // Admin: see all clinic notifications
        q = q.eq('clinic_id', clinicId);
      } else if (profileId) {
        q = q.eq('recipient_id', profileId);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 10000,
  });
}

export function useInsertStaffNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (notif: { clinic_id?: string; recipient_id?: string; title: string; body: string; type?: string }) => {
      const { data, error } = await supabase.from('staff_notifications').insert(notif).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff_notifications'] }),
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clinicId, profileId }: { clinicId?: string | null; profileId?: string | null }) => {
      let query = supabase.from('staff_notifications').update({ is_read: true }).eq('is_read', false);
      if (clinicId) query = (query as any).eq('clinic_id', clinicId);
      if (profileId) query = (query as any).eq('recipient_id', profileId);
      const { error } = await query;
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff_notifications'] }),
  });
}

// ── SUPPORT QUERIES (was: queries — staff raising a question to admin) ──
export function useSupportQueries(clinicId?: string | null, isAdmin?: boolean) {
  return useQuery({
    queryKey: ['support_queries', clinicId, isAdmin],
    queryFn: async () => {
      let q = supabase.from('support_queries').select('*').order('created_at', { ascending: false });
      if (!isAdmin && clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertSupportQuery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (query: { clinic_id?: string; sender_name: string; sender_role: string; message: string; recipient?: string }) => {
      const { data, error } = await supabase.from('support_queries').insert(query).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['support_queries'] }),
  });
}

export function useUpdateSupportQuery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('support_queries').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['support_queries'] }),
  });
}

// ── WHATSAPP BROADCAST (Patient Campaign — was: useBroadcastWhatsApp) ────
// Sends a targeted WhatsApp message to a segmented patient list, via the
// ClinicBot backend server (Meta WABA call happens server-side).
export function useClinicBroadcastUsage(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_broadcast_usage', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const { count, error } = await supabase
        .from('whatsapp_logs')
        .select('id', { count: 'exact', head: true })
        .eq('clinic_id', clinicId!)
        .is('phone', null) // null phone = broadcast/campaign log entry, not 1:1
        .gte('created_at', monthStart);
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 10000,
  });
}

export function useBroadcastWhatsApp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      clinic_id,
      sender_name,
      message,
      broadcasts_per_month,
      broadcasts_used,
    }: {
      clinic_id: string;
      sender_name: string;
      message: string;
      broadcasts_per_month?: number;
      broadcasts_used?: number;
    }) => {
      const limit = broadcasts_per_month ?? 1;
      const used = broadcasts_used ?? 0;
      if (used >= limit) {
        const err: any = new Error('LIMIT_REACHED');
        err.isLimitReached = true;
        err.limit = limit;
        throw err;
      }

      const { data: patients } = await supabase
        .from('patients')
        .select('name, phone')
        .eq('clinic_id', clinic_id)
        .not('phone', 'is', null);
      const recipients = (patients || [])
        .filter((p: any) => p.phone)
        .map((p: any) => ({ name: p.name || 'Patient', phone: p.phone }));

      if (recipients.length === 0) throw new Error('No patients found with phone numbers');

      const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
      const res = await fetch(`${CLINICBOT_SERVER}/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clinic_id, message, recipients }),
      });

      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Broadcast failed');
      }

      const serverResult = await res.json(); // { success, sent, failed, total }

      const { data, error } = await supabase
        .from('whatsapp_logs')
        .insert({
          clinic_id, message, status: 'sent',
          recipient_type: 'patients', sender_name, phone: null,
        })
        .select()
        .single();

      if (error) throw error;
      return { ...data, sent: serverResult.sent, failed: serverResult.failed, total: serverResult.total };
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ['whatsapp_logs'] });
      qc.invalidateQueries({ queryKey: ['clinic_broadcast_usage', vars.clinic_id] });
    },
  });
}

// ── INSERT DOCTOR / RECEPTIONIST WITH SIGNUP (was: useInsertTrainer) ─────
// Creates a staff auth account. NEVER used for patients — patients have
// no parameter path into this function and never appear in `profiles`.
export function useInsertStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      clinic_id: string; name: string; email: string;
      password: string; phone?: string; role: 'doctor' | 'receptionist';
      specialization?: string;
    }) => {
      const { data: { session: adminSession } } = await supabase.auth.getSession();
      const adminAccess = adminSession?.access_token;
      const adminRefresh = adminSession?.refresh_token;

      setSuppressAuthEvents(true);
      let userId: string | undefined;
      try {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: params.email,
          password: params.password,
          options: { data: { name: params.name } },
        });
        if (signUpError && !signUpError.message.toLowerCase().includes('already')) throw signUpError;

        userId = signUpData?.user?.id;

        if (userId || params.email) {
          await supabase.rpc('confirm_user_email' as any, { user_email: params.email });
        }

        if (userId) {
          await supabase.from('profiles').upsert({
            id: userId, name: params.name, email: params.email,
            role: params.role, clinic_id: params.clinic_id,
            phone: params.phone || null,
            specialization: params.specialization || null,
          });
        }

        if (adminAccess && adminRefresh) {
          await supabase.auth.setSession({ access_token: adminAccess, refresh_token: adminRefresh });
        }
      } finally {
        setSuppressAuthEvents(false);
      }

      return { userId };
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ['doctors'] });
      qc.invalidateQueries({ queryKey: ['receptionists'] });
      qc.invalidateQueries({ queryKey: ['profiles'] });
    },
  });
}

// ── BULK IMPORT PATIENTS (was: useBulkImportMembers) ─────────────────────
// NOTE: no credential/login creation step — patients never get logins.
export function useBulkImportPatients() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      clinic_id: string;
      rows: Array<{
        name: string;
        phone: string;
        doctor_name?: string;
      }>;
      doctorList: any[];
    }) => {
      const results = { success: 0, failed: 0, errors: [] as string[] };

      for (const row of params.rows) {
        try {
          if (!row.name || !row.phone) {
            results.failed++;
            results.errors.push(`Row skipped: missing name or phone`);
            continue;
          }
          let doctor_id = null;
          if (row.doctor_name) {
            const doctor = params.doctorList.find((d: any) =>
              d.name?.toLowerCase() === row.doctor_name!.toLowerCase()
            );
            if (doctor) doctor_id = doctor.id;
          }
          const { error } = await supabase.from('patients').insert({
            name: row.name.trim(),
            phone: row.phone.trim(),
            doctor_id,
            clinic_id: params.clinic_id,
          });
          if (error) {
            results.failed++;
            results.errors.push(`${row.name}: ${error.message}`);
          } else {
            results.success++;
          }
        } catch (e: any) {
          results.failed++;
          results.errors.push(`${row.name}: ${e.message}`);
        }
      }
      return results;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['patients'] }),
  });
}

export function useBulkImportStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      clinic_id: string;
      role: 'doctor' | 'receptionist';
      rows: Array<{ name: string; phone: string; email?: string; specialization?: string }>;
    }) => {
      const results = { success: 0, failed: 0, errors: [] as string[] };
      for (const row of params.rows) {
        try {
          if (!row.name || !row.phone) {
            results.failed++;
            results.errors.push(`Row skipped: missing name or phone`);
            continue;
          }
          const systemEmail = row.email || `${params.role}_${Date.now()}_${Math.random().toString(36).slice(2)}@clinicbot.local`;
          const systemPassword = `sys_${Date.now()}_${Math.random().toString(36).slice(2)}`;
          const { data: { session: adminSession } } = await supabase.auth.getSession();
          const adminAccess = adminSession?.access_token;
          const adminRefresh = adminSession?.refresh_token;
          const { data: signUpData } = await supabase.auth.signUp({ email: systemEmail, password: systemPassword });
          if (adminAccess && adminRefresh) await supabase.auth.setSession({ access_token: adminAccess, refresh_token: adminRefresh });
          const userId = signUpData?.user?.id;
          if (userId) {
            await supabase.rpc('confirm_user_email' as any, { user_email: systemEmail });
            const { error } = await supabase.from('profiles').upsert({
              id: userId, name: row.name.trim(), email: systemEmail,
              role: params.role, clinic_id: params.clinic_id,
              specialization: row.specialization || null,
            });
            if (error) { results.failed++; results.errors.push(`${row.name}: ${error.message}`); }
            else results.success++;
          }
        } catch (e: any) {
          results.failed++;
          results.errors.push(`${row.name}: ${e.message}`);
        }
      }
      return results;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['doctors'] });
      qc.invalidateQueries({ queryKey: ['receptionists'] });
    },
  });
}

// ── VISIT LOGS (NEW — was implicitly "Attendance/check-in" in GymApp,
// which didn't actually exist as a real feature there. Spec maps
// Attendance -> Visit/Consultation Log, so this is a genuinely new
// universal table: one row per patient visit/consultation.) ─────────────
export function useVisitLogs(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['visit_logs', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('visit_logs').select('*').order('visited_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertVisitLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (log: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      notes?: string; visited_at?: string;
      /** Optional — Skin clinics only. If provided, auto-sends a matching
          care_instructions template via WhatsApp when the visit is logged
          (spec: "auto-send on visit close"). Matches by treatment_name;
          falls back to the generic template (treatment_name IS NULL) if
          no exact match exists. Silently does nothing if neither exists. */
      treatment_name?: string;
    }) => {
      const { treatment_name, ...logFields } = log;
      const { data, error } = await supabase
        .from('visit_logs')
        .insert({ visited_at: new Date().toISOString(), ...logFields })
        .select()
        .single();
      if (error) throw error;

      if (treatment_name !== undefined) {
        // Fire-and-forget: never block visit logging on the WhatsApp send.
        (async () => {
          try {
            const { data: patient } = await supabase.from('patients').select('phone, name').eq('id', log.patient_id).single();
            if (!patient?.phone) return;

            let { data: template } = await supabase
              .from('care_instructions')
              .select('instructions')
              .eq('clinic_id', log.clinic_id)
              .eq('is_template', true)
              .eq('treatment_name', treatment_name)
              .maybeSingle();

            if (!template) {
              const { data: generic } = await supabase
                .from('care_instructions')
                .select('instructions')
                .eq('clinic_id', log.clinic_id)
                .eq('is_template', true)
                .is('treatment_name', null)
                .maybeSingle();
              template = generic;
            }
            if (!template?.instructions) return;

            await supabase.from('care_instructions').insert({
              clinic_id: log.clinic_id, patient_id: log.patient_id,
              instructions: template.instructions, is_template: false,
              sent_at: new Date().toISOString(),
            });

            const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
            await fetch(`${CLINICBOT_SERVER}/send-message`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ phone: patient.phone, message: template.instructions, clinic_id: log.clinic_id }),
            });
          } catch (e) {
            console.warn('Auto-send care instructions failed:', e);
          }
        })();
      }

      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['visit_logs', vars.clinic_id, vars.patient_id] }),
  });
}

// ── APPOINTMENTS TODAY (used by dashboards — see appointments.tsx for the
// full appointments board hooks: useAppointments, useInsertAppointment,
// useUpdateAppointment, scoped to a specific date) ───────────────────────
export function useAppointmentsToday(clinicId?: string | null, doctorId?: string | null) {
  return useQuery({
    queryKey: ['appointments_today', clinicId, doctorId],
    enabled: !!clinicId,
    queryFn: async () => {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const end = new Date(); end.setHours(23, 59, 59, 999);
      let q = supabase
        .from('appointments')
        .select('*')
        .eq('clinic_id', clinicId!)
        .gte('scheduled_at', start.toISOString())
        .lte('scheduled_at', end.toISOString());
      if (doctorId) q = q.eq('doctor_id', doctorId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────
// SKIN / AESTHETICS CLINIC TYPE HOOKS
// Only relevant when clinics.clinic_type = 'skin'.
// ─────────────────────────────────────────────────────────────────────────
export function useTreatmentPackages(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['treatment_packages', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('treatment_packages').select('*, patient:patients(id, name, phone)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertTreatmentPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pkg: {
      clinic_id: string; patient_id: string; package_name: string;
      total_sessions: number; amount_paid?: number; expires_at?: string; notes?: string;
    }) => {
      const { data, error } = await supabase.from('treatment_packages').insert(pkg).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['treatment_packages'] }),
  });
}

export function useUpdateTreatmentPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('treatment_packages').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['treatment_packages'] }),
  });
}

export function useDeleteTreatmentPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('treatment_packages').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['treatment_packages'] }),
  });
}

// Photo gallery — metadata only; actual image bytes go through Supabase
// Storage from the client (upload helper expected in the screen itself).
export function usePhotoGallery(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['photo_gallery', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('photo_gallery').select('*, patient:patients(id, name)').order('taken_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (photo: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      storage_path: string; photo_type: 'before' | 'after'; notes?: string;
    }) => {
      const { data, error } = await supabase.from('photo_gallery').insert(photo).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photo_gallery'] }),
  });
}

export function useDeletePhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('photo_gallery').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['photo_gallery'] }),
  });
}

// Care instructions — templates (patient_id null) + sent log (patient_id set)
export function useCareInstructions(clinicId?: string | null, templatesOnly?: boolean) {
  return useQuery({
    queryKey: ['care_instructions', clinicId, templatesOnly],
    queryFn: async () => {
      let q = supabase.from('care_instructions').select('*, patient:patients(id, name)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (templatesOnly) q = q.eq('is_template', true);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertCareInstruction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (item: {
      clinic_id: string; treatment_name?: string; instructions: string;
      is_template?: boolean; patient_id?: string;
    }) => {
      const { data, error } = await supabase.from('care_instructions').insert(item).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['care_instructions'] }),
  });
}

export function useSendCareInstruction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clinic_id, patient_id, template_id, instructions, phone }: {
      clinic_id: string; patient_id: string; template_id?: string; instructions: string; phone: string;
    }) => {
      // Log a copy as sent (is_template: false, patient_id set, sent_at now)
      const { data, error } = await supabase.from('care_instructions').insert({
        clinic_id, patient_id, instructions, is_template: false, sent_at: new Date().toISOString(),
      }).select().single();
      if (error) throw error;

      // Trigger actual WhatsApp send via backend server
      const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
      fetch(`${CLINICBOT_SERVER}/send-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, message: instructions, clinic_id }),
      }).catch(e => console.warn('Care instruction send failed:', e.message));

      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['care_instructions'] }),
  });
}

export function useDeleteCareInstruction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('care_instructions').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['care_instructions'] }),
  });
}

// Retail sales
export function useRetailSales(clinicId?: string | null) {
  return useQuery({
    queryKey: ['retail_sales', clinicId],
    queryFn: async () => {
      let q = supabase.from('retail_sales').select('*, patient:patients(id, name)').order('sold_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertRetailSale() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sale: {
      clinic_id: string; patient_id?: string; product_name: string;
      quantity: number; unit_price: number; sold_by?: string;
    }) => {
      const total_amount = sale.quantity * sale.unit_price;
      const { data, error } = await supabase.from('retail_sales').insert({ ...sale, total_amount }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['retail_sales'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// DENTAL CLINIC TYPE HOOKS
// Only relevant when clinics.clinic_type = 'dental'.
// ─────────────────────────────────────────────────────────────────────────
export function useToothChart(patientId?: string | null) {
  return useQuery({
    queryKey: ['tooth_chart', patientId],
    enabled: !!patientId,
    queryFn: async () => {
      const { data, error } = await supabase.from('tooth_chart_marks').select('*').eq('patient_id', patientId!);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useUpsertToothMark() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (mark: {
      clinic_id: string; patient_id: string; tooth_number: number;
      condition: string; notes?: string; doctor_id?: string;
    }) => {
      const { data, error } = await supabase
        .from('tooth_chart_marks')
        .upsert(mark, { onConflict: 'patient_id,tooth_number' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['tooth_chart', vars.patient_id] }),
  });
}

export interface TreatmentPlanStage {
  name: string;
  status: 'pending' | 'in_progress' | 'completed';
  cost?: number;
  completed_at?: string;
}

export function useTreatmentPlans(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['treatment_plans', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('treatment_plans').select('*, patient:patients(id, name)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertTreatmentPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (plan: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      plan_name: string; stages: TreatmentPlanStage[]; total_cost?: number; notes?: string;
    }) => {
      const { data, error } = await supabase.from('treatment_plans').insert(plan).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['treatment_plans'] }),
  });
}

export function useUpdateTreatmentPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('treatment_plans').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['treatment_plans'] }),
  });
}

export function useDeleteTreatmentPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('treatment_plans').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['treatment_plans'] }),
  });
}

export function useLabWorkOrders(clinicId?: string | null) {
  return useQuery({
    queryKey: ['lab_work_orders', clinicId],
    queryFn: async () => {
      let q = supabase.from('lab_work_orders').select('*, patient:patients(id, name)').order('sent_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertLabWorkOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (order: {
      clinic_id: string; patient_id: string; lab_name?: string;
      work_type: string; expected_return?: string; cost?: number; notes?: string;
    }) => {
      const { data, error } = await supabase.from('lab_work_orders').insert(order).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lab_work_orders'] }),
  });
}

export function useUpdateLabWorkOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('lab_work_orders').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lab_work_orders'] }),
  });
}

export function useRecallSchedule(clinicId?: string | null) {
  return useQuery({
    queryKey: ['recall_schedule', clinicId],
    queryFn: async () => {
      let q = supabase.from('recall_schedule').select('*, patient:patients(id, name, phone)').order('next_recall_date', { ascending: true });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useUpsertRecallEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clinic_id, patient_id, last_visit_date, recall_months }: {
      clinic_id: string; patient_id: string; last_visit_date: string; recall_months?: number;
    }) => {
      const months = recall_months ?? 6;
      const next = new Date(last_visit_date);
      next.setMonth(next.getMonth() + months);
      const { data, error } = await supabase
        .from('recall_schedule')
        .upsert({
          clinic_id, patient_id, last_visit_date,
          recall_months: months,
          next_recall_date: next.toISOString().split('T')[0],
          reminder_sent: false,
        }, { onConflict: 'patient_id' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recall_schedule'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// WELLNESS / SPA CLINIC TYPE HOOKS
// Only relevant when clinics.clinic_type = 'wellness'.
// ─────────────────────────────────────────────────────────────────────────
export function useTherapistRoster(clinicId?: string | null, dateStr?: string) {
  return useQuery({
    queryKey: ['therapist_roster', clinicId, dateStr],
    queryFn: async () => {
      let q = supabase.from('therapist_roster_shifts').select('*, doctor:profiles(id, name)').order('start_time');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (dateStr) q = q.eq('shift_date', dateStr);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useUpsertRosterShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (shift: {
      clinic_id: string; doctor_id: string; shift_date: string;
      start_time: string; end_time: string; notes?: string;
    }) => {
      const { data, error } = await supabase
        .from('therapist_roster_shifts')
        .upsert(shift, { onConflict: 'doctor_id,shift_date' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['therapist_roster'] }),
  });
}

export function useDeleteRosterShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('therapist_roster_shifts').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['therapist_roster'] }),
  });
}

export function useRoomsBays(clinicId?: string | null) {
  return useQuery({
    queryKey: ['rooms_bays', clinicId],
    queryFn: async () => {
      let q = supabase.from('rooms_bays').select('*').order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertRoom() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (room: { clinic_id: string; name: string; room_type?: string }) => {
      const { data, error } = await supabase.from('rooms_bays').insert(room).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rooms_bays'] }),
  });
}

export function useDeleteRoom() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('rooms_bays').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rooms_bays'] }),
  });
}

export function useRoomBookings(clinicId?: string | null, dateStr?: string) {
  return useQuery({
    queryKey: ['room_bookings', clinicId, dateStr],
    queryFn: async () => {
      let q = supabase.from('room_bookings').select('*, room:rooms_bays(id, name)').order('start_time');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (dateStr) q = q.eq('booked_date', dateStr);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertRoomBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (booking: {
      clinic_id: string; room_id: string; appointment_id?: string;
      booked_date: string; start_time: string; end_time: string;
    }) => {
      const { data, error } = await supabase.from('room_bookings').insert(booking).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['room_bookings'] }),
  });
}

export function useDeleteRoomBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('room_bookings').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['room_bookings'] }),
  });
}

export function useWellnessPackages(clinicId?: string | null) {
  return useQuery({
    queryKey: ['wellness_packages', clinicId],
    queryFn: async () => {
      let q = supabase.from('wellness_packages').select('*, patient:patients(id, name, phone)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertWellnessPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pkg: {
      clinic_id: string; patient_id: string; package_name: string;
      total_sessions: number; amount_paid?: number; expires_at: string;
    }) => {
      const { data, error } = await supabase.from('wellness_packages').insert(pkg).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wellness_packages'] }),
  });
}

export function useUpdateWellnessPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('wellness_packages').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wellness_packages'] }),
  });
}

export function useCampaigns(clinicId?: string | null) {
  return useQuery({
    queryKey: ['campaigns', clinicId],
    queryFn: async () => {
      let q = supabase.from('campaigns').select('*').order('send_at', { ascending: true });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (campaign: { clinic_id: string; message: string; send_at: string; created_by?: string }) => {
      const { data, error } = await supabase.from('campaigns').insert(campaign).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['campaigns'] }),
  });
}

export function useCancelCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('campaigns').update({ status: 'cancelled' }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['campaigns'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// PHYSIOTHERAPY CLINIC TYPE HOOKS
// Only relevant when clinics.clinic_type = 'physio'. Treatment Plans for
// Physio reuse useTreatmentPlans/useInsertTreatmentPlan/etc. defined
// above under Dental — same shape applies directly. Session packages
// reuse useTreatmentPackages/useInsertTreatmentPackage from the Skin
// section. Only Body Chart and Exercise Programs are genuinely new.
// ─────────────────────────────────────────────────────────────────────────
export function useBodyChartMarks(patientId?: string | null) {
  return useQuery({
    queryKey: ['body_chart_marks', patientId],
    enabled: !!patientId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('body_chart_marks')
        .select('*')
        .eq('patient_id', patientId!)
        .order('marked_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertBodyChartMark() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (mark: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      body_side: 'front' | 'back'; x_position: number; y_position: number;
      pain_level?: number; notes?: string;
    }) => {
      const { data, error } = await supabase.from('body_chart_marks').insert(mark).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['body_chart_marks', vars.patient_id] }),
  });
}

export function useDeleteBodyChartMark() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('body_chart_marks').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['body_chart_marks'] }),
  });
}

export interface ExerciseItem {
  name: string;
  sets?: number;
  reps?: number;
  notes?: string;
}

export function useExercisePrograms(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['exercise_programs', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('exercise_programs').select('*, patient:patients(id, name, phone)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertExerciseProgram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (program: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      program_name: string; exercises: ExerciseItem[]; notes?: string;
    }) => {
      const { data, error } = await supabase.from('exercise_programs').insert(program).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exercise_programs'] }),
  });
}

export function useSendExerciseProgram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, phone, program_name, exercises, clinic_id }: {
      id: string; phone: string; program_name: string; exercises: ExerciseItem[]; clinic_id: string;
    }) => {
      const exerciseText = exercises.map((e, i) => `${i + 1}. ${e.name}${e.sets ? ` — ${e.sets} sets x ${e.reps} reps` : ''}`).join('\n');
      const message = `Your home exercise program: ${program_name}\n\n${exerciseText}`;
      const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
      await fetch(`${CLINICBOT_SERVER}/send-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, message, clinic_id }),
      });
      const { error } = await supabase.from('exercise_programs').update({ sent_via_whatsapp: true }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exercise_programs'] }),
  });
}

export function useDeleteExerciseProgram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('exercise_programs').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exercise_programs'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// GENERAL / GP CLINIC TYPE HOOKS
// Only relevant when clinics.clinic_type = 'gp'.
// ─────────────────────────────────────────────────────────────────────────
export function useTodayTokenQueue(clinicId?: string | null) {
  return useQuery({
    queryKey: ['token_queue', clinicId],
    enabled: !!clinicId,
    refetchInterval: 5000,
    queryFn: async () => {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from('token_queue')
        .select('*, patient:patients(id, name, phone), doctor:profiles(id, name)')
        .eq('clinic_id', clinicId!)
        .gte('created_at', start.toISOString())
        .order('token_number', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertTokenQueueEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (entry: {
      clinic_id: string; patient_id?: string; patient_name?: string;
      patient_phone?: string; doctor_id?: string;
    }) => {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const { data: existing } = await supabase
        .from('token_queue')
        .select('token_number')
        .eq('clinic_id', entry.clinic_id)
        .gte('created_at', start.toISOString())
        .order('token_number', { ascending: false })
        .limit(1);
      const nextToken = (existing?.[0]?.token_number ?? 0) + 1;

      const { data, error } = await supabase
        .from('token_queue')
        .insert({ ...entry, token_number: nextToken, status: 'waiting' })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['token_queue'] }),
  });
}

export function useUpdateTokenQueueEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('token_queue').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['token_queue'] }),
  });
}

export interface MedicineItem {
  name: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
}

export function usePrescriptions(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['prescriptions', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('prescriptions').select('*, patient:patients(id, name, phone)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPrescription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rx: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      diagnosis?: string; medicines: MedicineItem[]; notes?: string;
    }) => {
      const { data, error } = await supabase.from('prescriptions').insert(rx).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prescriptions'] }),
  });
}

export function useSendPrescription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, phone, diagnosis, medicines, clinic_id }: {
      id: string; phone: string; diagnosis?: string; medicines: MedicineItem[]; clinic_id: string;
    }) => {
      const medText = medicines.map((m, i) => `${i + 1}. ${m.name}${m.dosage ? ` — ${m.dosage}` : ''}${m.frequency ? `, ${m.frequency}` : ''}${m.duration ? ` for ${m.duration}` : ''}`).join('\n');
      const message = `Your prescription${diagnosis ? ` for ${diagnosis}` : ''}:\n\n${medText}`;
      const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
      await fetch(`${CLINICBOT_SERVER}/send-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, message, clinic_id }),
      });
      const { error } = await supabase.from('prescriptions').update({ sent_via_whatsapp: true }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['prescriptions'] }),
  });
}

export function useChronicCarePlans(clinicId?: string | null) {
  return useQuery({
    queryKey: ['chronic_care_plans', clinicId],
    queryFn: async () => {
      let q = supabase.from('chronic_care_plans').select('*, patient:patients(id, name, phone)').eq('is_active', true).order('diagnosed_date', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertChronicCarePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (plan: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      condition_name: string; follow_up_days?: number[]; notes?: string;
    }) => {
      const { data, error } = await supabase.from('chronic_care_plans').insert(plan).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chronic_care_plans'] }),
  });
}

export function useMarkFollowUpDone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, day, completed }: { id: string; day: number; completed: number[] }) => {
      const updated = completed.includes(day) ? completed : [...completed, day];
      const { data, error } = await supabase.from('chronic_care_plans').update({ completed_follow_ups: updated }).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['chronic_care_plans'] }),
  });
}

export function useLabReports(clinicId?: string | null) {
  return useQuery({
    queryKey: ['lab_reports', clinicId],
    queryFn: async () => {
      let q = supabase.from('lab_reports').select('*, patient:patients(id, name)').order('ordered_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertLabReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (report: { clinic_id: string; patient_id: string; doctor_id?: string; report_name: string; notes?: string }) => {
      const { data, error } = await supabase.from('lab_reports').insert(report).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lab_reports'] }),
  });
}

export function useUpdateLabReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('lab_reports').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lab_reports'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// SKIN — additions for the production-completeness pass (concern tags,
// session tracker, and the care-instructions/retail-sales fixes).
// ─────────────────────────────────────────────────────────────────────────
export function useSkinConcernTags(clinicId?: string | null) {
  return useQuery({
    queryKey: ['skin_concern_tags', clinicId],
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('skin_concern_tags').select('*').eq('clinic_id', clinicId!).order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertSkinConcernTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (tag: { clinic_id: string; name: string; color?: string }) => {
      const { data, error } = await supabase.from('skin_concern_tags').insert(tag).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['skin_concern_tags'] }),
  });
}

export function useDeleteSkinConcernTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('skin_concern_tags').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['skin_concern_tags'] }),
  });
}

// Update a patient's tag list (replace the full array — simpler than a
// join table at this scale, and patients rarely have more than a
// handful of concern tags at once).
export function useUpdatePatientTags() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ patientId, tags }: { patientId: string; tags: string[] }) => {
      const { data, error } = await supabase.from('patients').update({ tags }).eq('id', patientId).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['patients'] });
      qc.invalidateQueries({ queryKey: ['patients_with_tags'] });
    },
  });
}

// Patients with their tags, for the filter/campaign-targeting view.
export function usePatientsWithTags(clinicId?: string | null) {
  return useQuery({
    queryKey: ['patients_with_tags', clinicId],
    queryFn: async () => {
      let q = supabase.from('patients').select('id, name, phone, tags').order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Session tracker — per-patient aggregate over treatment_packages
// (spec: "tap patient to see all packages, sessions used and remaining").
// No new table; this just groups the existing useTreatmentPackages data
// by patient, which the screen itself can also do client-side — exposed
// here as its own hook for clarity at the call site.
export function usePatientPackageSummary(clinicId?: string | null) {
  return useQuery({
    queryKey: ['patient_package_summary', clinicId],
    queryFn: async () => {
      let q = supabase.from('treatment_packages').select('*, patient:patients(id, name, phone)');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;

      const byPatient = new Map<string, any>();
      for (const pkg of data ?? []) {
        const pid = pkg.patient_id;
        if (!byPatient.has(pid)) byPatient.set(pid, { patient: pkg.patient, packages: [] });
        byPatient.get(pid).packages.push(pkg);
      }
      return Array.from(byPatient.values());
    },
  });
}

// Retail sale tied to a patient invoice — fix for "tied to billing
// total". Creates the retail_sales row AND a matching patient_invoices
// row (or the caller can pass an existing invoiceId to append to one).
export function useInsertRetailSaleWithInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sale: {
      clinic_id: string; patient_id?: string; product_name: string;
      quantity: number; unit_price: number; sold_by?: string;
      create_invoice?: boolean;
    }) => {
      const total_amount = sale.quantity * sale.unit_price;
      let patient_invoice_id: string | undefined;

      if (sale.create_invoice && sale.patient_id) {
        const { data: invoice, error: invErr } = await supabase
          .from('patient_invoices')
          .insert({
            clinic_id: sale.clinic_id,
            patient_id: sale.patient_id,
            amount: total_amount,
            description: `Retail: ${sale.product_name} x${sale.quantity}`,
            status: 'pending',
          })
          .select()
          .single();
        if (invErr) throw invErr;
        patient_invoice_id = invoice.id;
      }

      const { create_invoice, ...saleFields } = sale;
      const { data, error } = await supabase
        .from('retail_sales')
        .insert({ ...saleFields, total_amount, patient_invoice_id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['retail_sales'] });
      qc.invalidateQueries({ queryKey: ['patient_invoices'] });
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────
// DENTAL — additions for the production-completeness pass (X-ray
// upload, procedure cost estimator).
// ─────────────────────────────────────────────────────────────────────────
export function useXrayImages(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['xray_images', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('xray_images').select('*, patient:patients(id, name)').order('taken_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertXrayImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (img: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      storage_path: string; description?: string;
    }) => {
      const { data, error } = await supabase.from('xray_images').insert(img).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['xray_images'] }),
  });
}

export function useDeleteXrayImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('xray_images').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['xray_images'] }),
  });
}

// Procedure price list — quick-reference catalog used to build cost
// estimates. Separate from treatment_plans (the committed plan).
export function useProcedurePriceList(clinicId?: string | null) {
  return useQuery({
    queryKey: ['procedure_price_list', clinicId],
    queryFn: async () => {
      let q = supabase.from('procedure_price_list').select('*').order('procedure_name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertProcedurePrice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (proc: { clinic_id: string; procedure_name: string; estimated_cost: number; notes?: string }) => {
      const { data, error } = await supabase.from('procedure_price_list').upsert(proc, { onConflict: 'clinic_id,procedure_name' }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['procedure_price_list'] }),
  });
}

export function useDeleteProcedurePrice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('procedure_price_list').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['procedure_price_list'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// WELLNESS — additions for the production-completeness pass (service
// menu builder, expiry alerts dashboard).
// ─────────────────────────────────────────────────────────────────────────
export function useClinicServices(clinicId?: string | null) {
  return useQuery({
    queryKey: ['clinic_services', clinicId],
    queryFn: async () => {
      let q = supabase.from('clinic_services').select('*').eq('is_active', true).order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertClinicService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (svc: { clinic_id: string; name: string; duration?: string; price: number; description?: string }) => {
      const { data, error } = await supabase.from('clinic_services').insert(svc).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinic_services'] }),
  });
}

export function useUpdateClinicService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('clinic_services').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinic_services'] }),
  });
}

export function useDeleteClinicService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Soft-delete (is_active = false) rather than a hard delete, since
      // existing appointments/packages may already reference this
      // service by name and a hard delete would orphan that context.
      const { error } = await supabase.from('clinic_services').update({ is_active: false }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clinic_services'] }),
  });
}

// Expiry alerts — wellness_packages expiring within 7/14/30 days,
// bucketed exactly as the spec requires (not a single "expiring soon"
// list). Read-only aggregate over the existing wellness_packages table.
export function useExpiryAlerts(clinicId?: string | null) {
  return useQuery({
    queryKey: ['expiry_alerts', clinicId],
    queryFn: async () => {
      let q = supabase.from('wellness_packages').select('*, patient:patients(id, name, phone)').order('expires_at');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;

      const now = Date.now();
      const days = (dateStr: string) => Math.ceil((new Date(dateStr).getTime() - now) / 86400000);

      const within7: any[] = [];
      const within14: any[] = [];
      const within30: any[] = [];
      const expired: any[] = [];

      for (const pkg of data ?? []) {
        if (!pkg.expires_at) continue;
        const d = days(pkg.expires_at);
        if (d < 0) expired.push(pkg);
        else if (d <= 7) within7.push(pkg);
        else if (d <= 14) within14.push(pkg);
        else if (d <= 30) within30.push(pkg);
      }
      return { expired, within7, within14, within30 };
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────
// PHYSIOTHERAPY CLINIC TYPE HOOKS — full set, including the dedicated
// physio_treatment_plans table (split from Dental's treatment_plans per
// confirmed decision — Physio needs `goals` + structured session notes
// that Dental's version doesn't, so it is no longer shared).
// ─────────────────────────────────────────────────────────────────────────
export function usePhysioTreatmentPlans(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['physio_treatment_plans', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('physio_treatment_plans').select('*, patient:patients(id, name, phone)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPhysioTreatmentPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (plan: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      plan_name: string; goals?: string; stages: TreatmentPlanStage[]; total_cost?: number; notes?: string;
    }) => {
      const { data, error } = await supabase.from('physio_treatment_plans').insert(plan).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['physio_treatment_plans'] }),
  });
}

export function useUpdatePhysioTreatmentPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...update }: { id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('physio_treatment_plans').update(update).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['physio_treatment_plans'] }),
  });
}

export function useDeletePhysioTreatmentPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('physio_treatment_plans').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['physio_treatment_plans'] }),
  });
}

// Per-session structured progress notes (spec: "viewable chronologically
// on patient profile").
export function usePhysioSessionNotes(planId?: string | null) {
  return useQuery({
    queryKey: ['physio_session_notes', planId],
    enabled: !!planId,
    queryFn: async () => {
      const { data, error } = await supabase.from('physio_session_notes').select('*').eq('plan_id', planId!).order('session_date', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPhysioSessionNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (note: {
      plan_id: string; clinic_id: string; patient_id: string; doctor_id?: string;
      notes: string; pain_level?: number; session_date?: string;
    }) => {
      const { data, error } = await supabase.from('physio_session_notes').insert(note).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['physio_session_notes', vars.plan_id] }),
  });
}

// Outcome and goal tracking — discrete goals with their own status,
// separate from the plan's free-text `goals` field.
export function usePhysioOutcomeGoals(planId?: string | null) {
  return useQuery({
    queryKey: ['physio_outcome_goals', planId],
    enabled: !!planId,
    queryFn: async () => {
      const { data, error } = await supabase.from('physio_outcome_goals').select('*').eq('plan_id', planId!).order('created_at');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPhysioOutcomeGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (goal: { clinic_id: string; plan_id: string; patient_id: string; goal_text: string }) => {
      const { data, error } = await supabase.from('physio_outcome_goals').insert(goal).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['physio_outcome_goals', vars.plan_id] }),
  });
}

export function useUpdatePhysioOutcomeGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, plan_id, ...update }: { id: string; plan_id: string; [key: string]: any }) => {
      const { data, error } = await supabase.from('physio_outcome_goals').update({ ...update, updated_at: new Date().toISOString() }).eq('id', id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['physio_outcome_goals', vars.plan_id] }),
  });
}

export function useDeletePhysioOutcomeGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, plan_id }: { id: string; plan_id: string }) => {
      const { error } = await supabase.from('physio_outcome_goals').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => qc.invalidateQueries({ queryKey: ['physio_outcome_goals', vars.plan_id] }),
  });
}

// Session limit tracker with 80%/100% threshold — derived from
// treatment_packages (Skin's table, reused for Physio session bundles,
// per the existing design). This computes alert level client-side; no
// new table needed (flagged in MIGRATIONS_CLINICBOT.sql section 21h).
export function usePhysioSessionAlerts(clinicId?: string | null) {
  return useQuery({
    queryKey: ['physio_session_alerts', clinicId],
    queryFn: async () => {
      let q = supabase.from('treatment_packages').select('*, patient:patients(id, name, phone)');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;

      return (data ?? []).map((pkg: any) => {
        const pct = pkg.total_sessions ? pkg.sessions_used / pkg.total_sessions : 0;
        const alertLevel = pct >= 1 ? 'full' : pct >= 0.8 ? 'warning' : 'ok';
        return { ...pkg, percentUsed: pct, alertLevel };
      });
    },
  });
}

// Equipment & bay allocation (Physio-specific, parallel to Wellness's
// rooms_bays/room_bookings pattern).
export function usePhysioEquipmentBays(clinicId?: string | null) {
  return useQuery({
    queryKey: ['physio_equipment_bays', clinicId],
    queryFn: async () => {
      let q = supabase.from('physio_equipment_bays').select('*').eq('is_active', true).order('name');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPhysioEquipmentBay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (item: { clinic_id: string; name: string; resource_type: 'bay' | 'equipment' }) => {
      const { data, error } = await supabase.from('physio_equipment_bays').insert(item).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['physio_equipment_bays'] }),
  });
}

export function useDeletePhysioEquipmentBay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('physio_equipment_bays').update({ is_active: false }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['physio_equipment_bays'] }),
  });
}

export function usePhysioEquipmentBookings(clinicId?: string | null, dateStr?: string) {
  return useQuery({
    queryKey: ['physio_equipment_bookings', clinicId, dateStr],
    queryFn: async () => {
      let q = supabase.from('physio_equipment_bookings').select('*, resource:physio_equipment_bays(id, name, resource_type)').order('start_time');
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (dateStr) q = q.eq('booked_date', dateStr);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertPhysioEquipmentBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (booking: {
      clinic_id: string; resource_id: string; appointment_id?: string;
      booked_date: string; start_time: string; end_time: string;
    }) => {
      const { data, error } = await supabase.from('physio_equipment_bookings').insert(booking).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['physio_equipment_bookings'] }),
  });
}

export function useDeletePhysioEquipmentBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('physio_equipment_bookings').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['physio_equipment_bookings'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// GP — additions for the production-completeness pass (vitals log,
// referral letters, and the lab-reports upload+send fix).
// ─────────────────────────────────────────────────────────────────────────
export function useVitalsLog(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['vitals_log', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('vitals_log').select('*, patient:patients(id, name)').order('recorded_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertVitals() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vitals: {
      clinic_id: string; patient_id: string; visit_id?: string; recorded_by?: string;
      blood_pressure?: string; weight_kg?: number; temperature_c?: number; spo2_percent?: number;
    }) => {
      const { data, error } = await supabase.from('vitals_log').insert(vitals).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vitals_log'] }),
  });
}

export function useReferralLetters(clinicId?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['referral_letters', clinicId, patientId],
    queryFn: async () => {
      let q = supabase.from('referral_letters').select('*, patient:patients(id, name, phone)').order('created_at', { ascending: false });
      if (clinicId) q = q.eq('clinic_id', clinicId);
      if (patientId) q = q.eq('patient_id', patientId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useInsertReferralLetter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ref: {
      clinic_id: string; patient_id: string; doctor_id?: string;
      referred_to: string; reason: string; clinical_summary?: string;
    }) => {
      const { data, error } = await supabase.from('referral_letters').insert(ref).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['referral_letters'] }),
  });
}

export function useSendReferralLetter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, phone, referred_to, reason, clinical_summary, clinic_id }: {
      id: string; phone: string; referred_to: string; reason: string; clinical_summary?: string; clinic_id: string;
    }) => {
      const message = `Referral Letter\n\nReferred to: ${referred_to}\nReason: ${reason}${clinical_summary ? `\n\nClinical Summary:\n${clinical_summary}` : ''}`;
      const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
      await fetch(`${CLINICBOT_SERVER}/send-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, message, clinic_id }),
      });
      const { error } = await supabase.from('referral_letters').update({ sent_via_whatsapp: true }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['referral_letters'] }),
  });
}

// Lab report upload — fixes the earlier tracking-only LabReportsScreen.
// Same metadata + Storage pattern as photo_gallery/xray_images, using a
// dedicated 'lab-reports' bucket. Sets status to 'received' and fires
// an immediate WhatsApp delivery to the patient (spec: "trigger
// immediate WhatsApp delivery to patient" — distinct from the X-ray
// upload flow, which does NOT auto-send, since X-rays usually need
// doctor review first while lab reports are meant to reach the patient
// right away).
export function useUploadLabReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, storage_path, patient_phone, clinic_id, report_name }: {
      id: string; storage_path: string; patient_phone?: string; clinic_id: string; report_name: string;
    }) => {
      const { data, error } = await supabase
        .from('lab_reports')
        .update({ storage_path, status: 'received' })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;

      if (patient_phone) {
        const CLINICBOT_SERVER = process.env.EXPO_PUBLIC_CLINICBOT_SERVER_URL || '';
        fetch(`${CLINICBOT_SERVER}/send-message`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: patient_phone,
            message: `Hi, your lab report "${report_name}" is ready. Please contact the clinic to collect a copy or for any questions about your results.`,
            clinic_id,
          }),
        }).catch(e => console.warn('Lab report WhatsApp delivery failed:', e.message));
      }

      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lab_reports'] }),
  });
}

// ─────────────────────────────────────────────────────────────────────────
// UNIVERSAL SCREEN BRANCHING — clinic-type-specific dashboard stat,
// one query per type, used by index.tsx's ClinicAdminDashboard. Each
// returns a single number sized for one extra stat card.
// ─────────────────────────────────────────────────────────────────────────
export function useClinicTypeStat(clinicId?: string | null, clinicType?: string | null) {
  return useQuery({
    queryKey: ['clinic_type_stat', clinicId, clinicType],
    enabled: !!clinicId && !!clinicType,
    queryFn: async () => {
      if (!clinicId || !clinicType) return { label: '', value: 0 };

      switch (clinicType) {
        case 'skin': {
          const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
          const { count } = await supabase.from('treatment_packages').select('*', { count: 'exact', head: true })
            .eq('clinic_id', clinicId).gte('created_at', start.toISOString());
          return { label: 'Packages Sold This Month', value: count ?? 0 };
        }
        case 'dental': {
          const now = new Date();
          const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
          const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];
          const { count } = await supabase.from('recall_schedule').select('*', { count: 'exact', head: true })
            .eq('clinic_id', clinicId).gte('next_recall_date', start).lte('next_recall_date', end);
          return { label: 'Due for Recall This Month', value: count ?? 0 };
        }
        case 'wellness': {
          const sevenDays = new Date(); sevenDays.setDate(sevenDays.getDate() + 7);
          const { count } = await supabase.from('wellness_packages').select('*', { count: 'exact', head: true })
            .eq('clinic_id', clinicId).lte('expires_at', sevenDays.toISOString().split('T')[0]).gte('expires_at', new Date().toISOString().split('T')[0]);
          return { label: 'Packages Expiring This Week', value: count ?? 0 };
        }
        case 'physio': {
          const { count } = await supabase.from('physio_treatment_plans').select('*', { count: 'exact', head: true })
            .eq('clinic_id', clinicId).eq('status', 'active');
          return { label: 'Active Treatment Plans', value: count ?? 0 };
        }
        case 'gp': {
          const start = new Date(); start.setHours(0, 0, 0, 0);
          const { count } = await supabase.from('token_queue').select('*', { count: 'exact', head: true })
            .eq('clinic_id', clinicId).eq('status', 'waiting').gte('created_at', start.toISOString());
          return { label: "Today's Queue Length", value: count ?? 0 };
        }
        default:
          return { label: '', value: 0 };
      }
    },
  });
}

// Per-patient clinic-type-specific summary, used by patients.tsx's
// detail view additive section.
export function usePatientTypeSummary(clinicId?: string | null, clinicType?: string | null, patientId?: string | null) {
  return useQuery({
    queryKey: ['patient_type_summary', clinicId, clinicType, patientId],
    enabled: !!clinicId && !!clinicType && !!patientId,
    queryFn: async () => {
      if (!clinicType || !patientId) return null;

      switch (clinicType) {
        case 'dental': {
          const { data } = await supabase.from('tooth_chart_marks').select('condition').eq('patient_id', patientId);
          const counts: Record<string, number> = {};
          (data ?? []).forEach((m: any) => { counts[m.condition] = (counts[m.condition] || 0) + 1; });
          return { type: 'dental', counts };
        }
        case 'wellness': {
          const { data } = await supabase.from('wellness_packages').select('*').eq('patient_id', patientId).order('expires_at').limit(1);
          return { type: 'wellness', package: data?.[0] ?? null };
        }
        case 'physio': {
          const { data } = await supabase.from('physio_treatment_plans').select('*').eq('patient_id', patientId).eq('status', 'active').order('created_at', { ascending: false }).limit(1);
          return { type: 'physio', plan: data?.[0] ?? null };
        }
        case 'gp': {
          const [{ data: vitals }, { data: plans }] = await Promise.all([
            supabase.from('vitals_log').select('*').eq('patient_id', patientId).order('recorded_at', { ascending: false }).limit(1),
            supabase.from('chronic_care_plans').select('*').eq('patient_id', patientId).eq('is_active', true).limit(1),
          ]);
          return { type: 'gp', vitals: vitals?.[0] ?? null, chronicPlan: plans?.[0] ?? null };
        }
        case 'skin': {
          const { data } = await supabase.from('treatment_packages').select('*').eq('patient_id', patientId).order('created_at', { ascending: false }).limit(1);
          return { type: 'skin', package: data?.[0] ?? null };
        }
        default:
          return null;
      }
    },
  });
}
