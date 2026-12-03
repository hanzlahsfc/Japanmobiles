import { useEffect, useRef, useState, type FormEvent } from 'react'
import { startScan, stopScan } from '../lib/barcode'
import { useLang } from '../useLang'

export default function ScanModal({
  open,
  onClose,
  onScan,
}: {
  open: boolean
  onClose: () => void
  onScan: (code: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onScanRef = useRef(onScan)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onScanRef.current = onScan
    onCloseRef.current = onClose
  }, [onScan, onClose])

  const [error, setError] = useState('')
  const [manualCode, setManualCode] = useState('')
  const { t } = useLang()

  useEffect(() => {
    if (!open || !videoRef.current) return
    let active = true
    let scanned = false
    let stop: (() => void) | undefined

    startScan(
      videoRef.current,
      (code) => {
        if (!active || scanned) return
        scanned = true
        stop?.()
        stopScan()
        onScanRef.current(code)
        onCloseRef.current()
      },
      (e) => {
        if (active) setError(e.message || 'Camera unavailable — enter barcode manually below.')
      },
    ).then((s) => {
      if (!active) {
        s()
        stopScan()
      } else {
        stop = s
      }
    })

    return () => {
      active = false
      stop?.()
      stopScan()
      setError('')
    }
  }, [open])

  if (!open) return null

  const submitManual = (e: FormEvent) => {
    e.preventDefault()
    const code = manualCode.trim()
    if (!code) return
    setManualCode('')
    stopScan()
    onScanRef.current(code)
    onCloseRef.current()
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex flex-col" role="dialog" aria-modal="true" aria-label={t('scan')}>
      <div className="flex items-center justify-between p-4 text-white">
        <div className="font-semibold">{t('scanHint')}</div>
        <button type="button" onClick={onClose} className="w-11 h-11 grid place-items-center rounded-full bg-white/10 cursor-pointer" aria-label={t('cancel')}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div className="flex-1 relative overflow-hidden">
        <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
        <div className="absolute inset-x-8 top-1/2 h-0.5 bg-accent/80 shadow-[0_0_12px_2px_rgba(5,150,105,0.8)]" />
      </div>
      {error && <div className="px-4 pt-3 text-red-300 text-sm text-center bg-black/70">{error}</div>}
      <form onSubmit={submitManual} className="p-4 bg-black/70 flex gap-2">
        <input
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder={t('manualBarcodePlaceholder')}
          className="flex-1 rounded-xl px-3 py-3 text-sm bg-white text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <button
          type="submit"
          disabled={!manualCode.trim()}
          className="px-4 rounded-xl bg-accent text-secondary font-bold text-sm cursor-pointer disabled:opacity-40"
        >
          {t('addItem')}
        </button>
      </form>
    </div>
  )
}
