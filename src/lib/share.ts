// Helpers for sending generated PNG pictures (invoice / reminder) "directly"
// to WhatsApp from the web app.
//
// Why: a web page cannot make WhatsApp appear in the front row of Android's
// system share sheet — the OS/brand (e.g. Huawei) decides that list, and
// WhatsApp often ends up under "More". So instead we put the picture on the
// clipboard and open a WhatsApp chat directly. The user long-presses the
// message box and taps Paste, and the picture attaches to the caption. The
// system share sheet is still offered as a secondary option.

async function convertToPng(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close?.()
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!png) throw new Error('Could not convert image')
  return png
}

/** Copy a PNG picture onto the clipboard. Returns false when the browser blocks it. */
export async function copyImageToClipboard(blob: Blob): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      return false
    }
    const png = blob.type === 'image/png' ? blob : await convertToPng(blob)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    return true
  } catch {
    return false
  }
}

export function isMobileDevice(): boolean {
  return typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
}

/** App-scheme URL: opens WhatsApp itself, straight to the chat (with `digits`). */
export function waAppUrl(digits: string, text: string): string {
  const encoded = encodeURIComponent(text)
  return digits ? `whatsapp://send?phone=${digits}&text=${encoded}` : `whatsapp://send?text=${encoded}`
}

/** Web URL: opens WhatsApp Web/app with the caption. */
export function waWebUrl(digits: string, text: string): string {
  const encoded = encodeURIComponent(text)
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result || '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error || new Error('Could not read image'))
    reader.readAsDataURL(blob)
  })
}

type NativeShareBridge = {
  shareWhatsAppImage?: (base64Png: string, caption: string, phoneDigits: string) => string
}

/**
 * Native Android wrapper bridge: attaches the real picture to WhatsApp directly
 * (ACTION_SEND to com.whatsapp). Returns false in a normal browser/PWA.
 */
export async function shareImageViaNativeApp(blob: Blob, caption: string, digits: string): Promise<boolean> {
  try {
    const bridge = (window as unknown as { AndroidNative?: NativeShareBridge }).AndroidNative
    if (!bridge || typeof bridge.shareWhatsAppImage !== 'function') return false
    const base64 = await blobToBase64(blob)
    const result = String(bridge.shareWhatsAppImage(base64, caption || '', digits || '') || '')
    return result.toLowerCase().startsWith('ok')
  } catch {
    return false
  }
}

/** Open a WhatsApp chat directly (to `digits` when given, otherwise the chat list). */
export function openWhatsApp(digits: string, text: string): void {
  if (isMobileDevice()) {
    // The app scheme opens WhatsApp itself (no browser "Continue to chat" page).
    window.location.href = waAppUrl(digits, text)
    return
  }
  window.open(waWebUrl(digits, text), '_blank', 'noopener')
}
