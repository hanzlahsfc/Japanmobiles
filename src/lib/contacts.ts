// Web Contact Picker API — reads the phone's own contact list.
// Supported on Android Chrome (HTTPS + user gesture). On iOS, Safari exposes it
// only behind Settings → Safari → Advanced → Experimental Features → Contact
// Picker API (it is not enabled by default). Chrome/Firefox on iOS can never
// expose it because they run on WebKit without that flag. Callers must always
// provide a manual-entry fallback.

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

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function contactsSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.contacts?.select
}

/**
 * Why the picker is unavailable, with the exact steps that enable it on iOS.
 * Shown instead of silently hiding the option.
 */
export function contactPickerNote(ur: boolean): string {
  if (isIOSDevice()) {
    return ur
      ? 'آئی فون پر رابطوں کی فہرست ڈیفالٹ بند ہوتی ہے۔ اگر سیٹنگز → سفاری → ایڈوانسڈ → تجرباتی فیچرز میں "Contact Picker API" موجود ہو تو اسے آن کریں اور دوبارہ کوشش کریں۔ ورنہ نام اور نمبر خود لکھیں۔ (آئی فون کے کروم میں یہ سہولت نہیں ملتی۔)'
      : 'iPhone hides the contact picker by default. If Settings → Safari → Advanced → Experimental Features offers “Contact Picker API”, turn it on and try again. Otherwise type the name and number manually. (This is not available in Chrome on iPhone.)'
  }
  return ur
    ? 'اس براؤزر میں رابطوں کی فہرست دستیاب نہیں — نام اور نمبر خود درج کریں۔'
    : 'The contact list is not available in this browser — type the name and number manually.'
}

export function contactErrorMessage(err: unknown, ur: boolean): string {
  const name = err instanceof Error ? err.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return ur
      ? 'رابطوں تک رسائی بلاک ہے۔ براؤزر کی سیٹنگز میں اس سائٹ کو رابطوں کی اجازت دیں۔'
      : 'Contact access is blocked. Allow contact access for this site in the browser settings.'
  }
  if (name === 'AbortError') {
    return ur ? 'رابطہ منتخب نہیں کیا گیا۔' : 'No contact was selected.'
  }
  return err instanceof Error ? err.message : String(err)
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
