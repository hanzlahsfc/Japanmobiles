import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || ''
const rawKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
  ''

let client: SupabaseClient | null = null
let configError: string | null = null

if (rawUrl || rawKey) {
  if (!rawUrl || !rawKey) {
    configError =
      'Incomplete Supabase configuration: both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set.'
  } else {
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        configError = 'Invalid VITE_SUPABASE_URL: must start with https:// or http://.'
      } else {
        client = createClient(rawUrl, rawKey)
      }
    } catch {
      configError = 'Invalid VITE_SUPABASE_URL: please check your environment configuration.'
    }
  }
}

export const sb: SupabaseClient | null = client
export const syncEnabled = !!client
export const supabaseConfigError: string | null = configError
