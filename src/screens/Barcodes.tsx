import { useMemo, useState, type FormEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { randomBarcode } from '../lib/labels'
import { formatBillDate } from '../lib/bill'
import { purchaseRecords } from '../lib/records'
import { toast } from '../lib/toast'
import { renderTag } from '../lib/tag'
import { printTags } from '../lib/labelpos'
import { anyPrinterConnected, connectBluetoothPrinter, isAndroidBrowser, isIOS } from '../lib/printer'
import { btSupported } from '../lib/blepos'
import BarcodeEditor from '../components/BarcodeEditor'
import LabelPrinter from '../components/LabelPrinter'
import PurchaseReceipt from '../components/PurchaseReceipt'
import type { BarcodeLogEntry, Bill, PurchaseRecord } from '../types'

type PrintJob = { canvas: HTMLCanvasElement; image: string; name: string }

type BarcodeTab = 'purchase' | 'items' | 'create' | 'label'

const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const prettyDate = (value?: string) => {
  if (!value) return ''
  const date = new Date(value + 'T00:00:00')
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-GB')
}

function purchaseToLabelEntry(purchase: PurchaseRecord): BarcodeLogEntry {
  return {
    id: `purchase-${purchase.receiptNo ?? purchase.barcode}-${purchase.at}`,
    name: purchase.name,
    barcode: purchase.barcode,
    price: purchase.price,
    unit: 'piece',
    qty: 1,
    at: purchase.at,
    letterCode: purchase.letterCode,
    warranty: purchase.warranty,
    warrantyEnd: purchase.warrantyEnd,
    labelSettings: purchase.labelSettings,
    dealer: purchase.dealer,
    purchaseDate: purchase.purchaseDate,
    purchaseRate: purchase.purchasePrice,
    extraLines: purchase.extraLines,
  }
}

function NewPurchase({
  onSaved,
  ur,
}: {
  onSaved: (bill: Bill) => void
  ur: boolean
}) {
  const { t } = useLang()
  const settings = useStore((s) => s.settings)
  const addPurchaseRecord = useStore((s) => s.addPurchaseRecord)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [purchaseRate, setPurchaseRate] = useState('')
  const [qty, setQty] = useState('1')
  const [dealer, setDealer] = useState('')
  const [purchaseDate, setPurchaseDate] = useState(todayISO)
  const [barcode, setBarcode] = useState('')
  const [letterCode, setLetterCode] = useState('')
  const [warrantyOn, setWarrantyOn] = useState(false)
  const [warrantyText, setWarrantyText] = useState('')
  const [message, setMessage] = useState('')

  const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2'
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const itemName = name.trim()
    const selling = Number(price)
    if (!itemName) return setMessage(ur ? 'آئٹم کا نام لکھیں۔' : 'Enter the item name.')
    if (!Number.isFinite(selling) || selling < 0) return setMessage(ur ? 'درست قیمت لکھیں۔' : 'Enter a valid selling price.')
    const rate = purchaseRate.trim() !== '' && Number.isFinite(Number(purchaseRate)) ? Number(purchaseRate) : undefined
    const qtyN = Math.max(1, Math.floor(Number(qty)) || 1)
    const code = barcode.trim() || randomBarcode()
    const template = settings.tagTemplate ?? {}
    const snapshot = {
      labelSize: settings.labelSize,
      labelShowPrice: settings.labelShowPrice,
      tagTemplate: {
        ...template,
        warranty: { ...(template.warranty ?? {}), text: warrantyOn ? (warrantyText.trim() || 'Warranty') : '' },
      },
    }
    const bill = addPurchaseRecord({
      name: itemName,
      price: selling,
      barcode: code,
      letterCode: letterCode.trim() || undefined,
      warranty: warrantyOn ? (warrantyText.trim() || 'Warranty') : undefined,
      labelSettings: snapshot,
      dealer: dealer.trim() || undefined,
      purchaseDate: purchaseDate || undefined,
      purchasePrice: rate,
      purchaseQty: qtyN,
    })
    // Keep dealer/date for quick entry of the next item from the same dealer.
    setName('')
    setPrice('')
    setPurchaseRate('')
    setQty('1')
    setBarcode('')
    setLetterCode('')
    setWarrantyOn(false)
    setWarrantyText('')
    setMessage('')
    onSaved(bill)
  }

  return (
    <form onSubmit={submit} onChange={() => setMessage('')} className="card-ios p-4 grid gap-3">
      <div>
        <h2 className="text-lg font-bold">{ur ? 'نئی خریداری' : 'New purchase'}</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {ur ? 'خریداری محفوظ کریں، رسید دیکھیں اور لیبل بنائیں۔' : 'Save a purchase, view its receipt and create its label.'}
        </p>
      </div>
      <label>
        {t('name')}
        <input required className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder={ur ? 'آئٹم کا نام' : 'Item name'} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>
          {ur ? 'فروخت قیمت' : 'Selling price'} ({settings.currency})
          <input required className={field} type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label>
          {ur ? 'خریداری قیمت' : 'Purchase rate'} ({settings.currency})
          <input className={field} type="number" min="0" step="0.01" value={purchaseRate} onChange={(e) => setPurchaseRate(e.target.value)} placeholder="0" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label>
          {ur ? 'ڈیلر کا نام' : 'Dealer name'}
          <input className={field} dir="auto" value={dealer} onChange={(e) => setDealer(e.target.value)} placeholder={ur ? 'ڈیلر کا نام' : 'Dealer name'} />
        </label>
        <label>
          {ur ? 'خریداری کی تاریخ' : 'Purchase date'}
          <input className={field} type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label>
          {t('qty')}
          <input className={field} type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <label>
          {t('barcode')}
          <input className={field} value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder={ur ? 'خالی چھوڑیں تو خودکار' : 'Leave blank to auto-generate'} />
        </label>
      </div>
      <label>
        {ur ? 'بارکوڈ کے نیچے حروف' : 'Letters under barcode'}
        <input className={field} dir="auto" value={letterCode} onChange={(e) => setLetterCode(e.target.value)} placeholder="UCFF ( ZHFF )" />
      </label>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 font-semibold cursor-pointer">
        <span>{t('warranty')}</span>
        <input type="checkbox" checked={warrantyOn} onChange={(e) => setWarrantyOn(e.target.checked)} className="w-5 h-5 accent-primary" />
      </label>
      {warrantyOn && (
        <label>
          {ur ? 'وارنٹی متن' : 'Warranty text'}
          <input className={field} dir="auto" value={warrantyText} onChange={(e) => setWarrantyText(e.target.value)} placeholder="Warranty:" />
        </label>
      )}
      {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
      <button type="submit" className="rounded-xl bg-primary text-white py-3 font-bold">
        {ur ? 'خریداری محفوظ کریں اور رسید دیکھیں' : 'Save purchase & show receipt'}
      </button>
    </form>
  )
}

function PurchasedItems({
  ur,
  onView,
  onCreateLabel,
}: {
  ur: boolean
  onView: (bill: Bill) => void
  onCreateLabel: (entry: BarcodeLogEntry) => void
}) {
  const { t } = useLang()
  const bills = useStore((s) => s.bills)
  const settings = useStore((s) => s.settings)
  const deletePurchaseRecord = useStore((s) => s.deletePurchaseRecord)
  const [query, setQuery] = useState('')
  const [copies, setCopies] = useState<Record<string, number>>({})
  const [printImages, setPrintImages] = useState<string[]>([])
  const [printing, setPrinting] = useState(false)
  const [message, setMessage] = useState('')
  const copiesOf = (id: string) => {
    const n = Math.floor(copies[id] ?? 1)
    return Number.isFinite(n) && n > 0 ? n : 1
  }
  const browserPrint = (jobs: PrintJob[]) => {
    flushSync(() => setPrintImages(jobs.map((job) => job.image)))
    document.body.classList.add('label-print')
    window.print()
  }
  const printJobs = async (jobs: PrintJob[]) => {
    if (jobs.length === 0 || printing) return
    setPrinting(true)
    try {
      const directBt = btSupported && (isAndroidBrowser() || isIOS())
      if (directBt && settings.labelOutput !== 'speedx-usb') {
        try {
          await connectBluetoothPrinter()
          await printTags(jobs.map((job) => job.canvas), 'speedx-ble')
        } catch (err) {
          console.warn('BLE label print failed, using browser print', err)
          toast(t('printFallback'))
          browserPrint(jobs)
        }
      } else if (settings.labelOutput?.startsWith('speedx-') || (settings.labelOutput !== 'driver' && anyPrinterConnected())) {
        try {
          await printTags(jobs.map((job) => job.canvas), settings.labelOutput)
        } catch (err) {
          console.warn('Label print failed, using browser print', err)
          toast(isIOS() && !btSupported ? t('iosBtPrint') : t('printFallback'))
          browserPrint(jobs)
        }
      } else {
        if (isIOS() && !btSupported) toast(t('iosBtPrint'))
        browserPrint(jobs)
      }
    } catch (err) {
      setMessage(String(err))
    } finally {
      document.body.classList.remove('label-print')
      setPrinting(false)
      setPrintImages([])
    }
  }
  const printPurchaseLabel = (billId: string, purchase: PurchaseRecord) => {
    if (printing) return
    try {
      const entry = purchaseToLabelEntry(purchase)
      const canvas = renderTag(entry, { ...settings, ...entry.labelSettings }, new Date(entry.at))
      const image = canvas.toDataURL()
      const count = copiesOf(billId)
      void printJobs(Array.from({ length: count }, () => ({ canvas, image, name: entry.name })))
    } catch (err) {
      setMessage(String(err))
    }
  }

  const purchases = useMemo(
    () => purchaseRecords(bills).sort((a, b) => b.purchase.at.localeCompare(a.purchase.at)),
    [bills],
  )
  const q = query.trim().toLowerCase()
  const filtered = purchases.filter(({ purchase }) => {
    if (!q) return true
    return [
      purchase.name,
      purchase.barcode,
      purchase.letterCode,
      purchase.dealer,
      purchase.purchaseDate,
      String(purchase.receiptNo ?? ''),
    ].some((value) => (value ?? '').toLowerCase().includes(q))
  })

  return (
    <>
    <div>
      <div className="mb-3">
        <h2 className="text-lg font-bold">{ur ? 'خریداری اشیاء' : 'Purchased items'}</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {ur ? 'ہر خریداری کی رسید دیکھیں یا اسی آئٹم کا لیبل بنائیں۔' : 'View each purchase receipt or create a label for the item.'}
        </p>
      </div>
      <div className="relative mb-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ur ? 'نام، ڈیلر، بارکوڈ یا رسید نمبر تلاش کریں' : 'Search item, dealer, barcode or receipt #'}
          className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm"
        />
      </div>
      <ul className="space-y-2">
        {filtered.map(({ bill, purchase }) => {
          const qty = Math.max(1, purchase.purchaseQty ?? 1)
          const rate = purchase.purchasePrice ?? purchase.price
          const total = Math.round(rate * qty * 100) / 100
          return (
            <li key={bill.id} className="card-ios p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm break-words">{purchase.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {purchase.barcode}
                    {purchase.letterCode ? ` · ${purchase.letterCode}` : ''}
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="font-extrabold text-sm text-primary">{settings.currency} {total.toLocaleString('en-PK')}</div>
                  {purchase.receiptNo ? (
                    <div className="text-[11px] font-semibold text-muted-foreground">Receipt #{purchase.receiptNo}</div>
                  ) : null}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <div><span className="font-semibold">{ur ? 'ڈیلر' : 'Dealer'}:</span> {purchase.dealer || '-'}</div>
                <div><span className="font-semibold">{ur ? 'تاریخ' : 'Date'}:</span> {prettyDate(purchase.purchaseDate) || formatBillDate(purchase.at)}</div>
                <div><span className="font-semibold">{ur ? 'تعداد' : 'Qty'}:</span> {qty}</div>
                <div><span className="font-semibold">{ur ? 'ریٹ' : 'Rate'}:</span> {rate.toLocaleString('en-PK')}</div>
                <div><span className="font-semibold">{ur ? 'فروخت قیمت' : 'Selling'}:</span> {purchase.price.toLocaleString('en-PK')}</div>
              </div>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <label className="grid gap-0.5 text-[11px] font-semibold text-muted-foreground">
                  {t('qty')}
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={copiesOf(bill.id)}
                    onChange={(e) => setCopies((prev) => ({ ...prev, [bill.id]: Math.max(1, Math.min(999, Math.floor(Number(e.target.value)) || 1)) }))}
                    className="w-16 rounded-lg border border-border bg-card px-2 py-1 text-center text-sm font-bold text-foreground"
                  />
                </label>
                <button
                  type="button"
                  disabled={printing}
                  onClick={() => printPurchaseLabel(bill.id, purchase)}
                  className="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-white disabled:opacity-40"
                >
                  {ur ? 'لیبل پرنٹ کریں' : 'Print label'}
                </button>
                <button
                  type="button"
                  onClick={() => onView(bill)}
                  className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-bold text-primary"
                >
                  {ur ? 'رسید دیکھیں' : 'View receipt'}
                </button>
                <button
                  type="button"
                  onClick={() => onCreateLabel(purchaseToLabelEntry(purchase))}
                  className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-bold text-primary"
                >
                  {ur ? 'لیبل بنائیں' : 'Create label'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(ur ? 'یہ خریداری ریکارڈ حذف کریں؟' : 'Delete this purchase record?')) deletePurchaseRecord(bill.id)
                  }}
                  className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-bold text-destructive"
                >
                  {t('delete')}
                </button>
              </div>
            </li>
          )
        })}
        {filtered.length === 0 && (
          <li className="text-center text-muted-foreground text-sm py-10 card-ios">
            {q
              ? (ur ? 'کوئی نتیجہ نہیں' : 'No results')
              : (ur ? 'ابھی کوئی خریداری محفوظ نہیں' : 'No purchases saved yet')}
          </li>
        )}
      </ul>
    </div>
    {message && <p role="alert" className="mt-3 text-xs text-destructive">{message}</p>}
    {printImages.length > 0 && createPortal(
      <div id="label-print">
        <style>{'@media print { @page { size: 50mm 30mm; margin: 0 } }'}</style>
        {printImages.map((image, index) => (
          <img key={index} src={image} alt="" />
        ))}
      </div>,
      document.body,
    )}
    </>
  )
}

export default function Barcodes() {
  const { lang } = useLang()
  const ur = lang === 'ur'
  const settings = useStore((s) => s.settings)
  const [tab, setTab] = useState<BarcodeTab>('purchase')
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null)
  const [createFrom, setCreateFrom] = useState<BarcodeLogEntry | null>(null)

  const tabs: { id: BarcodeTab; label: string }[] = [
    { id: 'purchase', label: ur ? 'نئی خریداری' : 'New Purchase' },
    { id: 'items', label: ur ? 'خریداری اشیاء' : 'Purchased Items' },
    { id: 'create', label: ur ? 'بارکوڈ بنائیں' : 'Create Barcode' },
    { id: 'label', label: ur ? 'لیبل بنائیں' : 'Create Label' },
  ]

  const openCreate = (entry: BarcodeLogEntry | null = null) => {
    setCreateFrom(entry)
    setTab('create')
  }

  const receiptPurchase = (() => {
    if (!receiptBill) return null
    const rec = receiptBill.record ?? receiptBill.items[0]?.record
    return rec?.type === 'purchase' ? rec.purchase : null
  })()

  return (
    <section className="p-4 max-w-xl mx-auto">
      <h1 className="text-xl font-bold mb-3">{ur ? 'بارکوڈ' : 'Barcode'}</h1>
      <div className="grid grid-cols-4 gap-1.5 mb-4">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              if (item.id === 'create') openCreate(null)
              else setTab(item.id)
            }}
            className={`rounded-2xl px-1.5 py-2.5 text-[11px] font-bold leading-tight cursor-pointer transition-all ${
              tab === item.id
                ? 'bg-secondary text-white shadow-md'
                : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'purchase' && <NewPurchase ur={ur} onSaved={(bill) => setReceiptBill(bill)} />}
      {tab === 'items' && (
        <PurchasedItems
          ur={ur}
          onView={(bill) => setReceiptBill(bill)}
          onCreateLabel={(entry) => openCreate(entry)}
        />
      )}
      {tab === 'create' && <BarcodeEditor key={createFrom?.id ?? 'new'} original={createFrom ?? undefined} />}
      {tab === 'label' && <LabelPrinter />}

      <PurchaseReceipt
        bill={receiptBill}
        settings={settings}
        onClose={() => setReceiptBill(null)}
        onCreateLabel={
          receiptPurchase
            ? () => {
                const entry = purchaseToLabelEntry(receiptPurchase)
                setReceiptBill(null)
                openCreate(entry)
              }
            : undefined
        }
      />
    </section>
  )
}
