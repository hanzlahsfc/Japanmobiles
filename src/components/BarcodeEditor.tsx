import { useRef, useState, type FormEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { toast } from '../lib/toast'
import { randomBarcode } from '../lib/labels'
import { renderTag, tagElement, tagPreset, tagPresetId, TAG_PRESETS, type TagProduct } from '../lib/tag'
import { printTags } from '../lib/labelpos'
import { anyPrinterConnected, connectBluetoothPrinter, isAndroidBrowser, isIOS } from '../lib/printer'
import { btSupported } from '../lib/blepos'

import type { BarcodeLogEntry, Product } from '../types'

type LabelJob = { canvas: HTMLCanvasElement; image: string; name: string }
type LabelSettings = NonNullable<BarcodeLogEntry['labelSettings']>
type LabelRecord = {
  id?: string
  name: string
  price: number
  barcode: string
  letterCode?: string
  warranty?: string
  warrantyEnd?: string
  labelSettings?: LabelSettings
  dealer?: string
  purchaseDate?: string
  purchaseRate?: number
  extraLines?: string[]
  at?: string
}
type LabelState = { canvas: HTMLCanvasElement; image: string; product: TagProduct; labelSettings?: LabelSettings }
type LabelItem = BarcodeLogEntry | Product
type SelectItem = { key: string; item: LabelItem }

/** Old records stored "Warranty" / "Warranty:" only as the on/off marker. */
const isWarrantyMarker = (value: string | undefined) => /^warranty:?$/i.test((value ?? '').trim())

const todayISO = () => new Date().toISOString().slice(0, 10)

/**
 * Print-copies field. Tapping it selects the current value so a new number
 * replaces it, and the field can be cleared while typing instead of snapping
 * back to 1. Accepts multi-digit counts (up to 999).
 */
function CopiesInput({
  value,
  onChange,
  label,
  className,
  stopClick,
}: {
  value: number
  onChange: (copies: number) => void
  label?: string
  className: string
  stopClick?: boolean
}) {
  const [text, setText] = useState(() => String(value))
  const commit = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 3)
    setText(digits)
    if (digits) onChange(Math.max(1, Number(digits)))
  }
  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      value={text}
      aria-label={label}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => { if (stopClick) e.stopPropagation(); e.currentTarget.select() }}
      onChange={(e) => commit(e.target.value)}
      onBlur={() => {
        const copies = Math.max(1, Math.min(999, Math.floor(Number(text)) || 1))
        setText(String(copies))
        onChange(copies)
      }}
      className={className}
    />
  )
}

export default function Barcodes({ original }: { original?: BarcodeLogEntry }) {
  const { t, lang } = useLang()
  const settings = useStore(s => s.settings)
  const products = useStore(s => s.products)
  const addProduct = useStore(s => s.addProduct)
  const updateProduct = useStore(s => s.updateProduct)
  const deleteProduct = useStore(s => s.deleteProduct)
  const log = useStore(s => s.logBarcodes)
  const barcodeLog = useStore(s => s.barcodeLog)
  const [selected, setSelected] = useState<LabelRecord | undefined>(original)
  const [query, setQuery] = useState('')
  const [selectMode, setSelectMode] = useState(false)
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [copiesById, setCopiesById] = useState<Record<string, number>>({})
  const [labelCopies, setLabelCopies] = useState(1)
  const [printImages, setPrintImages] = useState<string[]>([])
  const formRef = useRef<HTMLFormElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const savedItemRefs = useRef<Record<string, HTMLLIElement | null>>({})
  const [name, setName] = useState(original?.name ?? '')
  const [price, setPrice] = useState(original ? String(original.price) : '')
  const [barcode, setBarcode] = useState(original?.barcode ?? '')
  const [letterCode, setLetterCode] = useState(original?.letterCode ?? '')
  const [dealer, setDealer] = useState(original?.dealer ?? '')
  const [purchaseDate, setPurchaseDate] = useState(() => original?.purchaseDate ?? todayISO())
  const [purchaseRate, setPurchaseRate] = useState(
    original?.purchaseRate !== undefined ? String(original.purchaseRate) : '',
  )
  const [extraLinesText, setExtraLinesText] = useState(() => (original?.extraLines ?? []).join('\n'))
  const labelSettings = { ...settings, ...selected?.labelSettings }
  const savedTemplate = labelSettings.tagTemplate ?? {}
  const [templateId, setTemplateId] = useState(() => tagPresetId(savedTemplate))
  const customTemplateMatches = templateId === tagPresetId(savedTemplate)
  const templateForLabel = customTemplateMatches ? savedTemplate : tagPreset(templateId)
  const templateLayout = templateForLabel.layout === 'list' ? 'list' : 'barcode'
  // Old labels stored their warranty text in the template; turn the toggle on
  // when editing any record that already had warranty text or an end date.
  const savedWarranty = tagElement(labelSettings.tagTemplate ?? {}, 'warranty').text.trim()
  const [warrantyOn, setWarrantyOn] = useState(() =>
    !!original?.warrantyEnd?.trim() || !!savedWarranty || !!(original?.warranty ?? '').trim()
  )
  const [customWarranty, setCustomWarranty] = useState(() => {
    const saved = (original?.warranty ?? '').trim()
    return isWarrantyMarker(saved) ? '' : saved
  })
  const [label, setLabel] = useState<LabelState | null>(() => {
    if (!original) return null
    try {
      const canvas = renderTag(original, { ...settings, ...original.labelSettings }, new Date(original.at))
      return { canvas, image: canvas.toDataURL(), product: original, labelSettings: original.labelSettings }
    } catch { return null }
  })
  const [message, setMessage] = useState('')
  const [printing, setPrinting] = useState(false)
  const ur = lang === 'ur'
  const isEditing = !!selected?.id && products.some(p => p.id === selected.id)
  const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2'
  const prettyPurchaseDate = (value?: string) => {
    if (!value) return ''
    const date = new Date(value + 'T00:00:00')
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-GB')
  }
  /** Dealer / purchase date / purchase rate — details only, never printed. */
  const purchaseDetails = (item: { dealer?: string; purchaseDate?: string; purchaseRate?: number }) => {
    const parts: string[] = []
    if (item.dealer) parts.push(`${ur ? 'ڈیلر' : 'Dealer'}: ${item.dealer}`)
    if (item.purchaseDate) parts.push(`${ur ? 'خریداری' : 'Purchased'}: ${prettyPurchaseDate(item.purchaseDate)}`)
    if (item.purchaseRate !== undefined) parts.push(`${ur ? 'ریٹ' : 'Rate'}: ${settings.currency} ${item.purchaseRate.toLocaleString('en-PK')}`)
    return parts.join(' · ')
  }
  const buildSnapshot = (): LabelSettings => {
    const template = templateForLabel
    const warrantyText = customWarranty.trim()
    return {
      labelSize: labelSettings.labelSize,
      labelShowPrice: labelSettings.labelShowPrice,
      // Store the on marker when the custom field is blank; OFF clears it.
      tagTemplate: { ...template, layout: templateLayout === 'list' ? 'list' : 'barcode', warranty: { ...template?.warranty, text: warrantyOn ? (warrantyText || 'Warranty') : '' } },
    }
  }
  const formProduct = (fallbackBarcode?: string) => {
    const code = barcode.trim() || fallbackBarcode || randomBarcode()
    const warrantyText = customWarranty.trim()
    const rate = Number(purchaseRate)
    return {
      name: name.trim(),
      price: Number(price),
      barcode: code,
      letterCode: letterCode.trim() || undefined,
      warranty: warrantyOn ? (warrantyText || 'Warranty') : '',
      warrantyEnd: undefined,
      extraLines: extraLinesText.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 5),
      // Purchase details are shown in item details only — the label template
      // never reads them, so they cannot leak onto the printed label.
      dealer: dealer.trim() || undefined,
      purchaseDate: purchaseDate || undefined,
      purchaseRate: purchaseRate.trim() !== '' && Number.isFinite(rate) ? rate : undefined,
    }
  }
  const generate = (event: FormEvent) => {
    event.preventDefault()
    const product = formProduct()
    if (!product.name) return
    try {
      const snapshot = buildSnapshot()
      const canvas = renderTag(product, { ...settings, ...snapshot })
      const image = canvas.toDataURL()
      log([{ ...product, qty: 1, unit: 'piece', labelSettings: snapshot }])
      setLabel({ canvas, image, product, labelSettings: snapshot })
      setBarcode(product.barcode)
      setMessage('')
    } catch (err) { setMessage(String(err)) }
  }
  const loadRecord = (entry: LabelRecord) => {
    setSelected(entry)
    setName(entry.name)
    setPrice(String(entry.price))
    setBarcode(entry.barcode)
    setLetterCode(entry.letterCode ?? '')
    setDealer(entry.dealer ?? '')
    setPurchaseDate(entry.purchaseDate ?? todayISO())
    setPurchaseRate(entry.purchaseRate !== undefined ? String(entry.purchaseRate) : '')
    const savedTemplateForEntry = { ...settings, ...entry.labelSettings }.tagTemplate ?? {}
    const saved = tagElement(savedTemplateForEntry, 'warranty').text.trim()
    setWarrantyOn(!!entry.warrantyEnd?.trim() || !!saved || !!(entry.warranty ?? '').trim())
    const entryWarranty = (entry.warranty ?? '').trim()
    setCustomWarranty(isWarrantyMarker(entryWarranty) ? '' : entryWarranty)
    setExtraLinesText((entry.extraLines ?? []).join('\n'))
    setTemplateId(tagPresetId(savedTemplateForEntry))
    try {
      const canvas = renderTag(entry, { ...settings, ...entry.labelSettings }, entry.at ? new Date(entry.at) : new Date())
      setLabel({ canvas, image: canvas.toDataURL(), product: entry, labelSettings: entry.labelSettings })
    } catch { setLabel(null) }
    setMessage('')
  }
  const loadSaved = (product: Product) => {
    loadRecord({
      id: product.id,
      name: product.name,
      price: product.price,
      barcode: product.barcode,
      letterCode: product.letterCode,
      warranty: product.warranty,
      warrantyEnd: product.warrantyEnd,
      labelSettings: product.labelSettings,
      dealer: product.dealer,
      purchaseDate: product.purchaseDate,
      purchaseRate: product.purchaseRate,
      extraLines: product.extraLines,
    })
    // The form lives below the saved list, so bring it into view after Edit
    // and put the cursor in the first field.
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      nameRef.current?.focus({ preventScroll: true })
    })
  }
  const cancelEdit = () => {
    // Leave edit mode without touching the saved record. The next Save should
    // create a fresh barcode rather than updating the one that was selected.
    setSelected(undefined)
    setName('')
    setPrice('')
    setBarcode('')
    setLetterCode('')
    setDealer('')
    setPurchaseDate(todayISO())
    setPurchaseRate('')
    setWarrantyOn(false)
    setCustomWarranty('')
    setExtraLinesText('')
    setTemplateId(tagPresetId(settings.tagTemplate))
    setLabel(null)
    setMessage('')
  }
  const search = query.trim().toLowerCase()
  const matchesSearch = (item: { name: string; barcode: string; price: number }) =>
    !search ||
    item.name.toLowerCase().includes(search) ||
    item.barcode.toLowerCase().includes(search) ||
    String(item.price).includes(search)
  const savedMatches = products.filter(matchesSearch)
  const savedMatchIds = new Set(savedMatches.map(p => p.id))
  const savedMatchBarcodes = new Set(savedMatches.map(p => p.barcode).filter(Boolean))
  // Saved barcodes are the primary source; keep older log entries selectable
  // too, without showing the same item twice when it has already been saved.
  const historyMatches = (search ? barcodeLog.filter(matchesSearch) : barcodeLog)
    .filter(e => !savedMatchIds.has(e.id) && !(e.barcode && savedMatchBarcodes.has(e.barcode)))
  const selectItems: SelectItem[] = [
    ...savedMatches.map(p => ({ key: `saved:${p.id}`, item: p })),
    ...historyMatches.map(e => ({ key: `log:${e.id}`, item: e })),
  ]
  const copiesOf = (key: string) => {
    const value = Math.floor(copiesById[key] ?? 1)
    return Number.isFinite(value) && value > 0 ? value : 1
  }
  const selectedLabels = selectItems.reduce((total, { key }) => picked[key] ? total + copiesOf(key) : total, 0)
  const browserPrint = (jobs: LabelJob[]) => {
    flushSync(() => setPrintImages(jobs.map(job => job.image)))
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
          await printTags(jobs.map(job => job.canvas), 'speedx-ble')
        } catch (err) {
          // BLE connect/print failed — fall back to the system print screen
          console.warn('BLE label print failed, using browser print', err)
          toast(t('printFallback'))
          browserPrint(jobs)
        }
      } else if (settings.labelOutput?.startsWith('speedx-') || (settings.labelOutput !== 'driver' && anyPrinterConnected())) {
        try {
          await printTags(jobs.map(job => job.canvas), settings.labelOutput)
        } catch (err) {
          // The configured printer isn't reachable from this device/browser.
          console.warn('Label print failed, using browser print', err)
          toast(isIOS() && !btSupported ? t('iosBtPrint') : t('printFallback'))
          browserPrint(jobs)
        }
      } else {
        if (isIOS() && !btSupported) toast(t('iosBtPrint'))
        browserPrint(jobs)
      }
    } catch (err) { setMessage(String(err)) }
    finally { document.body.classList.remove('label-print'); setPrinting(false); setPrintImages([]) }
  }
  const print = () => {
    if (!label || printing) return
    const copies = Math.max(1, Math.floor(labelCopies) || 1)
    void printJobs(Array.from({ length: copies }, () => ({ canvas: label.canvas, image: label.image, name: label.product.name })))
  }
  const atOf = (item: LabelItem) => 'at' in item ? new Date(item.at) : new Date()
  const renderItem = (item: LabelItem) =>
    renderTag(item, { ...settings, ...item.labelSettings }, atOf(item))
  const reprintItem = (item: LabelItem, key: string) => {
    if (printing) return
    try {
      const canvas = renderItem(item)
      const image = canvas.toDataURL()
      const copies = copiesOf(key)
      void printJobs(Array.from({ length: copies }, () => ({ canvas, image, name: item.name })))
    } catch (err) { setMessage(String(err)) }
  }
  const buildSelectedJobs = () => {
    const jobs: LabelJob[] = []
    for (const { key, item } of selectItems) {
      if (!picked[key]) continue
      const canvas = renderItem(item)
      const image = canvas.toDataURL()
      for (let i = 0; i < copiesOf(key); i++) jobs.push({ canvas, image, name: item.name })
    }
    return jobs
  }
  const printSelected = () => {
    if (printing || selectedLabels === 0) return
    try {
      void printJobs(buildSelectedJobs())
    } catch (err) { setMessage(String(err)) }
  }
  const save = () => {
    // Always save what is in the form now — not the preview's stale product.
    const product = formProduct()
    const productName = product.name.trim()
    if (!productName) {
      setMessage(ur ? 'محفوظ کرنے کے لیے نام درج کریں۔' : 'Enter a name before saving.')
      return
    }
    const snapshot = buildSnapshot()
    let nextLabel: LabelState | null = null
    try {
      const canvas = renderTag(product, { ...settings, ...snapshot })
      nextLabel = { canvas, image: canvas.toDataURL(), product, labelSettings: snapshot }
    } catch {
      // Keep the old preview if the new one cannot be drawn; still save.
    }
    const targetId = selected?.id && products.some(p => p.id === selected.id) ? selected.id : undefined
    const existing = products.find(p => p.id === targetId)
      ?? products.find(p => !!p.barcode && p.barcode === product.barcode.trim())
    const payload = {
      name: productName,
      price: Math.max(0, Number(product.price) || 0),
      barcode: product.barcode.trim(),
      unit: existing?.unit ?? 'piece' as const,
      letterCode: product.letterCode?.trim() || undefined,
      warranty: product.warranty ?? '',
      warrantyEnd: product.warrantyEnd || undefined,
      labelSettings: snapshot,
    }
    if (existing) {
      updateProduct(existing.id, payload)
      // After updating an edited saved barcode, go back to its row in the list.
      if (targetId) {
        const id = existing.id
        requestAnimationFrame(() => requestAnimationFrame(() => {
          savedItemRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }))
      }
    } else addProduct(payload)
    if (nextLabel) setLabel(nextLabel)
    setBarcode(product.barcode)
    setMessage(ur ? 'بارکوڈ محفوظ ہو گیا' : 'Barcode saved')
  }
  const deleteSaved = (product: Product) => {
    deleteProduct(product.id)
    setMessage(ur ? 'بارکوڈ حذف ہو گیا' : 'Barcode deleted')
  }
  return <section className="p-4 max-w-xl mx-auto">
    <h1 className="text-xl font-bold mb-4">{t('generateBarcode')}</h1>
    {(products.length > 0 || barcodeLog.length > 0) && <div className="mb-4">
      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={ur ? 'تلاش' : 'Search'}
          aria-label={ur ? 'تلاش' : 'Search'}
          dir="auto"
          className="w-full rounded-xl border border-border bg-card px-3 py-2 pr-10"
        />
        {query !== '' && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={ur ? 'تلاش صاف کریں' : 'Clear search'}
            className="absolute inset-y-0 right-0 px-3 grid place-items-center text-lg text-muted-foreground"
          >
            ×
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectMode(on => !on)}
          aria-pressed={selectMode}
          className={selectMode
            ? 'rounded-xl bg-primary px-3 py-2 text-sm font-bold text-white'
            : 'rounded-xl border border-border bg-card px-3 py-2 text-sm font-bold text-primary'}
        >
          {selectMode ? (ur ? 'انتخاب بند کریں' : 'Close select') : (ur ? 'منتخب کریں' : 'Select')}
        </button>
        {selectMode && (
          <button
            type="button"
            onClick={printSelected}
            disabled={printing || selectedLabels === 0}
            className="rounded-xl bg-primary px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            {ur ? `منتخب پرنٹ کریں (${selectedLabels} لیبل)` : `Print selected (${selectedLabels} labels)`}
          </button>
        )}
      </div>
      {selectMode ? (
        <ul className="mt-2 space-y-2">
          {selectItems.map(({ key, item }) => (
            <li
              key={key}
              onClick={() => loadRecord(item)}
              className="card-ios p-3 flex items-start gap-3 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={!!picked[key]}
                onClick={e => e.stopPropagation()}
                onChange={e => setPicked(prev => ({ ...prev, [key]: e.target.checked }))}
                aria-label={ur ? 'منتخب کریں' : 'Select'}
                className="mt-1 h-5 w-5 accent-primary"
              />
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm truncate">{item.name}</div>
                <div className="text-xs text-muted-foreground">{item.barcode} · {settings.currency} {item.price}</div>
                {purchaseDetails(item) && (
                  <div className="mt-0.5 text-[11px] text-muted-foreground/90 break-words">{purchaseDetails(item)}</div>
                )}
                {'active' in item && (
                  <div className="mt-2 flex flex-wrap gap-1.5" onClick={e => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => loadSaved(item)}
                      className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-bold text-primary"
                    >
                      {t('edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSaved(item)}
                      className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-bold text-destructive"
                    >
                      {t('delete')}
                    </button>
                  </div>
                )}
              </div>
              <div className="grid gap-1 text-[11px] font-semibold text-muted-foreground">
                <label>
                  {t('qty')}
                  <CopiesInput
                    value={copiesOf(key)}
                    onChange={next => setCopiesById(prev => ({ ...prev, [key]: next }))}
                    label={t('qty')}
                    stopClick
                    className="mt-0.5 w-16 rounded-lg border border-border bg-card px-2 py-1 text-center text-sm font-bold text-foreground"
                  />
                </label>
                {'active' in item && (
                  <button
                    type="button"
                    disabled={printing}
                    onClick={e => { e.stopPropagation(); reprintItem(item, key) }}
                    className="rounded-lg bg-primary px-2 py-1 text-[11px] font-bold text-white disabled:opacity-40"
                  >
                    {t('print')}
                  </button>
                )}
              </div>
            </li>
          ))}
          {selectItems.length === 0 && (
            <li className="text-center text-muted-foreground text-sm py-6">
              {search ? (ur ? 'کوئی نتیجہ نہیں' : 'No results') : (ur ? 'ابھی کوئی بارکوڈ نہیں' : 'No barcodes yet')}
            </li>
          )}
        </ul>
      ) : (
        <>
          <div className="mt-3">
            <h2 className="font-bold text-sm mb-2">{ur ? 'محفوظ بارکوڈز' : 'Saved barcodes'}</h2>
            <ul className="space-y-2">
              {savedMatches.map(product => (
                <li
                  key={product.id}
                  ref={el => { savedItemRefs.current[product.id] = el }}
                  data-product-id={product.id}
                  className="card-ios p-3"
                >
                  <button
                    type="button"
                    onClick={() => loadSaved(product)}
                    className="w-full text-start cursor-pointer"
                  >
                    <div className="font-semibold text-sm truncate">{product.name}</div>
                    <div className="text-xs text-muted-foreground">{product.barcode} · {settings.currency} {product.price}</div>
                    {purchaseDetails(product) && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground/90 break-words">{purchaseDetails(product)}</div>
                    )}
                  </button>
                  <div className="mt-2 flex flex-wrap items-end gap-1.5">
                    <label className="grid gap-1 text-[11px] font-semibold text-muted-foreground">
                      {t('qty')}
                      <CopiesInput
                        value={copiesOf(`saved:${product.id}`)}
                        onChange={next => setCopiesById(prev => ({ ...prev, [`saved:${product.id}`]: next }))}
                        label={t('qty')}
                        className="w-16 rounded-lg border border-border bg-card px-2 py-1 text-center text-sm font-bold text-foreground"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={printing}
                      onClick={() => reprintItem(product, `saved:${product.id}`)}
                      className="rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-40"
                    >
                      {t('print')}
                    </button>
                    <button
                      type="button"
                      onClick={() => loadSaved(product)}
                      className="rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-bold text-primary"
                    >
                      {t('edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSaved(product)}
                      className="rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-bold text-destructive"
                    >
                      {t('delete')}
                    </button>
                  </div>
                </li>
              ))}
              {savedMatches.length === 0 && (
                <li className="text-center text-muted-foreground text-sm py-6">
                  {search ? (ur ? 'کوئی محفوظ نتیجہ نہیں' : 'No saved matches') : (ur ? 'ابھی کوئی محفوظ بارکوڈ نہیں' : 'No saved barcodes yet')}
                </li>
              )}
            </ul>
          </div>
          {search !== '' && historyMatches.length > 0 && (
            <ul className="mt-2 space-y-2">
              <li className="text-xs font-bold text-muted-foreground mt-3">{ur ? 'بارکوڈ ہسٹری' : 'Barcode history'}</li>
              {historyMatches.map(entry => (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => loadRecord(entry)}
                    className="w-full text-start card-ios p-3 cursor-pointer"
                  >
                    <div className="font-semibold text-sm truncate">{entry.name}</div>
                    <div className="text-xs text-muted-foreground">{entry.barcode} · {settings.currency} {entry.price}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>}
    <form ref={formRef} onSubmit={generate} onChange={() => setMessage('')} className="card-ios p-4 grid gap-3 scroll-mt-28">
      {isEditing && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2">
          <span className="min-w-0 font-bold text-primary">
            {`${ur ? 'ترمیم' : 'Editing'}: `}
            <span dir="auto">{name.trim() || selected?.name}</span>
          </span>
          <button
            type="button"
            onClick={cancelEdit}
            className="shrink-0 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-primary"
          >
            {ur ? 'منسوخ کریں' : 'Cancel'}
          </button>
        </div>
      )}
      <label>{ur ? 'لیبل ٹیمپلیٹ' : 'Label template'}
        <select
          className={field}
          value={templateId}
          onChange={e => {
            const id = e.target.value
            setTemplateId(id)
            const warrantyTemplate = !!(tagPreset(id).warranty?.text ?? '').trim()
            setWarrantyOn(warrantyTemplate)
            setMessage('')
          }}
        >
          {TAG_PRESETS.map(p => (
            <option key={p.id} value={p.id}>{ur ? p.labelUr : p.label}</option>
          ))}
        </select>
      </label>
      <label>{t('name')}<input required ref={nameRef} className={field} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>{t('price')} ({settings.currency})<input required className={field} type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} /></label>
      {templateLayout === 'list' && (
        <label>{ur ? 'اضافی لائنیں (ہر لائن الگ)' : 'Item / price lines (one per line)'}
          <textarea
            className={field}
            rows={4}
            dir="auto"
            value={extraLinesText}
            placeholder={'Other Series Rs = 1200\nUFF (NFF)\n17/18 Series Rs = 1300'}
            onChange={e => setExtraLinesText(e.target.value)}
          />
        </label>
      )}
      <div className="rounded-xl border border-border bg-muted/50 p-3 grid gap-3">
        <div className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          {ur ? 'خریداری کی تفصیل — لیبل پر نہیں چھپے گی' : 'Purchase details — not printed on the label'}
        </div>
        <label>{ur ? 'ڈیلر' : 'Dealer'}
          <input className={field} dir="auto" value={dealer} placeholder={ur ? 'ڈیلر کا نام' : 'Dealer name'} onChange={e => setDealer(e.target.value)} />
        </label>
        <div className="grid grid-cols-1 gap-3">
          <label>{ur ? 'خریداری کی تاریخ' : 'Purchase date'}
            <input className={field} type="date" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} />
          </label>
          <label>{ur ? 'خریداری ریٹ' : 'Purchase rate'} ({settings.currency})
            <input className={field} type="number" min="0" step="0.01" value={purchaseRate} placeholder="0" onChange={e => setPurchaseRate(e.target.value)} />
          </label>
        </div>
      </div>
      {templateLayout === 'barcode' ? (
        <>
          <label>{t('barcode')}<input className={field} value={barcode} placeholder={ur ? 'خودکار کوڈ کے لیے خالی چھوڑیں' : 'Leave blank to generate a code'} onChange={e => setBarcode(e.target.value)} /></label>
          <label>{ur ? 'بارکوڈ کے نیچے حروف' : 'Letters under barcode'}
            <input className={field} dir="auto" value={letterCode} placeholder="UCFF ( ZHFF )" onChange={e => setLetterCode(e.target.value)} />
          </label>
        </>
      ) : (
        <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
          {ur ? 'اس ٹیمپلیٹ میں بارکوڈ نہیں چھپتا — اوپر دی گئی لائنیں لیبل پر آئیں گی۔' : 'This template prints no barcode — the lines above are printed on the label.'}
        </p>
      )}
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 font-semibold cursor-pointer">
        <span>{t('warranty')}</span>
        <input
          type="checkbox"
          checked={warrantyOn}
          onChange={e => setWarrantyOn(e.target.checked)}
          className="w-5 h-5 accent-primary"
        />
      </label>
      {warrantyOn && (
        <label>{ur ? 'وارنٹی متن' : 'Warranty text'}
          <input
            className={field}
            dir="auto"
            value={customWarranty}
            placeholder="Warranty:"
            onChange={e => setCustomWarranty(e.target.value)}
          />
        </label>
      )}
      <button className="rounded-xl bg-primary text-white py-3 font-bold">{t('generateBarcode')}</button>
    </form>
    {(label || selected) && <div className="card-ios p-4 mt-4 grid gap-3">
      {label && <img className="w-full max-w-sm mx-auto" src={label.image} alt={label.product.name} />}
      <div className="flex items-end gap-2">
        <label className="grid gap-1 text-[11px] font-semibold text-muted-foreground">
          {t('qty')}
          <CopiesInput
            value={labelCopies}
            onChange={setLabelCopies}
            label={t('qty')}
            className="w-20 rounded-xl border border-border bg-card px-3 py-2 text-center text-base font-bold text-foreground"
          />
        </label>
        <button className="flex-1 bg-primary text-white rounded-xl py-3" disabled={!label || printing} onClick={print}>{t('print')}</button>
        <button className="flex-1 border border-border bg-card text-primary rounded-xl py-3 font-bold" onClick={save}>{t('save')}</button>
      </div>
    </div>}
    {message && <p role="alert">{message}</p>}
    {(label || printImages.length > 0) && createPortal(
      <div id="label-print">
        <style>{'@media print { @page { size: 50mm 30mm; margin: 0 } }'}</style>
        {(printImages.length > 0 ? printImages : label ? [label.image] : []).map((image, index) => (
          <img key={index} src={image} alt="" />
        ))}
      </div>,
      document.body,
    )}
  </section>
}
