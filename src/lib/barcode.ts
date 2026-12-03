import type { IScannerControls } from '@zxing/browser'

let controls: IScannerControls | undefined
let scanSession = 0

export async function startScan(
  videoEl: HTMLVideoElement,
  onResult: (text: string) => void,
  onError?: (err: Error) => void,
): Promise<() => void> {
  stopScan()
  const mySession = ++scanSession

  try {
    // Lazy-load @zxing/browser so the barcode library isn't parsed on initial boot.
    // BrowserMultiFormatReader scans both 1D product barcodes (CODE128/EAN/UPC) and QR codes.
    const { BrowserMultiFormatReader } = await import('@zxing/browser')
    if (mySession !== scanSession) return () => {}

    const reader = new BrowserMultiFormatReader()
    const ctrl = await reader.decodeFromVideoDevice(undefined, videoEl, (result, err) => {
      if (mySession !== scanSession) return
      if (result) {
        onResult(result.getText())
      } else if (err && !(err as { name?: string }).name?.includes('NotFound')) {
        onError?.(err as Error)
      }
    })

    if (mySession !== scanSession) {
      ctrl.stop()
      return () => {}
    }
    controls = ctrl
  } catch (e) {
    if (mySession === scanSession) {
      onError?.(e instanceof Error ? e : new Error(String(e)))
    }
    return () => {}
  }
  return () => stopScan()
}

export function stopScan() {
  scanSession++
  try {
    controls?.stop()
  } catch {
    /* ignore cleanup errors */
  }
  controls = undefined
}
