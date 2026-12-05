import { btConnected, btSendRaw, btSupported, connectBtPrinter } from './blepos'
import { printerConnected, printLines, usbSendRaw } from './escpos'
import { useStore } from '../store'
import type { Settings } from '../types'

export function anyPrinterConnected() {
  return btConnected() || printerConnected()
}

export function isAndroidBrowser() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

export async function connectAndroidBluetoothPrinter(): Promise<void> {
  if (!btSupported) {
    throw new Error('Direct Bluetooth printing needs Chrome on Android. The system print dialog cannot connect to this printer.')
  }
  if (!btConnected()) await connectBtPrinter()
}

function transportFor(kind: 'receipt' | 'label', s: Settings): '' | 'usb' | 'bt' {
  // A connected Speed-X is the label printer — don't also use it for receipts.
  const usb = printerConnected() && (kind !== 'receipt' || s.labelOutput !== 'speedx-usb')
  const bt = btConnected() && (kind !== 'receipt' || s.labelOutput !== 'speedx-ble')
  const t = kind === 'receipt' ? s.receiptTransport : s.labelTransport
  if (t === 'usb' && usb) return 'usb'
  if (t === 'bt' && bt) return 'bt'
  // fallback: whichever is connected
  if (usb) return 'usb'
  if (bt) return 'bt'
  return ''
}

export function receiptPrinterConnected() {
  return !!transportFor('receipt', useStore.getState().settings)
}

export async function printReceiptLines(lines: string[]): Promise<void> {
  const tr = transportFor('receipt', useStore.getState().settings)
  if (tr === 'bt') return btPrintLinesFallback(lines)
  if (tr === 'usb') return printLines(lines)
  throw new Error('No printer connected')
}

async function btPrintLinesFallback(lines: string[]) {
  const enc = new TextEncoder()
  const body = new Uint8Array([0x1b, 0x40, ...enc.encode(lines.join('\n') + '\n\n\n'), 0x1d, 0x56, 0x42, 0x00])
  return btSendRaw(body)
}

export async function sendRawTo(kind: 'receipt' | 'label', data: Uint8Array): Promise<void> {
  const tr = transportFor(kind, useStore.getState().settings)
  if (tr === 'bt') return btSendRaw(data)
  if (tr === 'usb') return usbSendRaw(data)
  throw new Error('No printer connected for ' + kind)
}
