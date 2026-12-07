import JsBarcode from 'jsbarcode'
import type { Product, Settings } from '../types'
import { stripEmoji } from './bill'

type ElementStyle = { x: number; y: number; size: number; text: string }
export const tagDefaults = {
  title: { text: 'Japan', x: 50, y: 14, size: 36 },
  subtitle: { text: 'Mobile & Accessories', x: 50, y: 34, size: 18 },
  product: { text: '{name} {price}', x: 50, y: 44, size: 17 },
  bars: { text: '{barcode}', x: 50, y: 61, size: 56 },
  caption: { text: '{barcode}', x: 50, y: 78, size: 15 },
  warranty: { text: '', x: 50, y: 92, size: 13 },
} satisfies Record<string, ElementStyle>
export type TagKey = keyof typeof tagDefaults
export type TagTemplate = Partial<Record<TagKey, Partial<ElementStyle>>> & { underline?: boolean; pricePrefix?: string; barcodeWidth?: number }
export type TagProduct = Pick<Product, 'name' | 'price' | 'barcode'> & { letterCode?: string; warranty?: string; warrantyStart?: string; warrantyEnd?: string }

/** Old templates stored "Rs=" / "Rs= " — always print the spaced form. */
export function tagPricePrefix(prefix: string | undefined) {
  if (prefix === undefined) return 'Rs = '
  return /^\s*Rs\s*=\s*$/.test(prefix) ? 'Rs = ' : prefix
}

export function tagElement(template: TagTemplate, key: TagKey) {
  const element = { ...tagDefaults[key], ...template[key] }
  // Older saved templates used the plural shop subtitle.
  if (key === 'subtitle' && element.text.trim() === 'Mobiles & Accessories') {
    element.text = tagDefaults.subtitle.text
  }
  return element
}

export function renderTag(p: TagProduct, settings: Settings, now = new Date()) {
  const template = settings.tagTemplate ?? {}
  const values = {
    name: stripEmoji(p.name),
    price: settings.labelShowPrice ? tagPricePrefix(template.pricePrefix) + p.price : '',
    barcode: p.barcode.trim(),
    shop: settings.shopName || 'Japan Mobiles & Accessories',
    date: [now.getDate(), now.getMonth() + 1, now.getFullYear()].join('-'),
  }
  const canvas = document.createElement('canvas')
  // The shop printer always uses 50 mm × 30 mm labels at 8 dots/mm.
  canvas.width = 400
  canvas.height = 240
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.textBaseline = 'middle'
  for (const key of Object.keys(tagDefaults) as TagKey[]) {
    const el = tagElement(template, key)
    const x = Math.round(el.x / 100 * canvas.width)
    const y = Math.round(el.y / 100 * canvas.height)
    const available = 2 * Math.min(x, canvas.width - x) - 4
    const size = Math.max(1, Math.round(el.size * canvas.height / 240))
    if (key === 'warranty') {
      // Warranty is a write-in blank: always print a short, centred underline
      // for a pen. Never print the period, the date, or the word "Warranty".
      const width = Math.round(canvas.width * 0.3)
      const left = Math.round((canvas.width - width) / 2)
      ctx.fillStyle = '#111'
      ctx.fillRect(left, y, width, Math.max(1, Math.round(size / 8)))
      continue
    }
    ctx.textAlign = 'center'
    const templateText = el.text.replace(/\{(name|barcode|price|shop|date)\}/g, (_, token: keyof typeof values) => values[token]).trim()
    // Keep the scannable value intact. The human-readable line can carry the shop's own letters.
    let text = templateText
    if (key === 'caption') {
      if (p.letterCode?.trim()) text = p.letterCode.trim()
      else if (el.text === '{barcode}' && /^[A-Z]{8}$/.test(text)) text = text.slice(0, 4) + ' ( ' + text.slice(4) + ' )'
    }
    if (!text) continue
    if (key === 'bars') {
      const bars = document.createElement('canvas')
      // Old templates defaulted to 100 (%); render those at the new 72% so
      // existing shops get the narrower barcode without editing their label.
      const savedWidth = template.barcodeWidth ?? 72
      const percent = savedWidth === 100 ? 72 : savedWidth
      const targetWidth = Math.max(20, Math.round(canvas.width * Math.min(100, Math.max(20, percent)) / 100))
      // Always render thin (1 px) modules with JsBarcode's quiet-zone margin;
      // never stretch the bars to fill the label.
      const barcode = { format: 'CODE128' as const, margin: 10, marginTop: 0, marginBottom: 0, height: size, displayValue: false, width: 1 }
      JsBarcode(bars, text, barcode)
      if (bars.width > targetWidth) throw new Error('Barcode is too wide. Shorten the value or move it closer to the centre.')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(bars, Math.round(x - bars.width / 2), Math.round(y - size / 2), bars.width, size)
      continue
    }
    ctx.fillStyle = key === 'subtitle' ? '#444' : key === 'caption' ? '#222' : '#111'
    ctx.font = key === 'title'
      ? 'bold ' + size + 'px Georgia, Times New Roman, serif'
      : key === 'product' || key === 'caption'
        ? '900 ' + size + 'px sans-serif'
        : size + 'px sans-serif'
    ctx.fillText(text, x, y, available)
  }
  return canvas
}
