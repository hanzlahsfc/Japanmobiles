// ESC/POS thermal printing over WebUSB (desktop Chrome/Edge).
// On Android, window.print() → Android print dialog → thermal printer is the reliable path.

let device: USBDevice | null = null
let iface: number | null = null
let outEndpoint: number | null = null

export const usbSupported = typeof navigator !== 'undefined' && 'usb' in navigator

export function printerConnected() {
  return !!device && iface !== null && outEndpoint !== null
}

export function usbDeviceName() {
  return printerConnected() ? device?.productName || 'Thermal printer' : ''
}

export async function connectPrinter(): Promise<string> {
  if (!usbSupported) throw new Error('WebUSB not supported on this device')
  const picked = await navigator.usb.requestDevice({
    filters: [{ classCode: 7 }], // printer class
  })
  try {
    await picked.open()
    if (picked.configuration === null) await picked.selectConfiguration(1)
    let claimedIface: number | null = null
    let foundEndpoint: number | null = null
    // claim first printer interface that exposes an OUT endpoint
    for (const intf of picked.configuration!.interfaces) {
      const outEp = intf.alternate.endpoints.find((e) => e.direction === 'out')
      if (outEp) {
        claimedIface = intf.interfaceNumber
        foundEndpoint = outEp.endpointNumber
        await picked.claimInterface(claimedIface)
        break
      }
    }
    if (claimedIface === null || foundEndpoint === null) {
      await picked.close().catch(() => {})
      throw new Error('No writable USB endpoint found on this device')
    }
    device = picked
    iface = claimedIface
    outEndpoint = foundEndpoint
    return device.productName || 'Thermal printer'
  } catch (err) {
    await picked.close().catch(() => {})
    throw err
  }
}

export async function disconnectPrinter() {
  try {
    if (device && iface !== null) await device.releaseInterface(iface)
    await device?.close()
  } catch { /* noop */ }
  device = null
  iface = null
  outEndpoint = null
}

function escPosText(lines: string[]): Uint8Array {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = [new Uint8Array([0x1b, 0x40])] // ESC @ init
  const body = lines.join('\n') + '\n\n\n'
  parts.push(enc.encode(body))
  parts.push(new Uint8Array([0x1d, 0x56, 0x42, 0x00])) // partial cut
  const total = parts.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(total)
  let off = 0
  for (const p of parts) { out.set(p, off); off += p.length }
  return out
}

export async function usbSendRaw(data: Uint8Array): Promise<void> {
  if (!device || outEndpoint === null) throw new Error('No USB printer connected')
  for (let i = 0; i < data.length; i += 4096) {
    const chunk = new Uint8Array(data.slice(i, i + 4096))
    await device.transferOut(outEndpoint, chunk)
  }
}

export async function printLines(lines: string[]): Promise<void> {
  if (!device || outEndpoint === null) throw new Error('No USB printer connected')
  const data = escPosText(lines)
  await usbSendRaw(data)
}
