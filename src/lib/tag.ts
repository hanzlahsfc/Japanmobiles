import JsBarcode from 'jsbarcode'
import type { Product, Settings } from '../types'
import { stripEmoji } from './bill'

type ElementStyle = { x: number; y: number; size: number; text: string }
export const tagDefaults = {
  title: { text: 'Japan', x: 50, y: 9, size: 36 },
  subtitle: { text: 'Mobile & Accessories', x: 50, y: 26, size: 21 },
  product: { text: '{name} {price}', x: 50, y: 44, size: 17 },
  bars: { text: '{barcode}', x: 50, y: 61, size: 44 },
  caption: { text: '{barcode}', x: 50, y: 78, size: 15 },
  warranty: { text: '', x: 50, y: 92, size: 20 },
} satisfies Record<string, ElementStyle>
export type TagKey = keyof typeof tagDefaults
export type TagLayout = 'barcode' | 'list'
export type TagTemplate = Partial<Record<TagKey, Partial<ElementStyle>>> & { underline?: boolean; pricePrefix?: string; barcodeWidth?: number; layout?: TagLayout }
export type TagProduct = Pick<Product, 'name' | 'price' | 'barcode'> & { letterCode?: string; warranty?: string; warrantyStart?: string; warrantyEnd?: string; extraLines?: string[] }

const presetBase = (): TagTemplate => ({
  title: { ...tagDefaults.title },
  subtitle: { ...tagDefaults.subtitle },
  product: { ...tagDefaults.product },
  bars: { ...tagDefaults.bars },
  caption: { ...tagDefaults.caption },
  warranty: { ...tagDefaults.warranty, text: '' },
})

export const TAG_PRESETS: { id: string; label: string; labelUr: string; template: TagTemplate }[] = [
  {
    id: 'with-barcode',
    label: 'Template 1 · With barcode',
    labelUr: 'ٹیمپلیٹ 1 · بارکوڈ کے ساتھ',
    template: { ...presetBase(), layout: 'barcode', warranty: { ...tagDefaults.warranty, text: '' } },
  },
  {
    id: 'with-warranty',
    label: 'Template 2 · With warranty',
    labelUr: 'ٹیمپلیٹ 2 · وارنٹی کے ساتھ',
    template: { ...presetBase(), layout: 'barcode', warranty: { ...tagDefaults.warranty, text: 'Warranty' } },
  },
  {
    id: 'without-barcode',
    label: 'Template 3 · Without barcode',
    labelUr: 'ٹیمپلیٹ 3 · بغیر بارکوڈ',
    template: { ...presetBase(), layout: 'list', warranty: { ...tagDefaults.warranty, text: '' } },
  },
  {
    id: 'without-barcode-warranty',
    label: 'Template 4 · No barcode + warranty',
    labelUr: 'ٹیمپلیٹ 4 · بغیر بارکوڈ وارنٹی کے ساتھ',
    template: { ...presetBase(), layout: 'list', warranty: { ...tagDefaults.warranty, text: 'Warranty' } },
  },
]

export function tagPreset(id: string): TagTemplate {
  const preset = TAG_PRESETS.find((p) => p.id === id) ?? TAG_PRESETS[0]
  return JSON.parse(JSON.stringify(preset.template)) as TagTemplate
}

/** Pick the closest preset for the current saved template. */
export function tagPresetId(template: TagTemplate | undefined): string {
  const layout = template?.layout === 'list' ? 'list' : 'barcode'
  const warrantyOn = !!(template?.warranty?.text ?? '').trim()
  if (layout === 'list') return warrantyOn ? 'without-barcode-warranty' : 'without-barcode'
  return warrantyOn ? 'with-warranty' : 'with-barcode'
}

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
  // The shop asked for the subtitle to be a little bigger on labels, including
  // old saved templates that still carry the earlier 18px size.
  if (key === 'subtitle' && element.text.trim() === 'Mobile & Accessories' && element.size <= 18) {
    element.size = tagDefaults.subtitle.size
  }
  return element
}

/** Split a name into at most two lines, balancing the lines as evenly as possible. */
function splitTagName(text: string, ctx: CanvasRenderingContext2D) {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length > 1) {
    let split = 1
    let best = Infinity
    for (let i = 1; i < words.length; i++) {
      const first = words.slice(0, i).join(' ')
      const second = words.slice(i).join(' ')
      const widest = Math.max(ctx.measureText(first).width, ctx.measureText(second).width)
      if (widest < best) {
        best = widest
        split = i
      }
    }
    return [words.slice(0, split).join(' '), words.slice(split).join(' ')]
  }
  // A single unbroken word: split roughly in half so it can still use two lines.
  const middle = Math.ceil(text.length / 2)
  return [text.slice(0, middle), text.slice(middle)]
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
  const width = canvas.width
  const height = canvas.height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'middle'

  const margin = 10
  const contentWidth = width - margin * 2

  // The thermal printer clips the top of the title. Draw it from a fixed top
  // edge instead of the stored 9% centre, and give it a line box of at least
  // 1.1em so ascenders have breathing room.
  const title = tagElement(template, 'title')
  const titleSize = Math.max(1, Math.round(title.size * height / 240))
  const titleLineHeight = Math.max(titleSize * 1.1, titleSize)
  const titleTop = 14

  // The product name lives between the subtitle and a fixed price line.
  const subtitle = tagElement(template, 'subtitle')
  const subtitleSize = Math.max(1, Math.round(subtitle.size * height / 240))
  // Keep the subtitle clear of the title's 1.1em line box without moving any
  // of the rows below it.
  const subtitleY = Math.max(
    Math.round(subtitle.y / 100 * height),
    Math.ceil(titleTop + titleLineHeight + subtitleSize / 2),
  )
  // Leave a clear gap between "Mobile & Accessories" and the item name.
  const nameTop = subtitleY + subtitleSize / 2 + 9

  // Warranty is a write-in blank. Old records may hold a period text, an end
  // date, or the toggle marker in the saved template — any of them means ON.
  const warrantyOn = !!(p.warranty?.trim() || p.warrantyEnd?.trim() || (template.warranty?.text ?? '').trim())

  // No-barcode list template: shop header, item heading, then 2–5 custom
  // description/price lines (and an optional write-in warranty line).
  if (template.layout === 'list') {
    const titleText = title.text
      .replace(/\{(name|barcode|price|shop|date)\}/g, (_, token: keyof typeof values) => values[token])
      .trim()
    if (titleText) {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#111'
      ctx.font = titleSize + 'px "Oxford", Georgia, "Times New Roman", serif'
      ctx.textBaseline = 'top'
      ctx.fillText(titleText, width / 2, titleTop, contentWidth)
      ctx.textBaseline = 'middle'
    }
    const subText = subtitle.text
      .replace(/\{(name|barcode|price|shop|date)\}/g, (_, token: keyof typeof values) => values[token])
      .trim()
    if (subText) {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#111'
      ctx.font = '700 ' + subtitleSize + 'px sans-serif'
      ctx.fillText(subText, width / 2, subtitleY, contentWidth)
    }

    const heading = stripEmoji(p.name).trim()
    const extra = (p.extraLines ?? []).map((line) => line.trim()).filter(Boolean).slice(0, 5)
    const lines: { text: string; bold?: boolean; preferred: number }[] = []
    if (heading) lines.push({ text: heading, bold: true, preferred: 25 })
    for (const line of extra) lines.push({ text: line, preferred: 20 })
    if (extra.length === 0 && settings.labelShowPrice) {
      lines.push({ text: tagPricePrefix(template.pricePrefix) + p.price, bold: true, preferred: 23 })
    }

    const top = subtitleY + subtitleSize / 2 + 9
    const bottom = Math.round(height * (warrantyOn ? 0.72 : 0.93))
    const span = Math.max(20, bottom - top)
    const lineHeight = Math.min(32, span / Math.max(1, lines.length))
    const centerBlock = (top + bottom) / 2
    const firstY = centerBlock - (lineHeight * (Math.max(1, lines.length) - 1)) / 2
    ctx.textAlign = 'center'
    ctx.fillStyle = '#111'
    lines.forEach((line, i) => {
      let size = Math.min(line.preferred, Math.max(11, Math.floor(lineHeight - 3)))
      ctx.font = (line.bold ? '900 ' : '700 ') + size + 'px sans-serif'
      while (size > 10 && ctx.measureText(line.text).width > contentWidth) {
        size -= 1
        ctx.font = (line.bold ? '900 ' : '700 ') + size + 'px sans-serif'
      }
      ctx.fillText(line.text, width / 2, Math.round(firstY + lineHeight * i), contentWidth)
    })

    if (warrantyOn) {
      const warrantyEl = tagElement(template, 'warranty')
      const custom = (p.warranty ?? '').trim()
      const label = !custom || /^warranty:?$/i.test(custom) ? 'Warranty:' : custom
      const size = Math.max(20, Math.round(warrantyEl.size * height / 240))
      const gap = Math.round(size * 0.3)
      const left = Math.round(width * 0.17)
      const rightEdge = Math.round(width * 0.82)
      ctx.font = '700 ' + size + 'px sans-serif'
      const maxTextWidth = Math.max(1, Math.min(Math.round(contentWidth * 0.55), rightEdge - left - gap))
      const labelWidth = Math.min(ctx.measureText(label).width, maxTextWidth)
      const bottomSafe = height - 4
      const warrantyLineY = Math.round(height * 0.895)
      const maxY = Math.floor(bottomSafe - size / 2)
      const lineY = Math.min(warrantyLineY, maxY)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#111'
      ctx.font = '700 ' + size + 'px sans-serif'
      ctx.fillText(label, left, lineY, maxTextWidth)
      const underlineX = Math.round(left + labelWidth + gap)
      const thickness = Math.max(1, Math.round(size / 12))
      const underlineY = Math.min(Math.round(lineY + size * 0.4), bottomSafe - thickness)
      const underlineWidth = Math.max(1, rightEdge - underlineX)
      ctx.fillRect(underlineX, underlineY, underlineWidth, thickness)
    }
    return canvas
  }

  const product = tagElement(template, 'product')
  const priceSize = Math.max(11, Math.round(product.size * height / 240))
  const priceY = Math.round(height * 0.48)
  const priceTop = priceY - priceSize / 2
  const nameBottom = priceTop - 3

  // Bars sit below the reserved price line, with the caption directly under them.
  // Old templates using 100% or 72% are normalized to the 75% cap.
  const savedBarcodeWidth = template.barcodeWidth
  const barcodePercent = savedBarcodeWidth === undefined || savedBarcodeWidth === 100 || savedBarcodeWidth === 72
    ? 75
    : Math.min(75, savedBarcodeWidth)
  const barsElement = tagElement(template, 'bars')
  const barsWanted = Math.max(1, Math.round(barsElement.size * height / 240))
  const caption = tagElement(template, 'caption')
  const captionSize = Math.max(1, Math.round(caption.size * height / 240))
  const barsTop = Math.ceil(priceY + priceSize / 2 + 4)
  // Keep the caption clear of the write-in warranty underline.
  const barsBottomLimit = Math.floor(height * 0.90 - captionSize - 4)
  const barsHeight = Math.max(12, Math.min(barsWanted, barsBottomLimit - barsTop))
  const barsY = barsTop + barsHeight / 2
  const captionY = Math.round(barsTop + barsHeight + captionSize / 2 + 4)

  const drawProduct = () => {
    // Reserved price line: always drawn at full available width when enabled,
    // and never pushed out by a long item name.
    if (settings.labelShowPrice) {
      ctx.textAlign = 'center'
      ctx.fillStyle = '#111'
      ctx.font = '900 ' + priceSize + 'px sans-serif'
      const price = tagPricePrefix(template.pricePrefix) + p.price
      ctx.fillText(price, width / 2, priceY, contentWidth)
    }

    const name = stripEmoji(p.name).trim()
    if (!name) return
    const minSize = 11
    let size = priceSize
    ctx.textAlign = 'center'
    ctx.fillStyle = '#111'
    ctx.font = '900 ' + size + 'px sans-serif'
    // First shrink the single-line name down to the minimum readable size.
    while (size > minSize && ctx.measureText(name).width > contentWidth) {
      size -= 1
      ctx.font = '900 ' + size + 'px sans-serif'
    }
    if (ctx.measureText(name).width <= contentWidth) {
      ctx.fillText(name, width / 2, (nameTop + nameBottom) / 2, contentWidth)
      return
    }

    // Still too wide even at the minimum: wrap to at most two lines.
    const [first, second] = splitTagName(name, ctx)
    const lineHeight = Math.min(size * 1.2, Math.max(1, nameBottom - nameTop) / 2)
    const centerY = (nameTop + nameBottom) / 2
    const firstY = centerY - lineHeight / 2
    ctx.fillText(first, width / 2, firstY, contentWidth)
    if (second) ctx.fillText(second, width / 2, firstY + lineHeight, contentWidth)
  }

  for (const key of Object.keys(tagDefaults) as TagKey[]) {
    const el = tagElement(template, key)
    const x = Math.round(el.x / 100 * width)
    const available = 2 * Math.min(x, width - x) - 4
    const size = Math.max(1, Math.round(el.size * height / 240))
    if (key === 'warranty') {
      // One bottom-left line: readable write-in text followed by a long pen
      // underline running most of the label width. OFF prints nothing.
      if (!warrantyOn) continue
      const custom = (p.warranty ?? '').trim()
      // Old records used "Warranty" / "Warranty:" as the toggle marker.
      const label = !custom || /^warranty:?$/i.test(custom) ? 'Warranty:' : custom
      const size = Math.max(20, Math.round(el.size * height / 240))
      const gap = Math.round(size * 0.3)
      // Inset from the left toward the middle; leave a wider right margin so
      // the write-in line stops short of the label edge.
      const left = Math.round(width * 0.17)
      const rightEdge = Math.round(width * 0.82)
      ctx.font = '700 ' + size + 'px sans-serif'
      const maxTextWidth = Math.max(1, Math.min(Math.round(contentWidth * 0.55), rightEdge - left - gap))
      const labelWidth = Math.min(ctx.measureText(label).width, maxTextWidth)
      // Pin the write-in row low on the label so there is room to write a date.
      const bottomSafe = height - 4
      const warrantyLineY = Math.round(height * 0.895)
      const maxY = Math.floor(bottomSafe - size / 2)
      const lineY = Math.min(warrantyLineY, maxY)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#111'
      ctx.font = '700 ' + size + 'px sans-serif'
      ctx.fillText(label, left, lineY, maxTextWidth)
      const underlineX = Math.round(left + labelWidth + gap)
      const thickness = Math.max(1, Math.round(size / 12))
      const underlineY = Math.min(Math.round(lineY + size * 0.4), bottomSafe - thickness)
      const underlineWidth = Math.max(1, rightEdge - underlineX)
      ctx.fillRect(underlineX, underlineY, underlineWidth, thickness)
      continue
    }
    if (key === 'product') {
      drawProduct()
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
      // Cap the barcode at 75% of the label.
      const targetWidth = Math.max(20, Math.round(width * Math.max(20, barcodePercent) / 100))
      const renderBars = (moduleWidth: number) => {
        const bars = document.createElement('canvas')
        JsBarcode(bars, text, {
          format: 'CODE128' as const,
          margin: 10,
          marginTop: 0,
          marginBottom: 0,
          height: barsHeight,
          displayValue: false,
          width: moduleWidth,
        })
        return bars
      }
      // Thin modules by default; go to 2 px only when the code is still far
      // narrower than the 75% cap and the wider bars stay inside it.
      let bars = renderBars(1)
      if (bars.width < targetWidth * 0.6) {
        const wider = renderBars(2)
        if (wider.width <= targetWidth) bars = wider
      }
      if (bars.width > targetWidth) throw new Error('Barcode is too wide. Shorten the value or move it closer to the centre.')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(bars, Math.round(width / 2 - bars.width / 2), Math.round(barsY - barsHeight / 2), bars.width, barsHeight)
      continue
    }
    ctx.fillStyle = key === 'subtitle' ? '#111' : key === 'caption' ? '#222' : '#111'
    ctx.font = key === 'title'
      ? size + 'px "Oxford", Georgia, "Times New Roman", serif'
      : key === 'subtitle'
        ? '700 ' + size + 'px sans-serif'
        : key === 'caption'
          ? '900 ' + size + 'px sans-serif'
          : size + 'px sans-serif'
    if (key === 'title') {
      // fillText has no CSS line-height, so top-align the title from a fixed
      // 14 px (1.75 mm) edge and restore the baseline for the other elements.
      const previousBaseline: CanvasTextBaseline = ctx.textBaseline
      ctx.textBaseline = 'top'
      ctx.fillText(text, x, titleTop, available)
      ctx.textBaseline = previousBaseline
      continue
    }
    ctx.fillText(text, x, key === 'caption' ? captionY : Math.round(el.y / 100 * height), available)
  }
  return canvas
}
