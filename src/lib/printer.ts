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

export function isIOS() {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

/**
 * Connect the BLE label printer. Works anywhere Web Bluetooth is exposed:
 * Android Chrome, desktop Chrome/Edge, and iOS browsers/extensions that add
 * the API (Bluefy, beacio/iOSWebBLE). Safari itself has no Web Bluetooth.
 */
export async function connectBluetoothPrinter(): Promise<void> {
  if (!btSupported) {
    throw new Error(isIOS()
      ? 'iPhone Safari cannot print to Bluetooth directly. Open the app in Bluefy or install a Web Bluetooth Safari extension.'
      : 'This browser cannot connect to a Bluetooth printer directly.')
  }
  if (!btConnected()) await connectBtPrinter()
}

/** @deprecated Use connectBluetoothPrinter — kept for older call sites. */
export const connectAndroidBluetoothPrinter = connectBluetoothPrinter

function transportFor(kind: 'receipt' | 'label', s: Settings): '' | 'usb' | 'bt' {
  // One printer is usually connected at a time. Receipts must be able to use
  // the same Speed-X that prints labels — previously a connected BLE/USB
  // printer was excluded for receipts whenever labelOutput was set to a
  // speedx-* mode, which silently forced receipts to the system dialog.
  const usb = printerConnected()
  const bt = btConnected()
  const t = kind === 'receipt' ? s.receiptTransport : s.labelTransport
  if (t === 'usb' && usb) return 'usb'
  if (t === 'bt' && bt) return 'bt'
  // fallback: whichever is connected
  if (bt) return 'bt'
  if (usb) return 'usb'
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
