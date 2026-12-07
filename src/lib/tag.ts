import JsBarcode from 'jsbarcode'
import type { Product, Settings } from '../types'
import { stripEmoji } from './bill'

type ElementStyle = { x: number; y: number; size: number; text: string }
export const tagDefaults = {
  title: { text: 'Japan', x: 50, y: 14, size: 44 },
  subtitle: { text: 'Mobile & Accessories', x: 50, y: 28, size: 18 },
  product: { text: '{name} {price}', x: 50, y: 40, size: 17 },
  bars: { text: '{barcode}', x: 50, y: 61, size: 56 },
  caption: { text: '{barcode}', x: 50, y: 78, size: 13 },
  warranty: { text: '', x: 3, y: 92, size: 13 },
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
      // Warranty is a bottom-left line: optional period, then either the until
      // date or a hand-drawn underline. OFF (no text, no date) prints nothing.
      const productWarranty = (p.warranty ?? '').trim()
      const templateWarranty = el.text.trim()
      let sources: string[]
      if (productWarranty) {
        sources = [productWarranty]
        // Old records stored only "Warranty" on the product and the period in
        // the saved template, so keep using that period when it exists.
        if (productWarranty.toLowerCase() === 'warranty' && templateWarranty) sources.push(templateWarranty)
      } else if (p.warranty !== undefined) {
        sources = []
      } else {
        sources = [templateWarranty]
      }
      const period = sources.find(t => t && t.toLowerCase() !== 'warranty') ?? ''
      const generic = sources.some(t => t.toLowerCase() === 'warranty')
      const date = p.warrantyEnd ? p.warrantyEnd.split('-').reverse().join('/') : ''
      let text = period
      if (date) text = text ? text + ' ' + date : date
      if (!text && generic) text = 'Warranty'
      if (!text) continue
      const left = Math.round(el.x / 100 * canvas.width)
      const maxWidth = canvas.width - left - 8
      ctx.textAlign = 'left'
      ctx.fillStyle = '#111'
      ctx.font = '600 ' + size + 'px sans-serif'
      ctx.fillText(text, left, y, maxWidth)
      if (!date) {
        const width = Math.min(ctx.measureText(text).width, maxWidth)
        ctx.fillRect(left, Math.round(y + size * 0.62), Math.round(width), Math.max(1, Math.round(size / 10)))
      }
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
      const targetWidth = Math.max(20, Math.round(available * (template.barcodeWidth ?? 100) / 100))
      const barcode = { format: 'CODE128' as const, margin: 10, marginTop: 0, marginBottom: 0, height: size, displayValue: false }
      JsBarcode(bars, text, { ...barcode, width: 1 })
      // Pick the widest whole-pixel module width that still fits the label, so
      // a short code uses the full width instead of sitting in the middle.
      const modules = Math.max(1, bars.width - 20)
      const moduleWidth = Math.max(1, Math.floor((targetWidth - 20) / modules))
      if (moduleWidth > 1) JsBarcode(bars, text, { ...barcode, width: moduleWidth })
      if (bars.width > targetWidth) throw new Error('Barcode is too wide. Shorten the value or move it closer to the centre.')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(bars, Math.round(x - bars.width / 2), Math.round(y - size / 2), bars.width, size)
      continue
    }
    ctx.fillStyle = key === 'subtitle' ? '#444' : key === 'caption' ? '#222' : '#111'
    ctx.font = key === 'title'
      ? 'bold ' + size + 'px Georgia, Times New Roman, serif'
      : key === 'product'
        ? '900 ' + size + 'px sans-serif'
        : size + 'px sans-serif'
    ctx.fillText(text, x, y, available)
  }
  return canvas
}
