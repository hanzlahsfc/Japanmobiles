// Bluetooth thermal printer (BLE serial) via Web Bluetooth API.
// Works on Android Chrome + desktop Chrome over HTTPS.

// Common BLE serial service/characteristic UUIDs used by thermal printers
const SERVICE_UUIDS = [
  '0000fff0-0000-1000-8000-00805f9b34fb', // HM-10 / most ESC/POS BLE printers
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 UART service
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // some POS printers
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC transparent serial
  '000018f0-0000-1000-8000-00805f9b34fb',
]
export const btSupported = typeof navigator !== 'undefined' && 'bluetooth' in navigator

let device: BluetoothDevice | null = null
let characteristic: BluetoothRemoteGATTCharacteristic | null = null
const disconnectListeners = new Set<() => void>()

export function btConnected() {
  return !!characteristic
}

export function btDeviceName() {
  return btConnected() ? device?.name || 'Bluetooth printer' : ''
}

export function onBtDisconnect(cb: () => void): () => void {
  disconnectListeners.add(cb)
  return () => disconnectListeners.delete(cb)
}

export async function connectBtPrinter(): Promise<string> {
  if (!btSupported || !navigator.bluetooth) throw new Error('Web Bluetooth not supported')
  const picked = await navigator.bluetooth.requestDevice({
    filters: [...SERVICE_UUIDS.map(uuid => ({ services: [uuid] })), { namePrefix: 'SP-690' }, { namePrefix: 'Speed' }, { namePrefix: 'SPEED' }],
    optionalServices: SERVICE_UUIDS as BluetoothServiceUUID[],
  })
  const server = await picked.gatt!.connect()
  // find a writable characteristic across services
  for (const svcUuid of SERVICE_UUIDS) {
    try {
      const svc = await server.getPrimaryService(svcUuid as BluetoothServiceUUID)
      const chars = await svc.getCharacteristics()
      for (const c of chars) {
        const props = c.properties
        if (props.write || props.writeWithoutResponse) {
          device = picked
          characteristic = c
          picked.addEventListener('gattserverdisconnected', () => {
            characteristic = null
            device = null
            disconnectListeners.forEach((fn) => fn())
          })
          return picked.name || 'Bluetooth printer'
        }
      }
    } catch { /* service not present */ }
  }
  picked.gatt?.disconnect()
  throw new Error('No compatible Bluetooth LE print service found. Bluetooth Classic printers need an Android app; Chrome cannot connect to them.')
}

export async function disconnectBtPrinter() {
  try { device?.gatt?.disconnect() } catch { /* noop */ }
  characteristic = null
  device = null
}

export async function btSendRaw(body: Uint8Array): Promise<void> {
  if (!characteristic) throw new Error('No Bluetooth printer connected')
  for (let i = 0; i < body.length; i += 180) {
    const chunk = body.slice(i, i + 180)
    if (characteristic.properties.writeWithoutResponse) {
      await characteristic.writeValueWithoutResponse(chunk)
    } else {
      await characteristic.writeValue(chunk)
    }
    await new Promise((r) => setTimeout(r, 20))
  }
}

export async function btPrintLines(lines: string[]): Promise<void> {
  if (!characteristic) throw new Error('No Bluetooth printer connected')
  const enc = new TextEncoder()
  const body = new Uint8Array([0x1b, 0x40, ...enc.encode(lines.join('\n') + '\n\n\n'), 0x1d, 0x56, 0x42, 0x00])
  await btSendRaw(body)
}
