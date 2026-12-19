import { sb, SHOP_HEADER } from './supabase'
import { hashPin } from './auth'
import { switchShopId, syncNow } from './sync'
import { useStore } from '../store'

// Cloud accounts let every phone/tablet sign in with the same username + PIN
// and share one shop id (products, bills, settings). The account index lives in
// the existing settings table under a reserved shop_id (`acct:<username>`) so
// no database migration is needed.

export interface CloudAccountRecord {
  kind: 'account'
  username: string
  shopId: string
  pinHash: string
  shopName?: string
  ownerName?: string
  createdAt: string
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 40)
}

function accountKey(username: string): string {
  return `acct:${normalizeUsername(username)}`
}

export function generateShopId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export async function fetchCloudAccount(username: string): Promise<CloudAccountRecord | null> {
  if (!sb) return null
  const u = normalizeUsername(username)
  if (!u) return null
  const key = accountKey(u)
  const res = await sb
    .from('settings')
    .select('data')
    .eq('shop_id', key)
    .maybeSingle()
    .setHeader(SHOP_HEADER, key)
  if (res.error) throw res.error
  const data = res.data?.data as Partial<CloudAccountRecord> | undefined
  if (!data || !data.shopId || !data.pinHash) return null
  return { ...data, kind: 'account', username: data.username || u } as CloudAccountRecord
}

async function writeCloudAccount(record: CloudAccountRecord): Promise<void> {
  if (!sb) throw new Error('Cloud sync is not configured.')
  const key = accountKey(record.username)
  const res = await sb
    .from('settings')
    .upsert(
      { shop_id: key, data: record, updated_at: new Date().toISOString() },
      { onConflict: 'shop_id' },
    )
    .setHeader(SHOP_HEADER, key)
  if (res.error) throw res.error
}

async function ensureLocalUser(name: string, pin: string, pinHash: string, makeOwner = false) {
  const state = useStore.getState()
  const wanted = name.trim().toLowerCase()
  let user = state.users.find(
    (u) => u.name.trim().toLowerCase() === wanted && u.pinHash === pinHash,
  )
  if (!user) {
    user = await state.createUser(name.trim() || 'Owner', pin, makeOwner ? 'owner' : state.users.length === 0 ? 'owner' : 'staff')
  }
  const ok = await useStore.getState().login(user.id, pin)
  if (!ok) throw new Error('Could not sign in on this device.')
  return user
}

export async function createCloudAccount(input: {
  username: string
  shopName: string
  ownerName: string
  pin: string
}): Promise<{ ok: boolean; error?: string; username?: string }> {
  if (!sb) return { ok: false, error: 'Cloud sync is not configured on this build.' }
  const username = normalizeUsername(input.username)
  if (username.length < 3) return { ok: false, error: 'Username must be at least 3 letters or numbers.' }
  if (!input.shopName.trim()) return { ok: false, error: 'Enter a shop name.' }
  if (!/^\d{4,8}$/.test(input.pin)) return { ok: false, error: 'PIN must be 4 to 8 digits.' }

  try {
    const existing = await fetchCloudAccount(username)
    if (existing) return { ok: false, error: 'This username is already taken. Sign in or pick another username.' }

    const pinHash = await hashPin(input.pin)
    const state = useStore.getState()
    const shopId = state.settings.shopId.trim() || generateShopId()
    const shopName = input.shopName.trim()
    const ownerName = input.ownerName.trim() || shopName || 'Owner'
    const record: CloudAccountRecord = {
      kind: 'account',
      username,
      shopId,
      pinHash,
      shopName,
      ownerName,
      createdAt: new Date().toISOString(),
    }
    await writeCloudAccount(record)

    useStore.setState((s) => ({
      demoMode: false,
      preDemo: null,
      settings: {
        ...s.settings,
        shopId,
        cloudAccount: username,
        shopName: shopName || s.settings.shopName,
      },
    }))
    await ensureLocalUser(ownerName, input.pin, pinHash, true)
    await syncNow()
    return { ok: true, username }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function loginCloudAccount(
  rawUsername: string,
  pin: string,
): Promise<{ ok: boolean; error?: string; username?: string }> {
  if (!sb) return { ok: false, error: 'Cloud sync is not configured on this build.' }
  const username = normalizeUsername(rawUsername)
  if (!username) return { ok: false, error: 'Enter your account username.' }
  if (!pin) return { ok: false, error: 'Enter your PIN.' }

  try {
    const account = await fetchCloudAccount(username)
    if (!account) return { ok: false, error: 'Account not found. Create a new account first.' }
    const pinHash = await hashPin(pin)
    if (pinHash !== account.pinHash) return { ok: false, error: 'Wrong PIN.' }

    const switched = await switchShopId(account.shopId)
    if (!switched.ok) return { ok: false, error: switched.error || 'Could not load account data.' }

    useStore.getState().updateSettings({
      cloudAccount: username,
      ...(account.shopName ? { shopName: account.shopName } : {}),
    })
    await ensureLocalUser(account.ownerName || account.shopName || 'Owner', pin, pinHash, true)
    await syncNow()
    return { ok: true, username }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

// Existing installs (created before cloud accounts) keep their local shopId and
// data. Register that shop once under a username derived from the shop name so
// other devices can sign into it with the owner PIN.
let autoLinkTried = false
export async function ensureCloudAccountForCurrentShop(): Promise<void> {
  if (autoLinkTried || !sb) return
  const state = useStore.getState()
  if (!state.sessionUserId || state.settings.cloudAccount || !state.settings.shopId.trim()) return
  const owner = state.users.find((u) => u.id === state.sessionUserId) ?? state.users.find((u) => u.role === 'owner')
  if (!owner?.pinHash) return
  autoLinkTried = true

  const base = normalizeUsername(state.settings.shopName) || normalizeUsername(owner.name) || 'shop'
  const suffix = state.settings.shopId.replace(/[^a-z0-9]/gi, '').slice(0, 4).toLowerCase() || 'shop'
  let username = base
  let available = false
  try {
    for (let i = 0; i < 30; i++) {
      const existing = await fetchCloudAccount(username)
      if (!existing) { available = true; break }
      if (existing.shopId === state.settings.shopId) {
        useStore.getState().updateSettings({ cloudAccount: username })
        return
      }
      username = `${base}${suffix}${i ? i : ''}`.slice(0, 40)
    }
    if (!available) {
      autoLinkTried = false
      return
    }
    const record: CloudAccountRecord = {
      kind: 'account',
      username,
      shopId: state.settings.shopId,
      pinHash: owner.pinHash,
      shopName: state.settings.shopName,
      ownerName: owner.name,
      createdAt: new Date().toISOString(),
    }
    await writeCloudAccount(record)
    useStore.getState().updateSettings({ cloudAccount: username })
  } catch (err) {
    console.warn('cloud account auto-link failed:', err)
  }
}
