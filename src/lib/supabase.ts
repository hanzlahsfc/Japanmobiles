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

// ── Resilient fetch ──────────────────────────────────────────────────────────
// Mobile data and weak wifi drop requests constantly. A hung request is worse
// than a failed one: without a timeout the sync promise never settles. Every
// request gets a 20s per-attempt timeout, then a few jittered retries for
// transient network failures and retryable HTTP statuses. App writes are
// id-keyed upserts/deletes, so replaying them is safe.
const REQUEST_TIMEOUT_MS = 20_000
const RETRY_DELAYS_MS = [600, 1800, 4500]
const RETRYABLE_STATUSES = new Set([408, 429, 502, 503, 504])

function abortError() {
  const err = new Error('The operation was aborted.')
  err.name = 'AbortError'
  return err
}

function timeoutError() {
  const err = new Error('Request timed out')
  err.name = 'TimeoutError'
  return err
}

function isRetryableNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  if (err.name === 'AbortError') return true
  const msg = err.message.toLowerCase()
  return msg.includes('failed to fetch') || msg.includes('load failed') || msg.includes('networkerror')
}

function jitter(ms: number): number {
  // ±20% so retries from many devices don't hit the server in lockstep.
  return Math.round(ms * (0.8 + Math.random() * 0.4))
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

const resilientFetch: typeof fetch = async (input, init) => {
  const callerSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined)

  for (let attempt = 0; ; attempt++) {
    // Offline: fail immediately instead of burning retries on a dead radio.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new TypeError('Failed to fetch')
    }
    if (callerSignal?.aborted) throw abortError()

    const controller = new AbortController()
    const onAbort = () => controller.abort()
    callerSignal?.addEventListener('abort', onAbort, { once: true })
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, REQUEST_TIMEOUT_MS)

    let response: Response | undefined
    let failure: unknown
    try {
      response = await fetch(input, { ...init, signal: controller.signal })
    } catch (err) {
      failure = err
    } finally {
      clearTimeout(timeout)
      callerSignal?.removeEventListener('abort', onAbort)
    }

    // The caller cancelled: never retry their request.
    if (callerSignal?.aborted) throw abortError()

    if (response) {
      if (!RETRYABLE_STATUSES.has(response.status) || attempt >= RETRY_DELAYS_MS.length) {
        return response
      }
    } else {
      const retryable = timedOut || isRetryableNetworkError(failure)
      if (!retryable || attempt >= RETRY_DELAYS_MS.length) {
        throw timedOut ? timeoutError() : failure
      }
    }

    await sleep(jitter(RETRY_DELAYS_MS[attempt]), callerSignal)
  }
}

const shopFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  // An explicit per-query header (e.g. switching shops) wins over the current shop.
  if (!headers.has(SHOP_HEADER)) {
    const id = shopIdGetter().trim()
    if (id) headers.set(SHOP_HEADER, id)
  }
  return resilientFetch(input, { ...init, headers })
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
