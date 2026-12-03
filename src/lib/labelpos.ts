import { sendRawTo } from './printer'

export async function printTag(canvas: HTMLCanvasElement): Promise<void> {
  const W = canvas.width
  const H = canvas.height
  const ctx = canvas.getContext('2d')!
  // pack to 1-bit raster, MSB first
  const img = ctx.getImageData(0, 0, W, H).data
  const rowBytes = W / 8
  const raster = new Uint8Array(8 + rowBytes * H)
  raster[0] = 0x1d; raster[1] = 0x76; raster[2] = 0x30 // GS v 0
  raster[3] = 0
  raster[4] = rowBytes & 0xff; raster[5] = (rowBytes >> 8) & 0xff
  raster[6] = H & 0xff; raster[7] = (H >> 8) & 0xff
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
