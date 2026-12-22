import { sb, supabaseConfigError, setShopIdSource, SHOP_HEADER } from './supabase'
import { applyProductDetails, defaultSettings, useStore, withSettingsDefaults } from '../store'
import type { Bill, BillItem, Product, Settings } from '../types'

let initialized = false
let started = false
let applyingRemote = false
let syncRunning = false
let pendingFlushAfterRun = false
let flushTimer: ReturnType<typeof setTimeout> | undefined
let retryTimer: ReturnType<typeof setTimeout> | undefined
let retryAttempt = 0
let lastFailureWasNetwork = false
let pollTimer: ReturnType<typeof setInterval> | undefined
// Bill ids we saw in the cloud last time. Used to notice deletions made on
// another phone (so removing an entry on one device removes it everywhere).
let knownRemoteBillIds: Set<string> | null = null

// Friendly text for flaky connections. Also used by the UI to render network
// problems with a calm amber style instead of a destructive red error.
export const OFFLINE_SYNC_MESSAGE =
  "You're offline or the connection is weak. Your data is safe on this device and will sync automatically."

const RETRY_DELAYS_MS = [10_000, 30_000, 60_000, 120_000]

export function isNetworkError(err: unknown): boolean {
  if (!err) return false
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const obj = err as { name?: string; message?: string }
  const msg = obj?.message || (err instanceof Error ? err.message : String(err))
  const lower = msg.toLowerCase()
  if (obj?.name === 'AbortError' || obj?.name === 'TimeoutError') return true
  return (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('abort') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  )
}

function cancelNetworkRetry() {
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = undefined
  }
  retryAttempt = 0
}

function scheduleNetworkRetry() {
  if (retryTimer) return // one timer at a time; don't stack retries
  const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)]
  retryAttempt += 1
  retryTimer = setTimeout(() => {
    retryTimer = undefined
    if (useStore.getState().demoMode) return
    void (hasPendingWork() ? flushPending() : syncNow())
  }, delay)
}

// Accumulated dirty queues — ensures rapid updates within the debounce window
// are never dropped and deleted records are propagated to Supabase.
const dirtyProductIds = new Set<string>()
const deletedProductIds = new Set<string>()
const dirtyBillIds = new Set<string>()
const deletedBillIds = new Set<string>()
let settingsDirty = false

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

const safeNum = (v: unknown, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// tenant id — unique per shop install; generated lazily after IDB hydration
export function ensureShopId(): string {
  let id = useStore.getState().settings.shopId.trim()
  if (!id) {
    id = generateUuid()
    applyingRemote = true
    try {
      useStore.getState().updateSettings({ shopId: id })
    } finally {
      applyingRemote = false
    }
  }
  return id
}

function sameProduct(a: Product, b: Product): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.barcode === b.barcode &&
    a.price === b.price &&
    a.unit === b.unit &&
    a.active === b.active
  )
}

const productRow = (p: Product, sid: string, now: string) => ({
  id: p.id,
  shop_id: sid,
  name: p.name,
  barcode: p.barcode || null,
  price: safeNum(p.price),
  unit: p.unit,
  active: p.active !== false,
  updated_at: now,
})

// Ledger/purchase/customer rows ride the bills table but are not invoices.
// They keep no = 0 so they can never collide with or look like invoice #1.
const isRecordPayMethod = (m: unknown) => m === 'ledger' || m === 'purchase' || m === 'expense'

function sameBill(a: Bill, b: Bill): boolean {
  return (
    a.id === b.id &&
    a.no === b.no &&
    a.date === b.date &&
    a.subtotal === b.subtotal &&
    a.discountType === b.discountType &&
    a.discountValue === b.discountValue &&
    a.discountAmount === b.discountAmount &&
    a.total === b.total &&
    a.payMethod === b.payMethod &&
    a.customer === b.customer &&
    a.customerId === b.customerId &&
    a.customerPhone === b.customerPhone &&
    JSON.stringify(a.items) === JSON.stringify(b.items)
  )
}

const billRow = (b: Bill, sid: string, now: string) => ({
  id: b.id,
  shop_id: sid,
  no: isRecordPayMethod(b.payMethod) ? 0 : Math.max(1, Math.floor(safeNum(b.no, 1))),
  date: b.date,
  // Store optional fields with the first JSON line so older clients can still read the items array.
  items: b.items.map((item, index) =>
    index === 0 && (b.invoice || b.record || b.customerId || b.customerPhone)
      ? {
          ...item,
          ...(b.invoice ? { invoice: b.invoice } : {}),
          ...(b.customerId ? { customerId: b.customerId } : {}),
          ...(b.customerPhone ? { customerPhone: b.customerPhone } : {}),
          ...(b.record ? { record: b.record } : {}),
        }
      : item,
  ),
  subtotal: safeNum(b.subtotal),
  discount_type: b.discountType,
  discount_value: safeNum(b.discountValue),
  discount_amount: safeNum(b.discountAmount),
  total: safeNum(b.total),
  pay_method: b.payMethod,
  customer: b.customer ?? null,
  updated_at: now,
})

function formatSupabaseError(err: unknown): string {
  if (!err) return 'Unknown Supabase sync error.'
  const obj = err as { code?: string; message?: string; status?: number }
  const msg = obj.message || (err instanceof Error ? err.message : String(err))
  const lower = msg.toLowerCase()
  if (isNetworkError(err)) {
    return OFFLINE_SYNC_MESSAGE
  }
  if (obj.code === '42501' || lower.includes('row-level security') || lower.includes('permission denied')) {
    return `Supabase permission denied (RLS): ${msg}`
  }
  if (obj.code === '42P01' || lower.includes('does not exist')) {
    return 'Supabase tables are missing. Apply supabase/migrations/0001_init.sql to your database.'
  }
  if (obj.status === 401 || obj.code === 'PGRST301' || lower.includes('invalid api key') || lower.includes('jwt')) {
    return 'Supabase rejected the API key. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
  }
  return `Cloud sync error: ${msg}`
}

function clearPendingQueues() {
  dirtyProductIds.clear()
  deletedProductIds.clear()
  dirtyBillIds.clear()
  deletedBillIds.clear()
  settingsDirty = false
}

function hasPendingWork(): boolean {
  return (
    dirtyProductIds.size > 0 ||
    deletedProductIds.size > 0 ||
    dirtyBillIds.size > 0 ||
    deletedBillIds.size > 0 ||
    settingsDirty
  )
}

function scheduleFlush(delayMs = 800) {
  if (!sb) return
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(() => {
    flushTimer = undefined
    void flushPending()
  }, delayMs)
}

export async function flushPending(): Promise<boolean> {
  if (!sb) return false
  const state = useStore.getState()
  if (state.demoMode) {
    useStore.getState().setSyncState({ syncStatus: 'paused', syncError: null })
    return true
  }
  if (!hasPendingWork()) return true
  if (syncRunning) {
    pendingFlushAfterRun = true
    return true
  }

  syncRunning = true
  useStore.getState().setSyncState({ syncStatus: 'syncing', syncError: null })

  // Snapshot and clear queues before async work so concurrent edits are queued cleanly
  const prodUpsertIds = [...dirtyProductIds]
  const prodDeleteIds = [...deletedProductIds]
  const billUpsertIds = [...dirtyBillIds]
  const billDeleteIds = [...deletedBillIds]
  const pushSettings = settingsDirty

  dirtyProductIds.clear()
  deletedProductIds.clear()
  dirtyBillIds.clear()
  deletedBillIds.clear()
  settingsDirty = false

  try {
    const sid = ensureShopId()
    const cur = useStore.getState()
    const now = new Date().toISOString()
    const prodById = new Map(cur.products.map((p) => [p.id, p]))
    const billById = new Map(cur.bills.map((b) => [b.id, b]))

    const prodsToUpsert = prodUpsertIds
      .map((id) => prodById.get(id))
      .filter((p): p is Product => Boolean(p))
      .map((p) => productRow(p, sid, now))

    const billsToUpsert = billUpsertIds
      .map((id) => billById.get(id))
      .filter((b): b is Bill => Boolean(b))
      .map((b) => billRow(b, sid, now))

    const ops: PromiseLike<{ error: unknown }>[] = []
    if (prodsToUpsert.length) {
      ops.push(sb.from('products').upsert(prodsToUpsert, { onConflict: 'shop_id,id' }))
    }
    if (prodDeleteIds.length) {
      ops.push(sb.from('products').delete().eq('shop_id', sid).in('id', prodDeleteIds))
    }
    if (billsToUpsert.length) {
      ops.push(sb.from('bills').upsert(billsToUpsert, { onConflict: 'shop_id,id' }))
    }
    if (billDeleteIds.length) {
      ops.push(sb.from('bills').delete().eq('shop_id', sid).in('id', billDeleteIds))
    }
    if (pushSettings) {
      ops.push(
        sb.from('settings').upsert(
          { shop_id: sid, data: cur.settings, updated_at: now },
          { onConflict: 'shop_id' },
        ),
      )
    }

    const results = await Promise.all(ops)
    for (const res of results) {
      if (res.error) throw res.error
    }

    cancelNetworkRetry()
    lastFailureWasNetwork = false
    useStore.getState().setSyncState({
      syncStatus: 'synced',
      syncError: null,
      lastSyncedAt: now,
    })
    return true
  } catch (err) {
    // Re-queue failed items so the next retry or reconnect pushes them without data loss
    for (const id of prodUpsertIds) if (!deletedProductIds.has(id)) dirtyProductIds.add(id)
    for (const id of prodDeleteIds) if (!dirtyProductIds.has(id)) deletedProductIds.add(id)
    for (const id of billUpsertIds) if (!deletedBillIds.has(id)) dirtyBillIds.add(id)
    for (const id of billDeleteIds) if (!dirtyBillIds.has(id)) deletedBillIds.add(id)
    if (pushSettings) settingsDirty = true

    const message = formatSupabaseError(err)
    console.warn('hisabok sync push failed:', err)
    lastFailureWasNetwork = isNetworkError(err)
    if (lastFailureWasNetwork) scheduleNetworkRetry()
    else cancelNetworkRetry()
    useStore.getState().setSyncState({ syncStatus: 'error', syncError: message })
    return false
  } finally {
    syncRunning = false
    if (pendingFlushAfterRun) {
      pendingFlushAfterRun = false
      scheduleFlush(200)
    }
  }
}

function mapRemoteProduct(r: Record<string, unknown>): Product {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    barcode: r.barcode ? String(r.barcode) : '',
    price: safeNum(r.price),
    unit: (r.unit as Product['unit']) || 'piece',
    active: r.active !== false,
  }
}

function mapRemoteBill(r: Record<string, unknown>): Bill {
  const items = Array.isArray(r.items) ? (r.items as Bill['items']) : []
  const first = items[0] as (BillItem & { invoice?: Bill['invoice']; record?: Bill['record']; customerId?: string; customerPhone?: string }) | undefined
  return {
    id: String(r.id),
    no: isRecordPayMethod(r.pay_method) ? 0 : Math.max(1, Math.floor(safeNum(r.no, 1))),
    date: String(r.date),
    items,
    invoice: first?.invoice,
    record: first?.record,
    customerId: first?.customerId,
    customerPhone: first?.customerPhone,
    subtotal: safeNum(r.subtotal),
    discountType: (r.discount_type as Bill['discountType']) || 'none',
    discountValue: safeNum(r.discount_value),
    discountAmount: safeNum(r.discount_amount),
    total: safeNum(r.total),
    payMethod: (r.pay_method as Bill['payMethod']) || 'cash',
    customer: r.customer ? String(r.customer) : undefined,
  }
}

export async function syncNow(): Promise<{ ok: boolean; error?: string }> {
  if (!sb) {
    if (supabaseConfigError) {
      useStore.getState().setSyncState({ syncStatus: 'error', syncError: supabaseConfigError })
      return { ok: false, error: supabaseConfigError }
    }
    useStore.getState().setSyncState({ syncStatus: 'disabled', syncError: null })
    return { ok: false, error: 'Supabase is not configured.' }
  }

  if (useStore.getState().demoMode) {
    useStore.getState().setSyncState({ syncStatus: 'paused', syncError: null })
    return { ok: true }
  }

  if (syncRunning) return { ok: true }
  syncRunning = true
  useStore.getState().setSyncState({ syncStatus: 'syncing', syncError: null })

  try {
    const sid = ensureShopId()
    const [prodRes, setRes] = await Promise.all([
      sb.from('products').select('*').eq('shop_id', sid),
      sb.from('settings').select('data').eq('shop_id', sid).maybeSingle(),
    ])
    if (prodRes.error) throw prodRes.error
    if (setRes.error) throw setRes.error

    // Pull every bill row in pages so deletion detection never treats rows
    // beyond a 5,000-row cap as deleted.
    const billRows: Record<string, unknown>[] = []
    const PAGE = 1000
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb
        .from('bills')
        .select('*')
        .eq('shop_id', sid)
        .order('date', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + PAGE - 1)
      if (error) throw error
      billRows.push(...((data ?? []) as Record<string, unknown>[]))
      if (!data || data.length < PAGE) break
      if (from >= 100000) break
    }

    const remoteProds = (prodRes.data ?? []).map((r) => mapRemoteProduct(r as Record<string, unknown>))
    const remoteBills = billRows.map((r) => mapRemoteBill(r))
    const remoteSettings = (setRes.data?.data as Partial<Settings> | undefined) ?? undefined

    const s = useStore.getState()
    const remoteProdById = new Map(remoteProds.map((p) => [p.id, p]))
    const localProdIds = new Set(s.products.map((p) => p.id))

    // Merge remote products: add remote-only (unless locally deleted) and adopt remote
    // edits for items that aren't locally dirty.
    let prodsChanged = false
    const mergedProds: Product[] = s.products.map((local) => {
      const remote = remoteProdById.get(local.id)
      if (remote && !dirtyProductIds.has(local.id) && !sameProduct(local, remote)) {
        prodsChanged = true
        return remote
      }
      return local
    })
    for (const rp of remoteProds) {
      if (!localProdIds.has(rp.id) && !deletedProductIds.has(rp.id)) {
        mergedProds.push(rp)
        prodsChanged = true
      }
    }

    const localBillIds = new Set(s.bills.map((b) => b.id))
    const remoteBillById = new Map(remoteBills.map((rb) => [rb.id, rb]))
    const maxNo = remoteBills.filter((b) => !isRecordPayMethod(b.payMethod)).reduce((m, b) => Math.max(m, b.no), 0)

    // Merge bills: remote-only rows arrive, clean local rows adopt remote edits,
    // and rows deleted on another phone are removed locally. Unsaved local edits
    // (dirtyBillIds) win over the cloud copy.
    let billsChanged = false
    const mergedBills: Bill[] = []
    for (const local of s.bills) {
      if (dirtyBillIds.has(local.id)) {
        mergedBills.push(local)
        continue
      }
      const remote = remoteBillById.get(local.id)
      if (remote) {
        if (!sameBill(local, remote)) {
          mergedBills.push(remote)
          billsChanged = true
        } else {
          mergedBills.push(local)
        }
      } else if (knownRemoteBillIds?.has(local.id)) {
        // It was in the cloud before and is gone now → deleted from another device.
        billsChanged = true
      } else {
        mergedBills.push(local)
      }
    }
    for (const rb of remoteBills) {
      if (!localBillIds.has(rb.id) && !deletedBillIds.has(rb.id)) {
        mergedBills.push(rb)
        billsChanged = true
      }
    }
    mergedBills.sort((a, b) => b.date.localeCompare(a.date) || b.no - a.no)

    let mergedSettings: Settings | null = null
    if (remoteSettings && !settingsDirty) {
      const cur = s.settings
      const next: Settings = { ...cur }
      let changed = false
      const keys = Object.keys({ ...defaultSettings, ...cur, ...remoteSettings, tagTemplate: cur.tagTemplate }) as (keyof Settings)[]
      for (const k of keys) {
        if (k === 'shopId') continue
        if (k === 'productDetails') {
          const mergedDetails = { ...(cur.productDetails ?? {}), ...(remoteSettings.productDetails ?? {}) }
          if (JSON.stringify(mergedDetails) !== JSON.stringify(cur.productDetails ?? {})) {
            next.productDetails = mergedDetails
            changed = true
          }
          continue
        }
        const rv = remoteSettings[k]
        const lv = cur[k]
        // A local value still equal to the built-in default counts as unset, so a
        // fresh phone adopts the shop's saved reminder/bank details from the cloud.
        const isDefault = lv === defaultSettings[k] && rv !== lv
        const empty = lv === '' || lv === undefined || (k === 'shopName' && lv === 'My Shop') || isDefault
        if (empty && rv !== undefined && rv !== '') {
          ;(next as unknown as Record<string, unknown>)[k] = rv
          changed = true
        }
      }
      if (changed) mergedSettings = next
    }

    // Apply label/purchase details from settings onto products (remote products
    // only store the basic columns). Keep local product extras when present.
    const detailsForProducts = mergedSettings?.productDetails ?? { ...(s.settings.productDetails ?? {}), ...(remoteSettings?.productDetails ?? {}) }
    const productsWithDetails = applyProductDetails(mergedProds, detailsForProducts)
    if (JSON.stringify(productsWithDetails) !== JSON.stringify(mergedProds)) {
      prodsChanged = true
      mergedProds.splice(0, mergedProds.length, ...productsWithDetails)
    }

    if (prodsChanged || billsChanged || mergedSettings) {
      applyingRemote = true
      try {
        const patch: Partial<ReturnType<typeof useStore.getState>> = {}
        if (prodsChanged) patch.products = mergedProds
        if (billsChanged) {
          patch.bills = mergedBills
          patch.billSeq = Math.max(s.billSeq, maxNo + 1)
        }
        if (mergedSettings) patch.settings = mergedSettings
        useStore.setState(patch)
      } finally {
        applyingRemote = false
      }
    }
    // Old versions stored purchase items as products; drop those so purchases
    // live only in the Purchased Items feed.
    useStore.getState().cleanupPurchaseProducts()

    // Push local-only + pending dirty changes and deletes up to Supabase
    const afterMerge = useStore.getState()
    const now = new Date().toISOString()
    const remoteBillIds = new Set(remoteBills.map((b) => b.id))

    const prodIdsToPush = new Set<string>(dirtyProductIds)
    for (const p of afterMerge.products) {
      if (!remoteProdById.has(p.id)) prodIdsToPush.add(p.id)
    }
    const billIdsToPush = new Set<string>(dirtyBillIds)
    for (const b of afterMerge.bills) {
      if (!remoteBillIds.has(b.id)) billIdsToPush.add(b.id)
    }

    const prodsToPush = afterMerge.products
      .filter((p) => prodIdsToPush.has(p.id))
      .map((p) => productRow(p, sid, now))
    const billsToPush = afterMerge.bills
      .filter((b) => billIdsToPush.has(b.id))
      .map((b) => billRow(b, sid, now))
    const prodDeletes = [...deletedProductIds]
    const billDeletes = [...deletedBillIds]
    const shouldPushSettings = settingsDirty || !setRes.data

    const ops: PromiseLike<{ error: unknown }>[] = []
    if (prodsToPush.length) {
      ops.push(sb.from('products').upsert(prodsToPush, { onConflict: 'shop_id,id' }))
    }
    if (prodDeletes.length) {
      ops.push(sb.from('products').delete().eq('shop_id', sid).in('id', prodDeletes))
    }
    if (billsToPush.length) {
      ops.push(sb.from('bills').upsert(billsToPush, { onConflict: 'shop_id,id' }))
    }
    if (billDeletes.length) {
      ops.push(sb.from('bills').delete().eq('shop_id', sid).in('id', billDeletes))
    }
    if (shouldPushSettings) {
      ops.push(
        sb.from('settings').upsert(
          { shop_id: sid, data: afterMerge.settings, updated_at: now },
          { onConflict: 'shop_id' },
        ),
      )
    }

    const pushResults = await Promise.all(ops)
    for (const res of pushResults) {
      if (res.error) throw res.error
    }

    clearPendingQueues()
    cancelNetworkRetry()
    lastFailureWasNetwork = false
    const pushedIds = new Set(billsToPush.map((b) => b.id))
    knownRemoteBillIds = new Set(
      [...remoteBillIds, ...pushedIds].filter((id) => !billDeletes.includes(id)),
    )
    useStore.getState().setSyncState({
      syncStatus: 'synced',
      syncError: null,
      lastSyncedAt: now,
    })
    return { ok: true }
  } catch (err) {
    const message = formatSupabaseError(err)
    console.warn('hisabok sync failed:', err)
    lastFailureWasNetwork = isNetworkError(err)
    if (lastFailureWasNetwork) scheduleNetworkRetry()
    else cancelNetworkRetry()
    useStore.getState().setSyncState({ syncStatus: 'error', syncError: message })
    return { ok: false, error: message }
  } finally {
    syncRunning = false
    if (pendingFlushAfterRun) {
      pendingFlushAfterRun = false
      scheduleFlush(200)
    }
  }
}

export async function switchShopId(rawId: string): Promise<{ ok: boolean; error?: string }> {
  const nextId = rawId.trim()
  if (!nextId) return { ok: false, error: 'Enter a valid Shop ID.' }
  if (!sb) {
    useStore.getState().updateSettings({ shopId: nextId })
    return { ok: true }
  }

  useStore.getState().setSyncState({ syncStatus: 'syncing', syncError: null })
  try {
    const [prodRes, billRes, setRes] = await Promise.all([
      sb.from('products').select('*').eq('shop_id', nextId).setHeader(SHOP_HEADER, nextId),
      sb.from('bills').select('*').eq('shop_id', nextId).order('date', { ascending: false }).limit(5000).setHeader(SHOP_HEADER, nextId),
      sb.from('settings').select('data').eq('shop_id', nextId).maybeSingle().setHeader(SHOP_HEADER, nextId),
    ])
    if (prodRes.error) throw prodRes.error
    if (billRes.error) throw billRes.error
    if (setRes.error) throw setRes.error

    const remoteProdsBase = (prodRes.data ?? []).map((r) => mapRemoteProduct(r as Record<string, unknown>))
    const remoteBills = (billRes.data ?? []).map((r) => mapRemoteBill(r as Record<string, unknown>))
    const remoteSettings = (setRes.data?.data as Partial<Settings> | undefined) ?? undefined
    const remoteProds = applyProductDetails(remoteProdsBase, remoteSettings?.productDetails)
    const maxNo = remoteBills.filter((b) => !isRecordPayMethod(b.payMethod)).reduce((m, b) => Math.max(m, b.no), 0)

    clearPendingQueues()
    knownRemoteBillIds = new Set(remoteBills.map((b) => b.id))
    applyingRemote = true
    try {
      const curSettings = useStore.getState().settings
      useStore.setState({
        products: remoteProds,
        bills: remoteBills,
        cart: [],
        billSeq: maxNo + 1,
        demoMode: false,
        preDemo: null,
        settings: {
          ...withSettingsDefaults({ language: curSettings.language, ...(remoteSettings ?? {}) }),
          shopId: nextId,
        },
      })
    } finally {
      applyingRemote = false
    }

    useStore.getState().setSyncState({
      syncStatus: 'synced',
      syncError: null,
      lastSyncedAt: new Date().toISOString(),
    })
    return { ok: true }
  } catch (err) {
    const message = formatSupabaseError(err)
    useStore.getState().setSyncState({ syncStatus: 'error', syncError: message })
    return { ok: false, error: message }
  }
}

export async function resetShopData(): Promise<{ ok: boolean; error?: string }> {
  const sid = useStore.getState().settings.shopId
  const wasDemo = useStore.getState().demoMode
  const remoteRes = wasDemo ? { ok: true } : await clearRemoteShopData(sid)
  applyingRemote = true
  try {
    useStore.getState().resetAll()
  } finally {
    applyingRemote = false
  }
  clearPendingQueues()
  knownRemoteBillIds = null
  return remoteRes
}

export async function clearRemoteShopData(targetShopId?: string): Promise<{ ok: boolean; error?: string }> {
  clearPendingQueues()
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = undefined
  }
  if (!sb) return { ok: true }
  const sid = (targetShopId ?? useStore.getState().settings.shopId).trim()
  if (!sid) return { ok: true }

  try {
    const results = await Promise.all([
      sb.from('products').delete().eq('shop_id', sid).setHeader(SHOP_HEADER, sid),
      sb.from('bills').delete().eq('shop_id', sid).setHeader(SHOP_HEADER, sid),
      sb.from('settings').delete().eq('shop_id', sid).setHeader(SHOP_HEADER, sid),
    ])
    for (const res of results) {
      if (res.error) throw res.error
    }
    return { ok: true }
  } catch (err) {
    const message = formatSupabaseError(err)
    useStore.getState().setSyncState({ syncStatus: 'error', syncError: message })
    return { ok: false, error: message }
  }
}

function startAfterHydration() {
  if (started) return
  started = true

  if (supabaseConfigError) {
    const demo = useStore.getState().demoMode
    useStore.getState().setSyncState({
      syncStatus: demo ? 'paused' : 'error',
      syncError: demo ? null : supabaseConfigError,
    })
    return
  }
  if (!sb) {
    useStore.getState().setSyncState({ syncStatus: 'disabled', syncError: null })
    return
  }

  // Track incremental changes cleanly after hydration has settled
  useStore.subscribe((state, prev) => {
    if (applyingRemote) return

    // Entering or staying in demo mode: never push demo records to Supabase
    if (state.demoMode) {
      if (!prev.demoMode) {
        if (flushTimer) {
          clearTimeout(flushTimer)
          flushTimer = undefined
        }
        clearPendingQueues()
        useStore.getState().setSyncState({ syncStatus: 'paused', syncError: null })
      }
      return
    }

    // Exiting demo mode: discard demo diffs and sync real shop cleanly
    if (prev.demoMode && !state.demoMode) {
      clearPendingQueues()
      void syncNow()
      return
    }

    let touched = false

    if (state.products !== prev.products) {
      const prevMap = new Map(prev.products.map((p) => [p.id, p]))
      const currIds = new Set<string>()
      for (const p of state.products) {
        currIds.add(p.id)
        const old = prevMap.get(p.id)
        if (!old || !sameProduct(p, old)) {
          dirtyProductIds.add(p.id)
          deletedProductIds.delete(p.id)
          touched = true
        }
      }
      for (const old of prev.products) {
        if (!currIds.has(old.id)) {
          deletedProductIds.add(old.id)
          dirtyProductIds.delete(old.id)
          touched = true
        }
      }
    }

    if (state.bills !== prev.bills) {
      const prevMap = new Map(prev.bills.map((b) => [b.id, b]))
      const currIds = new Set<string>()
      for (const b of state.bills) {
        currIds.add(b.id)
        const old = prevMap.get(b.id)
        if (!old || !sameBill(b, old)) {
          dirtyBillIds.add(b.id)
          deletedBillIds.delete(b.id)
          touched = true
        }
      }
      for (const old of prev.bills) {
        if (!currIds.has(old.id)) {
          deletedBillIds.add(old.id)
          dirtyBillIds.delete(old.id)
          touched = true
        }
      }
    }

    if (state.settings !== prev.settings) {
      settingsDirty = true
      touched = true
    }

    if (touched) scheduleFlush(800)
  })

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      if (!useStore.getState().demoMode) {
        void (hasPendingWork() ? flushPending() : syncNow())
      }
    })
  }

  // Mobile browsers freeze timers while backgrounded, so a scheduled retry may
  // never fire. Re-check whenever the app comes back into view, and poll while
  // it stays open so entries created on another phone appear without a reload.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return
      if (useStore.getState().demoMode) return
      void (hasPendingWork() ? flushPending() : syncNow())
    })
    window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (useStore.getState().demoMode) return
      void (hasPendingWork() ? flushPending() : syncNow())
    }, 60_000)
  }

  // Poll the cloud every few seconds so an entry made on one phone shows up
  // on the other phones without needing a reload.
  if (typeof window !== 'undefined' && pollTimer === undefined) {
    pollTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      if (useStore.getState().demoMode) return
      if (hasPendingWork()) return
      void syncNow()
    }, 6000)
  }

  if (useStore.getState().demoMode) {
    useStore.getState().setSyncState({ syncStatus: 'paused', syncError: null })
  } else {
    void syncNow()
  }
}

export function initSync() {
  if (initialized) return
  initialized = true
  setShopIdSource(() => useStore.getState().settings.shopId)

  if (useStore.persist.hasHydrated()) {
    startAfterHydration()
  } else {
    const unsub = useStore.persist.onFinishHydration(() => {
      unsub()
      startAfterHydration()
    })
  }
}
