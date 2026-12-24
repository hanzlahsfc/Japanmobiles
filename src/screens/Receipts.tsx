import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { formatBillDate } from '../lib/bill'
import { isSaleBill } from '../lib/records'
import ReceiptEditor from '../components/ReceiptEditor'
import ReceiptModal from '../components/ReceiptModal'
import type { Bill } from '../types'

const PAGE_SIZE = 30

const matchesQuery = (q: string, ...parts: (string | number | null | undefined)[]) =>
  parts.some((part) => part != null && String(part).toLowerCase().includes(q))

export default function Receipts() {
  const { t, lang } = useLang()
  const ur = lang === 'ur'
  const bills = useStore((s) => s.bills)
  const settings = useStore((s) => s.settings)
  const deleteSaleBill = useStore((s) => s.deleteSaleBill)
  const [mode, setMode] = useState<'history' | 'new'>(() =>
    useStore.getState().bills.filter(isSaleBill).length > 0 ? 'history' : 'new',
  )
  const [copyBill, setCopyBill] = useState<Bill | null>(null)
  const [editBill, setEditBill] = useState<Bill | null>(null)
  const [viewBill, setViewBill] = useState<Bill | null>(null)
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const saleBills = useMemo(() => bills.filter(isSaleBill), [bills])
  const q = query.trim().toLowerCase()
  const filtered = useMemo(() => {
    if (!q) return saleBills
    return saleBills.filter((b) =>
      matchesQuery(
        q,
        b.customer,
        b.customerPhone,
        b.no,
        b.date,
        formatBillDate(b.date),
        b.total,
        b.total.toLocaleString('en-PK'),
        ...b.items.map((item) => item.name),
      ),
    )
  }, [saleBills, q])
  const visible = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])
  const remaining = Math.max(0, filtered.length - visible.length)
  const actions = 'rounded-lg border border-border px-3 py-2 text-xs font-bold text-primary'

  const openNew = () => {
    setCopyBill(null)
    setEditBill(null)
    setMode('new')
  }

  const openEdit = (bill: Bill) => {
    setViewBill(null)
    setCopyBill(null)
    setEditBill(bill)
    setMode('new')
  }

  return (
    <div className="px-4 pt-3 max-w-xl mx-auto">
      <h1 className="text-xl font-bold mb-3">{ur ? 'رسیدیں' : 'Receipts'}</h1>
      <div className="grid grid-cols-2 gap-2 mb-4">
        <button
          type="button"
          onClick={() => setMode('history')}
          className={`py-2.5 rounded-2xl text-sm font-bold cursor-pointer transition-all ${
            mode === 'history' ? 'bg-secondary text-white shadow-md' : 'bg-card border border-border text-muted-foreground'
          }`}
        >
          {ur ? 'رسیدوں کی تاریخ' : 'Receipt History'}
        </button>
        <button
          type="button"
          onClick={openNew}
          className={`py-2.5 rounded-2xl text-sm font-bold cursor-pointer transition-all ${
            mode === 'new' ? 'bg-secondary text-white shadow-md' : 'bg-card border border-border text-muted-foreground'
          }`}
        >
          {editBill ? (ur ? 'انوائس میں ترمیم' : 'Edit Invoice') : copyBill ? (ur ? 'انوائس کاپی' : 'Copy Invoice') : (ur ? 'نئی رسید' : 'New Receipt')}
        </button>
      </div>

      {mode === 'history' && (
        <>
          <div className="relative mb-3">
            <input
              type="search"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setVisibleCount(PAGE_SIZE) }}
              placeholder={ur ? 'تلاش' : 'Search receipt, customer, item or phone'}
              className="w-full rounded-xl border border-border bg-card px-3 py-2.5 pe-10 text-sm [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query !== '' && (
              <button
                type="button"
                onClick={() => { setQuery(''); setVisibleCount(PAGE_SIZE) }}
                aria-label={ur ? 'تلاش صاف کریں' : 'Clear search'}
                className="absolute inset-y-0 end-2 my-auto w-7 h-7 rounded-full grid place-items-center text-lg leading-none text-muted-foreground hover:bg-muted cursor-pointer"
              >
                ×
              </button>
            )}
          </div>

          <ul className="space-y-2">
            {visible.map((b) => (
              <li key={b.id} className="card-ios p-3">
                <button type="button" onClick={() => setViewBill(b)} className="w-full text-start cursor-pointer">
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
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className={actions} onClick={() => setViewBill(b)}>
                    {ur ? 'دیکھیں / پرنٹ کریں' : 'View / print'}
                  </button>
                  <button
                    className={actions}
                    onClick={() => {
                      setCopyBill(b)
                      setEditBill(null)
                      setMode('new')
                    }}
                  >
                    {ur ? 'نئے انوائس میں کاپی کریں' : 'Copy to new invoice'}
                  </button>
                  <button
                    className={`${actions} border-destructive/30 text-destructive`}
                    onClick={() => {
                      if (!confirm(ur ? `انوائس نمبر ${b.no} حذف کریں؟` : `Delete invoice #${b.no}?`)) return
                      if (viewBill?.id === b.id) setViewBill(null)
                      if (editBill?.id === b.id) {
                        setEditBill(null)
                        setMode('history')
                      }
                      deleteSaleBill(b.id)
                    }}
                  >
                    {ur ? 'حذف کریں' : 'Delete'}
                  </button>
                </div>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="text-center text-muted-foreground text-sm py-10 card-ios">
                {q ? (ur ? 'کوئی نتیجہ نہیں' : 'No results') : t('noBills')}
              </li>
            )}
          </ul>
          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full mt-3 py-3 rounded-2xl bg-card border border-border text-sm font-bold text-primary cursor-pointer"
            >
              {t('loadMore')} ({remaining})
            </button>
          )}
          <button
            type="button"
            onClick={openNew}
            className="w-full mt-3 py-3 rounded-2xl bg-primary text-white text-sm font-bold cursor-pointer"
          >
            + {ur ? 'نئی رسید بنائیں' : 'New Receipt'}
          </button>
        </>
      )}

      {mode === 'new' && (
        <ReceiptEditor
          key={editBill ? `edit-${editBill.id}` : copyBill?.id ?? 'new'}
          original={editBill ? undefined : copyBill ?? undefined}
          editingBill={editBill ?? undefined}
          onDone={() => {
            setCopyBill(null)
            setEditBill(null)
            setMode('history')
          }}
        />
      )}

      <ReceiptModal
        bill={viewBill}
        settings={settings}
        onClose={() => setViewBill(null)}
        closeLabel={t('dismiss')}
        onEdit={viewBill ? () => openEdit(viewBill) : undefined}
      />
    </div>
  )
}
