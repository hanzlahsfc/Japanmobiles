import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import Barcodes from './Barcodes'
import Receipts from './Receipts'
import type { Bill, BarcodeLogEntry } from '../types'
import { formatBillDate, unitLabel } from '../lib/bill'
import { isSaleBill, ledgerEntries } from '../lib/records'
import ReceiptModal from '../components/ReceiptModal'

const PAGE_SIZE = 30

export default function History({ openReceipt }: { openReceipt: () => void }) {
  const { t, lang } = useLang()
  const bills = useStore((s) => s.bills)
  const barcodeLog = useStore((s) => s.barcodeLog)
  const settings = useStore((s) => s.settings)
  const [tab, setTab] = useState<'receipts' | 'barcodes' | 'ledger'>('receipts')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [view, setView] = useState<Bill | null>(null)

  const [reuseLabel, setReuseLabel] = useState<BarcodeLogEntry | null>(null)
  const [reuseBill, setReuseBill] = useState<Bill | null>(null)
  const addLine = useStore(s => s.addCustomToCart)
  const actions = 'rounded-lg border border-border px-3 py-2 text-xs font-bold text-primary'
  const ur = lang === 'ur'

  // ledger/purchase record rows live in `bills` for sync but aren't sales receipts
  const saleBills = useMemo(() => bills.filter(isSaleBill), [bills])
  const ledger = useMemo(() => ledgerEntries(bills).sort((a, b) => b.entry.at.localeCompare(a.entry.at)), [bills])
  const visibleBills = useMemo(() => saleBills.slice(0, visibleCount), [saleBills, visibleCount])
  const remainingBills = Math.max(0, saleBills.length - visibleBills.length)
  const visibleLog = useMemo(() => barcodeLog.slice(0, visibleCount), [barcodeLog, visibleCount])
  const remainingLog = Math.max(0, barcodeLog.length - visibleLog.length)
  const visibleLedger = useMemo(() => ledger.slice(0, visibleCount), [ledger, visibleCount])
  const remainingLedger = Math.max(0, ledger.length - visibleLedger.length)

  const switchTab = (next: 'receipts' | 'barcodes' | 'ledger') => {
    setTab(next)
    setVisibleCount(PAGE_SIZE)
  }

  if (reuseLabel || reuseBill) {
    const close = () => { setReuseLabel(null); setReuseBill(null) }
    return <div className="p-3">
      <button className={actions} onClick={close}>← {t('history')}</button>
      {reuseLabel && <Barcodes original={reuseLabel} />}
      {reuseBill && <Receipts original={reuseBill} onDone={close} />}
    </div>
  }

  return (
    <div className="px-4 pt-3">
      {/* receipts / barcodes / ledger tabs */}
      <div className="grid grid-cols-3 gap-2 mb-3">
        {(['receipts', 'barcodes', 'ledger'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => switchTab(k)}
            className={`py-2.5 rounded-2xl text-sm font-bold cursor-pointer transition-all ${
              tab === k ? 'bg-secondary text-white shadow-md' : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {k === 'receipts' ? t('receipts') : k === 'barcodes' ? t('barcodeHistory') : t('ledger')}
          </button>
        ))}
      </div>

      {tab === 'receipts' && (
        <>
          <ul className="space-y-2">
            {visibleBills.map((b) => (
              <li key={b.id} className="card-ios p-3">
                <button type="button" onClick={() => setView(b)} className="w-full text-start cursor-pointer">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-sm">{t('billNo')} {b.no}</span>
                    <span className="font-extrabold text-primary">Rs {b.total.toLocaleString('en-PK')}</span>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {formatBillDate(b.date)} · {b.items.length} {t('itemsSold')} ·{' '}
                    {b.payMethod === 'cash' ? t('payCash') : b.payMethod === 'qr' ? t('payQr') : t('payCredit')}
                    {b.customer ? ` · ${b.customer}` : ''}
                  </div>
                </button>
                <div className="mt-2 flex gap-2">
                  <button className={actions} onClick={() => setView(b)}>{ur ? 'دیکھیں / پرنٹ کریں' : 'View / print'}</button>
                  <button className={actions} onClick={() => setReuseBill(b)}>{ur ? 'انوائس کی نقل' : 'Copy to new invoice'}</button>
                </div>
              </li>
            ))}
            {saleBills.length === 0 && <li className="text-center text-muted-foreground text-sm py-10">{t('noBills')}</li>}
          </ul>

          {remainingBills > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full mt-3 py-3 rounded-2xl bg-card border border-border text-sm font-bold text-primary cursor-pointer"
            >
              {t('loadMore')} ({remainingBills})
            </button>
          )}
        </>
      )}

      {tab === 'barcodes' && (
        <>
          <p className="text-xs text-muted-foreground mb-3">{t('barcodeHistoryHint')}</p>
          <ul className="space-y-2">
            {visibleLog.map((e) => (
              <li key={e.id} className="card-ios p-3 flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary grid place-items-center shrink-0">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 5v14M7 5v14M11 5v14M15 5v14M19 5v14M21 5v14"/></svg>
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm truncate">{e.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {e.barcode}{e.letterCode && e.letterCode !== e.barcode ? ` · ${e.letterCode}` : ''} · Rs {e.price}/{unitLabel(e.unit, lang)} · {formatBillDate(e.at)}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className={actions} onClick={() => setReuseLabel(e)}>{ur ? 'دوبارہ استعمال / پرنٹ' : 'Reuse / print label'}</button>
                    <button className={actions} onClick={() => { addLine(e.name, e.unit, e.price, 1, e.barcode); openReceipt() }}>{ur ? 'رسید میں شامل کریں' : 'Add to receipt'}</button>
                  </div>
                </div>
              </li>
            ))}
            {barcodeLog.length === 0 && (
              <li className="text-center text-muted-foreground text-sm py-10">{t('noBarcodeHistory')}</li>
            )}
          </ul>

          {remainingLog > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full mt-3 py-3 rounded-2xl bg-card border border-border text-sm font-bold text-primary cursor-pointer"
            >
              {t('loadMore')} ({remainingLog})
            </button>
          )}
        </>
      )}

      {tab === 'ledger' && (
        <>
          <p className="text-xs text-muted-foreground mb-3">{ur ? 'ہر انٹری کس موبائل سے آئی — اس کے ساتھ محفوظ ہے۔' : 'Every entry records which mobile created it.'}</p>
          <ul className="space-y-2">
            {visibleLedger.map(({ bill, entry }) => (
              <li key={bill.id} className="card-ios p-3 flex items-center gap-3">
                <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 font-bold ${
                  entry.entryKind === 'credit' ? 'bg-destructive/10 text-destructive' : entry.entryKind === 'payment' ? 'bg-positive/10 text-positive' : 'bg-muted text-muted-foreground'
                }`}>
                  {entry.entryKind === 'credit' ? '+' : entry.entryKind === 'payment' ? '−' : '•'}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm truncate">
                    {entry.customerName}
                    {entry.entryKind !== 'note' && (
                      <>
                        {' · '}
                        <span className={entry.entryKind === 'credit' ? 'text-destructive' : 'text-positive'}>
                          {t(entry.entryKind === 'credit' ? 'entryCredit' : 'entryPayment')} {entry.entryKind === 'credit' ? '+' : '−'} Rs {entry.amount.toLocaleString('en-PK')}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {entry.entryKind === 'note' ? (ur ? 'گاہک شامل ہوا' : 'Customer added') : (entry.note || '')}
                    {entry.note && entry.entryKind !== 'note' ? ' · ' : ''}
                    {formatBillDate(entry.at)} · {entry.deviceName}
                    {entry.billNo ? ` · ${t('billNo')} ${entry.billNo}` : ''}
                  </div>
                </div>
              </li>
            ))}
            {ledger.length === 0 && (
              <li className="text-center text-muted-foreground text-sm py-10 card-ios">{ur ? 'ابھی کوئی انٹری نہیں۔' : 'No ledger entries yet.'}</li>
            )}
          </ul>
          {remainingLedger > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full mt-3 py-3 rounded-2xl bg-card border border-border text-sm font-bold text-primary cursor-pointer"
            >
              {t('loadMore')} ({remainingLedger})
            </button>
          )}
        </>
      )}

      <ReceiptModal bill={view} settings={settings} onClose={() => setView(null)} closeLabel={t('dismiss')} />
    </div>
  )
}
