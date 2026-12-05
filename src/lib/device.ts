// Per-install device identity — stored in localStorage so it is NEVER synced.
// Each phone keeps its own id/name, which is how ledger entries record
// "which mobile made this entry".

const KEY = 'hisabok-device'

export interface DeviceInfo {
  id: string
  name: string
}

function uid() {
  return Math.random().toString(36).slice(2, 10)
}

export function getDevice(): DeviceInfo {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as DeviceInfo
      if (d && typeof d.id === 'string' && d.id) return d
    }
  } catch { /* fall through to fresh id */ }
  const d: DeviceInfo = { id: uid(), name: '' }
  try { localStorage.setItem(KEY, JSON.stringify(d)) } catch { /* private mode */ }
  return d
}

export function setDeviceName(name: string) {
  const d = getDevice()
  d.name = name.trim()
  try { localStorage.setItem(KEY, JSON.stringify(d)) } catch { /* ignore */ }
  return d
}

// Short label used in ledger/history rows, e.g. "This phone" or the user's name.
export function deviceLabel(): string {
  const d = getDevice()
  return d.name || `Device ${d.id.slice(0, 4).toUpperCase()}`
}
