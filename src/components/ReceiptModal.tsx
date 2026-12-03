import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Bill, Settings } from '../types'
import Invoice from './Invoice'
import ReceiptShare from './ReceiptShare'
import { printTag } from '../lib/labelpos'
import { receiptPrinterConnected } from '../lib/printer'
import { useLang } from '../useLang'

export default function ReceiptModal({
  bill,
  settings,
  onClose,
  closeLabel,
}: {
  bill: Bill | null
  settings: Settings
  onClose: () => void
  closeLabel?: string
}) {
  const { t } = useLang()
  const paper = useRef<HTMLDivElement>(null)
  const [printed, setPrinted] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [printNote, setPrintNote] = useState<{ billId: string; kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    if (!printed) return
    const onAfterPrint = () => setPrinted(false)
    window.addEventListener('afterprint', onAfterPrint)
    return () => window.removeEventListener('afterprint', onAfterPrint)
  }, [printed])

  if (!bill) return null

  const activeNote = printNote?.billId === bill.id ? printNote : null

  const print = async () => {
    if (printing) return
    setPrinting(true)
    setPrintNote(null)
    if (receiptPrinterConnected()) {
      try {
        const { toCanvas } = await import('html-to-image')
        const node = paper.current!
        await Promise.all(Array.from(node.querySelectorAll('img'), img => img.decode()))
        const canvas = await toCanvas(node, { pixelRatio: 1, canvasWidth: 384,
          canvasHeight: Math.ceil(node.offsetHeight * 384 / node.offsetWidth), backgroundColor: 'white', skipFonts: true })
        await printTag(canvas, undefined, 'receipt')
        setPrintNote({ billId: bill.id, kind: 'ok', text: 'Sent to thermal printer.' })
        setPrinting(false)
        return
      } catch (err) {
        setPrintNote({
          billId: bill.id,
          kind: 'err',
          text: `Thermal printer error (${err instanceof Error ? err.message : String(err)}). Opening browser print…`,
        })
      }
    }
    setPrinted(true)
    setTimeout(() => {
      document.body.classList.remove('label-print')
      window.print()
      setPrinting(false)
    }, 60)
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-card w-full max-w-lg rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
        <div ref={paper}><Invoice bill={bill} settings={settings} /></div>
        {activeNote && (
          <p className={`text-xs mb-3 text-center font-medium ${activeNote.kind === 'err' ? 'text-destructive' : 'text-primary'}`}>
            {activeNote.text}
          </p>
        )}

        <div className="grid gap-3">
          <button type="button" onClick={() => void print()} disabled={printing} className="py-3.5 rounded-xl bg-primary text-white font-semibold cursor-pointer flex items-center justify-center gap-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2m-12-3h12v7H6z"/></svg>
            {printing ? '…' : t('print')}
          </button>
          <ReceiptShare key={bill.id} paper={paper} bill={bill} settings={settings} />
        </div>

        <button type="button" onClick={onClose} className="w-full mt-3 py-3.5 rounded-xl border border-border font-semibold cursor-pointer">
          {closeLabel || t('newBill')}
        </button>
      </div>

      {/* thermal print target (portaled to body so print layout isn't clipped by modal) */}
      {printed && createPortal(<div id="receipt-print"><Invoice bill={bill} settings={settings} /></div>, document.body)}
    </div>
  )
}
