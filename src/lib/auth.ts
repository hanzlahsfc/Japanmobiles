// PIN hashing — SHA-256 where available, djb2 fallback for non-secure contexts
export async function hashPin(pin: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode('hisabok:' + pin)
    const buf = await crypto.subtle.digest('SHA-256', data)
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  // fallback: djb2 — not cryptographic, but PINs are device-local anyway
  let h = 5381
  const s = 'hisabok:' + pin
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return 'fb' + h.toString(16)
}
