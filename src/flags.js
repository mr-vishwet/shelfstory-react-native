// Feature flags (remote config) for ShelfStory V1.
//
// The flags live in Supabase, table feature_flags (migration
// 003_feature_flags.sql). The user toggles them in the Supabase
// dashboard Table Editor - there is no admin screen in V1.
//
// Behaviour:
//   - Defaults are all ON (see DEFAULT_FLAGS). A flag the table does
//     not have yet is ON, so a fresh project behaves like today.
//   - At app start the last cached flags (AsyncStorage) apply
//     immediately, then a background refresh from Supabase replaces
//     them when online. Offline, the cached values are used.
//   - When Supabase is not configured at all, the defaults apply and
//     nothing is fetched.
//
// HONEST LIMIT: a flag can only switch on/off or configure behaviour
// the shipped code ALREADY supports. A brand-new screen or feature
// still needs a new build - flags cannot ship new code.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase, isSupabaseConfigured } from './supabase'

export const FLAGS_KEY = 'shelfstory-flags-v1'

export const DEFAULT_FLAGS = {
  reader_enabled: true,
  reset_stats_enabled: true,
  online_search_enabled: true,
}

// Read the cached flags (last known values, or the defaults when the
// app has never fetched). Never throws - callers always get a usable map.
export async function loadCachedFlags() {
  try {
    const raw = await AsyncStorage.getItem(FLAGS_KEY)
    if (!raw) return { ...DEFAULT_FLAGS }
    const parsed = JSON.parse(raw)
    return { ...DEFAULT_FLAGS, ...parsed }
  } catch {
    return { ...DEFAULT_FLAGS }
  }
}

// Fetch the live flags from Supabase and cache them. Returns the merged
// flag map, or null when Supabase is not configured or the fetch fails
// (the caller keeps the cached values in that case).
export async function fetchFlags() {
  if (!isSupabaseConfigured) return null
  try {
    const { data, error } = await supabase
      .from('feature_flags')
      .select('key, enabled, value')
    if (error || !data) return null
    const live = {}
    for (const row of data) {
      live[row.key] = row.enabled !== false
      if (row.value !== null && row.value !== undefined) live[`${row.key}__value`] = row.value
    }
    const merged = { ...DEFAULT_FLAGS, ...live }
    await AsyncStorage.setItem(FLAGS_KEY, JSON.stringify(merged)).catch(() => {})
    return merged
  } catch (err) {
    console.error('ShelfStory: feature flag refresh failed (using cached flags):', err?.message || err)
    return null
  }
}

// One flag's boolean value from a flag map. Unknown flags default to ON,
// so a flag added to the table later does not silently disable a feature
// the code already ships.
export function flagOn(flags, key) {
  if (!flags) return true
  const v = flags[key]
  return v !== false
}
