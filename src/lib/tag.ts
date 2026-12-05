import JsBarcode from 'jsbarcode'
import type { Product, Settings } from '../types'
import { stripEmoji } from './bill'

type ElementStyle = { x: number; y: number; size: number; text: string }
export const tagDefaults = {
  title: { text: 'Japan', x: 50, y: 17, size: 34 },
  subtitle: { text: 'Mobiles & Accessories', x: 50, y: 33, size: 19 },
  product: { text: '{name} {price}', x: 50, y: 47, size: 13 },
  bars: { text: '{barcode}', x: 50, y: 61, size: 33 },
  caption: { text: '{barcode}', x: 50, y: 73, size: 15 },
  warranty: { text: '1 Year', x: 15, y: 90, size: 15 },
  date: { text: '{date}', x: 61, y: 89, size: 24 },
} satisfies Record<string, ElementStyle>
export type TagKey = keyof typeof tagDefaults
export type TagTemplate = Partial<Record<TagKey, Partial<ElementStyle>>> & { underline?: boolean; pricePrefix?: string; barcodeWidth?: number }
export type TagProduct = Pick<Product, 'name' | 'price' | 'barcode'> & { letterCode?: string; warrantyStart?: string; warrantyEnd?: string }

export function tagElement(template: TagTemplate, key: TagKey) {
  const element = { ...tagDefaults[key], ...template[key] }
  if (key === 'subtitle' && element.text === 'Mobile & Accessories') {
    element.text = tagDefaults.subtitle.text
  }
  return element
}

export function renderTag(p: TagProduct, settings: Settings, now = new Date()) {
  const template = settings.tagTemplate ?? {}
  const values = {
    name: stripEmoji(p.name),
    price: settings.labelShowPrice ? (template.pricePrefix ?? 'Rs= ') + p.price : '',
    barcode: p.barcode.trim(),
    shop: settings.shopName || 'Japan Mobiles & Accessories',
    date: [now.getDate(), now.getMonth() + 1, now.getFullYear()].join('-'),
  }
  const canvas = document.createElement('canvas')
  const small = settings.labelSize === 'small'
  canvas.width = small ? 304 : 400
  canvas.height = small ? 200 : 240
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'black'
  for (const key of Object.keys(tagDefaults) as TagKey[]) {
    const el = tagElement(template, key)
    if (key === 'date' && p.warrantyStart && p.warrantyEnd) {
      const dateText = (value: string) => value.split('-').reverse().join('/')
      ctx.font = Math.round(12 * canvas.height / 240) + 'px sans-serif'
      const x = canvas.width * el.x / 100
      const width = 2 * Math.min(x, canvas.width - x) - 4
      ctx.fillText('From ' + dateText(p.warrantyStart), x, canvas.height * 0.84, width)
      ctx.fillText('To ' + dateText(p.warrantyEnd), x, canvas.height * 0.95, width)
      continue
    }
    const x = Math.round(el.x / 100 * canvas.width)
    const y = Math.round(el.y / 100 * canvas.height)
    const available = 2 * Math.min(x, canvas.width - x) - 4
    const size = Math.max(1, Math.round(el.size * canvas.height / 240))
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
      JsBarcode(bars, text, { format: 'CODE128', margin: 10, marginTop: 0, marginBottom: 0, width: 1, height: size, displayValue: false })
      const width = available * (template.barcodeWidth ?? 100) / 100
      const scale = Math.floor(width / bars.width)
      if (scale < 1) throw new Error('Barcode is too wide. Shorten the value or move it closer to the centre.')
      const w = bars.width * scale
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(bars, Math.round(x - w / 2), Math.round(y - size / 2), w, size)
      continue
    }
    ctx.font = key === 'title' ? 'bold ' + size + 'px Georgia, serif' : size + 'px sans-serif'
    ctx.fillText(text, x, y, available)
    if (key === 'date' && (template.underline ?? true)) {
      const width = Math.min(available, ctx.measureText(text).width + 10)
      ctx.fillRect(x - width / 2, Math.min(canvas.height - 1, y + size / 2 + 2), width, 1)
    }
  }
  return canvas
}
