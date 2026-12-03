interface LabelSerialPort extends EventTarget {
  open(options: { baudRate: number }): Promise<void>
  close(): Promise<void>
  writable: WritableStream<Uint8Array> | null
}
const serial = (navigator as Navigator & {
  serial?: { requestPort(options: { filters: { bluetoothServiceClassId: string }[] }): Promise<LabelSerialPort> }
}).serial
export const serialSupported = !!serial
let port: LabelSerialPort | null = null
export const serialConnected = () => !!port?.writable

export async function connectSerial() {
  if (!serial) throw new Error('Use desktop Chrome for paired Bluetooth Classic printers.')
  const selected = await serial.requestPort({ filters: [{ bluetoothServiceClassId: '00001101-0000-1000-8000-00805f9b34fb' }] })
  await selected.open({ baudRate: 115200 })
  port = selected
  selected.addEventListener('disconnect', () => { if (port === selected) port = null }, { once: true })
}
export async function disconnectSerial() {
  await port?.close()
  port = null
}
export async function serialSend(bytes: Uint8Array) {
  if (!port?.writable) throw new Error('Connect the paired Speed-X in Settings first.')
  const writer = port.writable.getWriter()
  try { await writer.write(bytes) } finally { writer.releaseLock() }
}
