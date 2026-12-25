import { useState, type FormEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { toast } from '../lib/toast'
import { randomBarcode } from '../lib/labels'
import { renderTag, tagPreset, tagPresetId, TAG_PRESETS } from '../lib/tag'
import { printTags } from '../lib/labelpos'
import { anyPrinterConnected, connectBluetoothPrinter, isAndroidBrowser, isIOS } from '../lib/printer'
import { btSupported } from '../lib/blepos'
import type { BarcodeLogEntry } from '../types'

type LabelJob = { canvas: HTMLCanvasElement; image: string; name: string }
type LabelSettings = NonNullable<BarcodeLogEntry['labelSettings']>
type LabelState = { canvas: HTMLCanvasElement; image: string; product: { name: string; price: number; barcode: string; letterCode?: string; warranty?: string; extraLines?: string[] }; labelSettings?: LabelSettings }

/**
 * Print-copies field. Tapping it selects the current value so a new number
 * replaces it, and the field can be cleared while typing instead of snapping
 * back to 1. Accepts multi-digit counts (up to 999).
 */
export function CopiesInput({
  value,
  onChange,
  label,
  className,
}: {
  value: number
  onChange: (copies: number) => void
  label?: string
  className: string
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
      onClick={(e) => e.currentTarget.select()}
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

export default function BarcodeEditor({ original }: { original?: BarcodeLogEntry }) {
  const { t, lang } = useLang()
  const settings = useStore((s) => s.settings)
  const products = useStore((s) => s.products)
  const addProduct = useStore((s) => s.addProduct)
  const updateProduct = useStore((s) => s.updateProduct)
  const log = useStore((s) => s.logBarcodes)
  const [templateId, setTemplateId] = useState(() => tagPresetId(original?.labelSettings?.tagTemplate ?? settings.tagTemplate))
  const template = tagPreset(templateId)
  const templateLayout = template.layout === 'list' ? 'list' : 'barcode'
  const [name, setName] = useState(original?.name ?? '')
  const [price, setPrice] = useState(original && original.price > 0 ? String(original.price) : '')
  const [barcode, setBarcode] = useState(original?.barcode ?? '')
  const initialWarranty = (original?.warranty ?? '').trim()
  const [warrantyOn, setWarrantyOn] = useState(() =>
    !!initialWarranty ||
    !!(original?.labelSettings?.tagTemplate?.warranty?.text ?? '').trim() ||
    !!(template.warranty?.text ?? '').trim(),
  )
  const [customWarranty, setCustomWarranty] = useState(() =>
    /^warranty:?$/i.test(initialWarranty) ? '' : initialWarranty,
  )
  const [extraLinesText, setExtraLinesText] = useState(() => (original?.extraLines ?? []).join('\n'))
  const [labelCopies, setLabelCopies] = useState(1)
  const [printImages, setPrintImages] = useState<string[]>([])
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
  const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2'

  const warrantyValue = warrantyOn ? (customWarranty.trim() || 'Warranty') : ''

  const buildSnapshot = (): LabelSettings => ({
    labelSize: settings.labelSize,
    labelShowPrice: settings.labelShowPrice,
    tagTemplate: {
      ...template,
      layout: templateLayout === 'list' ? 'list' : 'barcode',
      warranty: { ...(template.warranty ?? {}), text: warrantyValue },
    },
  })

  const formProduct = (fallbackBarcode?: string) => {
    const code = barcode.trim() || fallbackBarcode || randomBarcode()
    return {
      name: name.trim(),
      price: Math.max(0, Number(price) || 0),
      barcode: code,
      letterCode: original?.letterCode,
      warranty: warrantyValue,
      extraLines: extraLinesText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 5),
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
    } catch (err) { setMessage(String(err)) }
    finally { document.body.classList.remove('label-print'); setPrinting(false); setPrintImages([]) }
  }

  const print = () => {
    if (!label || printing) return
    const copies = Math.max(1, Math.floor(labelCopies) || 1)
    void printJobs(Array.from({ length: copies }, () => ({ canvas: label.canvas, image: label.image, name: label.product.name })))
  }

  const save = () => {
    const product = formProduct()
    if (!product.name) {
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
    const existing = products.find((p) => !!p.barcode && p.barcode === product.barcode.trim())
    const payload = {
      name: product.name,
      price: product.price,
      barcode: product.barcode.trim(),
      unit: existing?.unit ?? ('piece' as const),
      letterCode: product.letterCode,
      warranty: product.warranty,
      labelSettings: snapshot,
      extraLines: product.extraLines,
    }
    if (existing) updateProduct(existing.id, payload)
    else addProduct(payload)
    if (nextLabel) setLabel(nextLabel)
    setBarcode(product.barcode)
    setMessage(ur ? 'بارکوڈ ہسٹری میں محفوظ ہو گیا' : 'Saved to barcode history')
  }

  return <section className="p-4 max-w-xl mx-auto">
    <h1 className="text-xl font-bold mb-4">{t('generateBarcode')}</h1>
    {(label || printImages.length > 0) && <div className="card-ios p-4 mb-4 grid gap-3">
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
    <form onSubmit={generate} onChange={() => setMessage('')} className="card-ios p-4 grid gap-3">
      <label>{ur ? 'لیبل ٹیمپلیٹ' : 'Label template'}
        <select
          className={field}
          value={templateId}
          onChange={(e) => {
            const nextId = e.target.value
            setTemplateId(nextId)
            setWarrantyOn(!!(tagPreset(nextId).warranty?.text ?? '').trim())
            setMessage('')
          }}
        >
          {TAG_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>{ur ? p.labelUr : p.label}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 font-semibold cursor-pointer">
        <span>{t('warranty')}</span>
        <input
          type="checkbox"
          checked={warrantyOn}
          onChange={(e) => setWarrantyOn(e.target.checked)}
          className="w-5 h-5 accent-primary"
        />
      </label>
      {warrantyOn && (
        <label>{ur ? 'وارنٹی متن / مدت' : 'Warranty text'}
          <input
            className={field}
            dir="auto"
            value={customWarranty}
            placeholder={ur ? 'مثلاً 6 ماہ وارنٹی:' : 'e.g. 6 Months Warranty:'}
            onChange={(e) => setCustomWarranty(e.target.value)}
          />
          <span className="mt-1 block text-[11px] text-muted-foreground">
            {ur ? 'خالی چھوڑیں تو لیبل پر Warranty: لکھا آئے گا اور لائن ہاتھ سے بھری جا سکے گی۔' : 'Leave blank to print "Warranty:" with a write-in line.'}
          </span>
        </label>
      )}
      <label>{t('name')}<input required className={field} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>{ur ? 'بارکوڈ / کوڈ' : 'Barcode / code'}
        <input
          className={field}
          value={barcode}
          onChange={(e) => setBarcode(e.target.value)}
          placeholder={ur ? 'خالی چھوڑیں تو خود بن جائے گا' : 'Leave blank to auto-generate'}
        />
        <span className="mt-1 block text-[11px] text-muted-foreground">
          {ur ? 'یہی کوڈ بارکوڈ میں اور اس کے نیچے لکھا جائے گا۔' : 'This code is encoded in the barcode and printed under it.'}
        </span>
      </label>
      <label>{t('price')} ({settings.currency})<input required className={field} type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
      {templateLayout === 'list' && (
        <label>{ur ? 'اضافی لائنیں (ہر لائن الگ)' : 'Item / price lines (one per line)'}
          <textarea
            className={field}
            rows={4}
            dir="auto"
            value={extraLinesText}
            placeholder={'Other Series Rs = 1200\nUFF (NFF)\n17/18 Series Rs = 1300'}
            onChange={(e) => setExtraLinesText(e.target.value)}
          />
        </label>
      )}
      <button className="rounded-xl bg-primary text-white py-3 font-bold">{t('generateBarcode')}</button>
    </form>
    {message && <p role="alert" className="mt-3 text-xs text-muted-foreground">{message}</p>}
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
