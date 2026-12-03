import JsBarcode from 'jsbarcode'
import { sendRawTo } from './printer'
import { unitLabel, stripEmoji } from './bill'
import type { Lang } from '../i18n'

// Render one price-tag label to a bitmap and send as ESC/POS raster (GS v 0)
export async function printTag(
  p: { name: string; price: number; barcode: string; unit: string },
  lang: Lang,
  size: 'small' | 'medium' = 'small',
  showPrice = true,
): Promise<void> {
  const W = size === 'small' ? 304 : 384 // dots (must be multiple of 8; ~38mm vs ~48mm @203dpi)
  const H = size === 'small' ? 200 : 240 // (~25mm vs ~30mm)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not initialize canvas for label rendering')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#000000'

  // name
  ctx.font = size === 'small' ? 'bold 22px sans-serif' : 'bold 26px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(stripEmoji(p.name).slice(0, 22), W / 2, size === 'small' ? 30 : 36, W - 16)

  // price
  if (showPrice) {
    ctx.font = size === 'small' ? 'bold 36px sans-serif' : 'bold 44px sans-serif'
    ctx.fillText(`Rs ${p.price}`, W / 2, size === 'small' ? 74 : 92)
    ctx.font = size === 'small' ? '18px sans-serif' : '22px sans-serif'
    ctx.fillText(`/ ${unitLabel(p.unit, lang)}`, W / 2, size === 'small' ? 98 : 120)
  }

  // barcode — render to temp canvas then draw
  if (p.barcode) {
    const tmp = document.createElement('canvas')
    try {
      JsBarcode(tmp, p.barcode.trim(), { format: 'CODE128', displayValue: true, fontSize: 18, height: 56, width: 2, margin: 0 })
    } catch {
      throw new Error(`Invalid barcode "${p.barcode}" for ${p.name}`)
    }
    const maxBarcodeH = size === 'small' ? 62 : 70
    const scale = Math.min((W - 24) / tmp.width, maxBarcodeH / tmp.height)
    const dw = tmp.width * scale
    const dh = tmp.height * scale
    ctx.drawImage(tmp, (W - dw) / 2, H - dh - 8, dw, dh)
  }

  // pack to 1-bit raster, MSB first
  const img = ctx.getImageData(0, 0, W, H).data
  const rowBytes = W / 8
  const raster = new Uint8Array(8 + rowBytes * H)
  raster[0] = 0x1d; raster[1] = 0x76; raster[2] = 0x30 // GS v 0
  raster[3] = rowBytes & 0xff; raster[4] = (rowBytes >> 8) & 0xff
  raster[5] = H & 0xff; raster[6] = (H >> 8) & 0xff; raster[7] = 0
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < rowBytes; x++) {
      let b = 0
      for (let bit = 0; bit < 8; bit++) {
        const px = x * 8 + bit
        const i = (y * W + px) * 4
        const lum = img[i] * 0.299 + img[i + 1] * 0.587 + img[i + 2] * 0.114
        if (lum < 128) b |= 0x80 >> bit
      }
      raster[8 + y * rowBytes + x] = b
    }
  }
  const feed = new Uint8Array([0x0a, 0x0a, 0x1d, 0x56, 0x00]) // LF LF partial feed/cut-ish
  const out = new Uint8Array(raster.length + feed.length)
  out.set(raster); out.set(feed, raster.length)
  await sendRawTo('label', out)
}
