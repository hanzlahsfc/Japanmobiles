// Web Contact Picker API — reads the phone's own contact list.
// Supported on Android Chrome (HTTPS + user gesture). Not available on iOS
// Safari or desktop — callers must provide a manual-entry fallback.

export interface PickedContact {
  name: string
  phone: string
}

interface ContactInfo {
  name?: string[]
  tel?: string[]
}

interface ContactsManager {
  select: (properties: string[]) => Promise<ContactInfo[]>
}

declare global {
  interface Navigator {
    contacts?: ContactsManager
  }
}

export function contactsSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.contacts?.select
}

export async function pickContacts(): Promise<PickedContact[]> {
  const mgr = navigator.contacts
  if (!mgr?.select) throw new Error('Contact picker is not supported on this device/browser.')
  const results = await mgr.select(['name', 'tel'])
  const out: PickedContact[] = []
  for (const c of results) {
    const name = (c.name ?? []).join(' ').trim()
    const phone = (c.tel ?? []).find((n) => n.trim())?.trim() ?? ''
    if (name || phone) out.push({ name, phone })
  }
  return out
}

export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '')
}
