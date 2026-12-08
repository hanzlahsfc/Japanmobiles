import { sendRawTo } from './printer'
import { usbSendRaw } from './escpos'
import { btSendRaw } from './blepos'
import { serialSend } from './labelSerial'
import type { Settings } from '../types'

type Raster = { rowBytes: number; height: number; pixels: Uint8Array }

/** Pack a label canvas to the 1-bit, MSB-first raster the printers expect. */
function rasterize(canvas: HTMLCanvasElement): Raster {
  const width = canvas.width
  const height = canvas.height
  const img = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
  const rowBytes = width / 8
  const pixels = new Uint8Array(rowBytes * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < rowBytes; x++) {
      let b = 0
      for (let bit = 0; bit < 8; bit++) {
        const i = (y * width + x * 8 + bit) * 4
        const lum = img[i] * 0.299 + img[i + 1] * 0.587 + img[i + 2] * 0.114
        if (lum < 128) b |= 0x80 >> bit
      }
      pixels[y * rowBytes + x] = b
    }
  }
  return { rowBytes, height, pixels }
}

function concat(parts: Uint8Array[]): Uint8Array {
  let total = 0
  for (const part of parts) total += part.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** One TSPL label. Copies use the printer's own print count so the raster is sent once. */
function tsplLabel(canvas: HTMLCanvasElement, copies: number): Uint8Array {
  const { rowBytes, height, pixels } = rasterize(canvas)
  const enc = new TextEncoder()
  // The label canvas uses 8 dots/mm. In TSPL overwrite mode a set bit is white.
  const header = enc.encode(`SIZE ${canvas.width / 8} mm,${height / 8} mm\r\nCLS\r\nBITMAP 0,0,${rowBytes},${height},0,`)
  const footer = enc.encode(`\r\nPRINT 1,${copies}\r\n`)
  const job = new Uint8Array(header.length + pixels.length + footer.length)
  job.set(header)
  for (let i = 0; i < pixels.length; i++) job[header.length + i] = pixels[i] ^ 0xff
  job.set(footer, header.length + pixels.length)
  return job
}

function escPosRaster(canvas: HTMLCanvasElement): Uint8Array {
  const { rowBytes, height, pixels } = rasterize(canvas)
  const out = new Uint8Array(8 + pixels.length)
  out[0] = 0x1d; out[1] = 0x76; out[2] = 0x30 // GS v 0
  out[3] = 0
  out[4] = rowBytes & 0xff; out[5] = (rowBytes >> 8) & 0xff
  out[6] = height & 0xff; out[7] = (height >> 8) & 0xff
  out.set(pixels, 8)
  return out
}

/** Collapse runs of the same canvas into one job with a copy count. */
function batchCopies(canvases: HTMLCanvasElement[]) {
  const groups: { canvas: HTMLCanvasElement; copies: number }[] = []
  for (const canvas of canvases) {
    const last = groups[groups.length - 1]
    if (last && last.canvas === canvas) last.copies += 1
    else groups.push({ canvas, copies: 1 })
  }
  return groups
}

export async function printTags(
  canvases: HTMLCanvasElement[],
  output?: Settings['labelOutput'],
  kind: 'label' | 'receipt' = 'label',
): Promise<void> {
  if (canvases.length === 0) return
  if (output === 'speedx-usb' || output === 'speedx-ble' || output === 'speedx-serial') {
    // Send the whole batch as one stream: the printer keeps printing instead of
    // waiting for a separate transmission for every label.
    const groups = batchCopies(canvases)
    const job = concat(groups.map(({ canvas, copies }) => tsplLabel(canvas, copies)))
    if (output === 'speedx-usb') return usbSendRaw(job)
    if (output === 'speedx-ble') return btSendRaw(job)
    return serialSend(job)
  }
  const feed = new Uint8Array([0x0a, 0x0a, 0x1d, 0x56, 0x00]) // LF LF partial feed/cut-ish
  const parts: Uint8Array[] = []
  for (const canvas of canvases) parts.push(escPosRaster(canvas), feed)
  await sendRawTo(kind, concat(parts))
}

export function printTag(
  canvas: HTMLCanvasElement,
  output?: Settings['labelOutput'],
  kind: 'label' | 'receipt' = 'label',
): Promise<void> {
  return printTags([canvas], output, kind)
}
