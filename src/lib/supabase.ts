import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || ''
const rawKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ||
  ''

// Every request carries the shop's id in `x-shop-id`. Row-level security
// (supabase/migrations/0002_shop_scoped_rls.sql) only exposes rows whose
// shop_id matches it. Before that migration is applied the header is simply
// ignored, so this is safe to ship first.
export const SHOP_HEADER = 'x-shop-id'
let shopIdGetter: () => string = () => ''
export function setShopIdSource(fn: () => string) {
  shopIdGetter = fn
}

const shopFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  // An explicit per-query header (e.g. switching shops) wins over the current shop.
  if (!headers.has(SHOP_HEADER)) {
    const id = shopIdGetter().trim()
    if (id) headers.set(SHOP_HEADER, id)
  }
  return fetch(input, { ...init, headers })
}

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
        client = createClient(rawUrl, rawKey, { global: { fetch: shopFetch } })
      }
    } catch {
      configError = 'Invalid VITE_SUPABASE_URL: please check your environment configuration.'
    }
  }
}

export const sb: SupabaseClient | null = client
export const syncEnabled = !!client
export const supabaseConfigError: string | null = configError
