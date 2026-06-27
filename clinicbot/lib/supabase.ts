import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';

// ─────────────────────────────────────────────────────────────────────────
// IMPORTANT: ClinicBot must run on its OWN Supabase project, not GymApp's.
// The original GymApp source had a live Supabase URL + anon key hardcoded
// here as fallback defaults. That has intentionally been removed — do not
// paste GymApp's credentials back in here. Create a new Supabase project
// for ClinicBot and set supabaseUrl / supabaseKey in app.json → expo.extra
// (or via EXPO_PUBLIC_ env vars), the same way GymApp did.
// ─────────────────────────────────────────────────────────────────────────

const extra =
  Constants.expoConfig?.extra ??
  (Constants as any).manifest2?.extra?.expoClient?.extra ??
  (Constants as any).manifest?.extra ??
  {};

const supabaseUrl: string = (extra.supabaseUrl as string | undefined)?.replace(/\/$/, '') || '';

const supabaseKey: string = (extra.supabaseKey as string | undefined) || '';

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    '[ClinicBot] Supabase URL/key not configured. Set expo.extra.supabaseUrl and ' +
    'expo.extra.supabaseKey in app.json to your ClinicBot Supabase project credentials.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
