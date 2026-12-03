// IndexedDB-backed storage for zustand persist — localStorage's ~5MB cap
// is too small for years of bills + embedded QR images across many shops.

const DB_NAME = 'hisabok'
const STORE = 'kv'
const LS_KEY = 'hisabok-store' // legacy localStorage key to migrate from
const WRITE_DEBOUNCE_MS = 250

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE)
      }
    }
    req.onsuccess = () => {
      const db = req.result
      db.onclose = () => { dbPromise = null }
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
    req.onerror = () => {
      dbPromise = null
      reject(req.error)
    }
  })
  return dbPromise
}

async function idbGet(key: string): Promise<string | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(key)
    req.onsuccess = () => resolve((req.result as string | undefined) ?? null)
    req.onerror = () => reject(req.error)
  })
}

async function idbSet(key: string, value: string): Promise<void> {
  const db = await openDb()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function idbDel(key: string): Promise<void> {
  const db = await openDb()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

// Coalesce rapid state updates (e.g. typing in Settings or tapping qty +/-) so we
// don't hammer IndexedDB with full-store writes on every keystroke.
const pendingWrites = new Map<string, string>()
const writeTimers = new Map<string, ReturnType<typeof setTimeout>>()

function flushKey(key: string): Promise<void> {
  const timer = writeTimers.get(key)
  if (timer) {
    clearTimeout(timer)
    writeTimers.delete(key)
  }
  const value = pendingWrites.get(key)
  if (value === undefined) return Promise.resolve()
  pendingWrites.delete(key)
  return idbSet(key, value).catch((err) => {
    console.error('hisabok idb write failed', err)
  })
}

function flushAllPending() {
  for (const key of [...pendingWrites.keys()]) {
    void flushKey(key)
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushAllPending)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAllPending()
  })
}

export const idbStorage = {
  async getItem(name: string): Promise<string | null> {
    if (pendingWrites.has(name)) return pendingWrites.get(name) ?? null
    let v = await idbGet(name)
    if (v == null) {
      // one-time migration from localStorage
      const legacy = localStorage.getItem(LS_KEY)
      if (legacy) {
        await idbSet(name, legacy)
        localStorage.removeItem(LS_KEY)
        v = legacy
      }
    }
    return v
  },
  setItem(name: string, value: string) {
    pendingWrites.set(name, value)
    const existing = writeTimers.get(name)
    if (existing) clearTimeout(existing)
    writeTimers.set(
      name,
      setTimeout(() => {
        void flushKey(name)
      }, WRITE_DEBOUNCE_MS),
    )
  },
  async removeItem(name: string) {
    const timer = writeTimers.get(name)
    if (timer) {
      clearTimeout(timer)
      writeTimers.delete(name)
    }
    pendingWrites.delete(name)
    await idbDel(name)
  },
}
