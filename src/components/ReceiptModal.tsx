import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Bill, Settings } from '../types'
import { billHtml, billText, formatBillDate, unitLabel, whatsappUrl } from '../lib/bill'
import { receiptPrinterConnected, printReceiptLines } from '../lib/printer'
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
  const { t, lang } = useLang()
  const [printed, setPrinted] = useState('')
  const [printing, setPrinting] = useState(false)
  const [printNote, setPrintNote] = useState<{ billId: string; kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    if (!printed) return
    const onAfterPrint = () => setPrinted('')
    window.addEventListener('afterprint', onAfterPrint)
    return () => window.removeEventListener('afterprint', onAfterPrint)
  }, [printed])

  const [image, setImage] = useState<{ bill: Bill; settings: Settings; file: File | null } | null>(null)
  useEffect(() => {
    if (!bill) return
    let active = true
    void import('../lib/receiptImage').then(m => m.receiptImage(bill, settings)).then(
      file => { if (active) setImage({ bill, settings, file }) },
      () => { if (active) setImage({ bill, settings, file: null }) },
    )
    return () => { active = false }
  }, [bill, settings])

  if (!bill) return null

  const activeNote = printNote?.billId === bill.id ? printNote : null

  const print = async () => {
    if (printing) return
    setPrinting(true)
    setPrintNote(null)
    if (receiptPrinterConnected()) {
      try {
        await printReceiptLines(billText(bill, settings).split('\n'))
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
    setPrinted(billHtml(bill, settings))
    setTimeout(() => {
      document.body.classList.remove('label-print')
      window.print()
      setPrinting(false)
    }, 60)
  }

  const share = async () => {
    const file = image?.bill === bill && image.settings === settings ? image.file : null
    if (file && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `Bill #${bill.no}` })
        return
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return
      }
    }
    if (file) {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = file.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    }
    window.open(whatsappUrl(bill, settings), '_blank', 'noopener,noreferrer')
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-card w-full max-w-lg rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
        <div className="text-center mb-3">
          <div className="text-2xl">✓</div>
          <h2 className="text-lg font-bold">{t('billNo')} {bill.no}</h2>
          <div className="text-sm text-muted-foreground">
            {formatBillDate(bill.date)} ·{' '}
            {bill.payMethod === 'cash' ? t('payCash') : bill.payMethod === 'qr' ? t('payQr') : t('payCredit')}
            {bill.customer ? ` · ${bill.customer}` : ''}
          </div>
        </div>

        <div className="border border-border rounded-xl divide-y divide-border text-sm mb-4">
          {bill.items.map((it, i) => (
            <div key={i} className="flex justify-between px-3 py-2">
              <span>
                {it.name}
                <span className="text-muted-foreground">
                  {' '}· {it.qty} {unitLabel(it.unit, lang)}
                </span>
              </span>
              <span className="font-medium">Rs {it.amount.toLocaleString('en-PK')}</span>
            </div>
          ))}
          <div className="flex justify-between px-3 py-2 text-muted-foreground">
            <span>{t('subtotal')}</span><span>Rs {bill.subtotal.toLocaleString('en-PK')}</span>
          </div>
          {bill.discountAmount > 0 && (
            <div className="flex justify-between px-3 py-2 text-primary">
              <span>{t('discount')}</span><span>-Rs {bill.discountAmount.toLocaleString('en-PK')}</span>
            </div>
          )}
          <div className="flex justify-between px-3 py-2 font-bold text-base">
            <span>{t('total')}</span><span className="text-primary">Rs {bill.total.toLocaleString('en-PK')}</span>
          </div>
        </div>

        {activeNote && (
          <p className={`text-xs mb-3 text-center font-medium ${activeNote.kind === 'err' ? 'text-destructive' : 'text-primary'}`}>
            {activeNote.text}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => void print()} disabled={printing} className="py-3.5 rounded-xl bg-primary text-white font-semibold cursor-pointer flex items-center justify-center gap-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2m-12-3h12v7H6z"/></svg>
            {printing ? '…' : t('print')}
          </button>
          <button type="button" disabled={image?.bill !== bill || image.settings !== settings} onClick={() => void share()} className="py-3.5 rounded-xl bg-[#25D366] text-white font-semibold cursor-pointer">
            {t('whatsapp')}
          </button>
        </div>

        <button type="button" onClick={onClose} className="w-full mt-3 py-3.5 rounded-xl border border-border font-semibold cursor-pointer">
          {closeLabel || t('newBill')}
        </button>
      </div>

      {/* thermal print target (portaled to body so print layout isn't clipped by modal) */}
      {printed && createPortal(<div id="receipt-print" dangerouslySetInnerHTML={{ __html: printed }} />, document.body)}
    </div>
  )
}
