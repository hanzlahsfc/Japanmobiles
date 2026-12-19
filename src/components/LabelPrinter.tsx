import { useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { toast } from '../lib/toast'
import { renderTag } from '../lib/tag'
import { printTags } from '../lib/labelpos'
import { anyPrinterConnected, connectBluetoothPrinter, isAndroidBrowser, isIOS } from '../lib/printer'
import { btSupported } from '../lib/blepos'
import type { Product } from '../types'

type LabelJob = { canvas: HTMLCanvasElement; image: string; name: string }

export default function LabelPrinter() {
  const { t, lang } = useLang()
  const settings = useStore((s) => s.settings)
  const products = useStore((s) => s.products)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [copies, setCopies] = useState<Record<string, number>>({})
  const [printImages, setPrintImages] = useState<string[]>([])
  const [printing, setPrinting] = useState(false)
  const [message, setMessage] = useState('')
  const ur = lang === 'ur'

  const q = query.trim().toLowerCase()
  const filtered = products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.barcode.toLowerCase().includes(q) ||
      String(p.price).includes(q),
  )
  const copiesOf = (id: string) => {
    const n = Math.floor(copies[id] ?? 1)
    return Number.isFinite(n) && n > 0 ? n : 1
  }
  const selectedCount = filtered.reduce((total, p) => (picked[p.id] ? total + copiesOf(p.id) : total), 0)

  const browserPrint = (jobs: LabelJob[]) => {
    flushSync(() => setPrintImages(jobs.map((job) => job.image)))
    document.body.classList.add('label-print')
    window.print()
  }

  const printJobs = async (jobs: LabelJob[]) => {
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

  const buildJobs = (items: { product: Product; copies: number }[]): LabelJob[] => {
    const jobs: LabelJob[] = []
    for (const { product, copies: count } of items) {
      const canvas = renderTag(product, { ...settings, ...product.labelSettings }, new Date())
      const image = canvas.toDataURL()
      for (let i = 0; i < count; i++) jobs.push({ canvas, image, name: product.name })
    }
    return jobs
  }

  const printSelected = () => {
    if (printing || selectedCount === 0) return
    try {
      const items = filtered.filter((p) => picked[p.id]).map((product) => ({ product, copies: copiesOf(product.id) }))
      void printJobs(buildJobs(items))
    } catch (err) {
      setMessage(String(err))
    }
  }

  const printOne = (product: Product) => {
    if (printing) return
    try {
      void printJobs(buildJobs([{ product, copies: copiesOf(product.id) }]))
    } catch (err) {
      setMessage(String(err))
    }
  }

  const allPicked = filtered.length > 0 && filtered.every((p) => picked[p.id])

  return (
    <section className="max-w-xl mx-auto">
      <div className="mb-3">
        <h2 className="text-lg font-bold">{ur ? 'لیبل بنائیں' : 'Create label'}</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {ur ? 'محفوظ اشیاء منتخب کریں، تعداد لکھیں اور لیبل پرنٹ کریں۔' : 'Pick saved items, set copies and print labels.'}
        </p>
      </div>

      <div className="relative mb-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ur ? 'تلاش' : 'Search name or barcode'}
          className="w-full rounded-xl border border-border bg-card px-3 py-2.5 pe-9 text-sm"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button
          type="button"
          onClick={() => setPicked(allPicked ? {} : Object.fromEntries(filtered.map((p) => [p.id, true])))}
          className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-primary"
        >
          {allPicked ? (ur ? 'سب ہٹائیں' : 'Clear all') : (ur ? 'سب منتخب کریں' : 'Select all')}
        </button>
        <button
          type="button"
          onClick={printSelected}
          disabled={printing || selectedCount === 0}
          className="rounded-xl bg-primary px-3 py-2 text-xs font-bold text-white disabled:opacity-40"
        >
          {ur ? `منتخب لیبل پرنٹ کریں (${selectedCount})` : `Print selected (${selectedCount} labels)`}
        </button>
      </div>

      <ul className="space-y-2">
        {filtered.map((product) => (
          <li key={product.id} className="card-ios p-3 flex items-start gap-3">
            <input
              type="checkbox"
              checked={!!picked[product.id]}
              onChange={(e) => setPicked((prev) => ({ ...prev, [product.id]: e.target.checked }))}
              aria-label={ur ? 'منتخب کریں' : 'Select'}
              className="mt-1 h-5 w-5 accent-primary"
            />
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm truncate">{product.name}</div>
              <div className="text-xs text-muted-foreground">
                {product.barcode} · {settings.currency} {product.price.toLocaleString('en-PK')}
              </div>
              {product.dealer && (
                <div className="mt-0.5 text-[11px] text-muted-foreground/90">
                  {ur ? 'ڈیلر' : 'Dealer'}: {product.dealer}
                </div>
              )}
            </div>
            <div className="grid gap-1 text-[11px] font-semibold text-muted-foreground justify-items-center">
              <label className="flex flex-col items-center gap-0.5">
                {t('qty')}
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={copiesOf(product.id)}
                  onChange={(e) => setCopies((prev) => ({ ...prev, [product.id]: Math.max(1, Math.min(999, Math.floor(Number(e.target.value)) || 1)) }))}
                  className="w-16 rounded-lg border border-border bg-card px-2 py-1 text-center text-sm font-bold text-foreground"
                />
              </label>
              <button
                type="button"
                disabled={printing}
                onClick={() => printOne(product)}
                className="rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-40"
              >
                {t('print')}
              </button>
            </div>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="text-center text-muted-foreground text-sm py-8 card-ios">
            {q ? (ur ? 'کوئی نتیجہ نہیں' : 'No results') : (ur ? 'ابھی کوئی محفوظ بارکوڈ نہیں' : 'No saved barcodes yet')}
          </li>
        )}
      </ul>

      {message && <p role="alert" className="mt-3 text-xs text-destructive">{message}</p>}

      {printImages.length > 0 &&
        createPortal(
          <div id="label-print">
            <style>{'@media print { @page { size: 50mm 30mm; margin: 0 } }'}</style>
            {printImages.map((image, index) => (
              <img key={index} src={image} alt="" />
            ))}
          </div>,
          document.body,
        )}
    </section>
  )
}
