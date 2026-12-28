// Supabase client for ShelfStory V1 (React Native).
//
// Single-user app, NO AUTHENTICATION in V1: auth was intentionally dropped
// for the V1 single-user build (Aditya Bhaskar only). It will be added later
// in a separate branch, at which point Row Level Security must be turned on
// (see supabase/schema.sql in the web repo) and this client switched to the
// signed-in user.
//
// Configuration comes from, in order:
//   1. src/secrets.enc.json - the AES-256-GCM encrypted credentials file
//      committed to git, decrypted at runtime with the passphrase from
//      EXPO_PUBLIC_SECRETS_PASSPHRASE (see src/secrets.js). This is the
//      preferred source: no plaintext credential is in the repo.
//   2. EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY - the
//      plain env-var fallback (CI injects them from GitHub Secrets).
//   3. Neither present - `supabase` is null and the app falls back to
//      AsyncStorage exactly as before, with no error and no auth prompt.
// No URL or key is hardcoded here and none is committed to the repo.
import 'react-native-url-polyfill/auto'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import { getDecryptedSecrets } from './secrets'

const decrypted = getDecryptedSecrets()

const url = decrypted?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL
const anonKey = decrypted?.supabaseAnonKey || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)

export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    })
  : null
