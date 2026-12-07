import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { toast } from '../lib/toast'
import { randomBarcode } from '../lib/labels'
import { renderTag, tagElement, type TagProduct } from '../lib/tag'
import { printTag } from '../lib/labelpos'
import { anyPrinterConnected, connectAndroidBluetoothPrinter, isAndroidBrowser } from '../lib/printer'

import type { BarcodeLogEntry } from '../types'

export default function Barcodes({ original }: { original?: BarcodeLogEntry }) {
  const { t, lang } = useLang()
  const settings = useStore(s => s.settings)
  const log = useStore(s => s.logBarcodes)
  const [name, setName] = useState(original?.name ?? '')
  const [price, setPrice] = useState(original ? String(original.price) : '')
  const [barcode, setBarcode] = useState(original?.barcode ?? '')
  const [warrantyEnd, setWarrantyEnd] = useState(original?.warrantyEnd ?? '')
  const [letterCode, setLetterCode] = useState(original?.letterCode ?? '')
  const labelSettings = { ...settings, ...original?.labelSettings }
  // Old labels stored their warranty text in the template; turn the toggle on
  // when editing any record that already had warranty text or an end date.
  const savedWarranty = tagElement(labelSettings.tagTemplate ?? {}, 'warranty').text.trim()
  const [warrantyPeriod, setWarrantyPeriod] = useState(() => {
    const period = [(original?.warranty ?? '').trim(), savedWarranty].find(t => t && t.toLowerCase() !== 'warranty')
    return period ?? ''
  })
  const [warrantyOn, setWarrantyOn] = useState(() => !!original?.warrantyEnd || !!savedWarranty || !!(original?.warranty ?? '').trim())
  const [label, setLabel] = useState<{ canvas: HTMLCanvasElement; image: string; product: TagProduct } | null>(() => {
    if (!original) return null
    try {
      const canvas = renderTag(original, { ...settings, ...original.labelSettings }, new Date(original.at))
      return { canvas, image: canvas.toDataURL(), product: original }
    } catch { return null }
  })
  const [message, setMessage] = useState('')
  const [printing, setPrinting] = useState(false)
  const ur = lang === 'ur'
  const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2'
  const generate = (event: FormEvent) => {
    event.preventDefault()
    const product = { name: name.trim(), price: Number(price), barcode: barcode.trim() || randomBarcode(), letterCode: letterCode.trim() || undefined, warranty: warrantyOn ? (warrantyPeriod.trim() || 'Warranty') : '', warrantyEnd: warrantyOn && warrantyEnd ? warrantyEnd : undefined }
    if (!product.name) return
    try {
      const template = labelSettings.tagTemplate
      const snapshot = {
        labelSize: settings.labelSize,
        labelShowPrice: labelSettings.labelShowPrice,
        // Toggle on → optional period (or plain "Warranty") + optional end date;
        // toggle off → no text/date.
        tagTemplate: { ...template, warranty: { ...template?.warranty, text: warrantyOn ? (warrantyPeriod.trim() || 'Warranty') : '' } },
      }
      const canvas = renderTag(product, { ...settings, ...snapshot })
      const image = canvas.toDataURL()
      log([{ ...product, qty: 1, unit: 'piece', labelSettings: snapshot }])
      setLabel({ canvas, image, product })
      setBarcode(product.barcode)
      setMessage('')
    } catch (err) { setMessage(String(err)) }
  }
  const print = async () => {
    if (!label || printing) return
    setPrinting(true)
    try {
      if (isAndroidBrowser() && settings.labelOutput !== 'speedx-usb') {
        try {
          await connectAndroidBluetoothPrinter()
          await printTag(label.canvas, 'speedx-ble')
        } catch (err) {
          // BLE connect/print failed — fall back to the system print screen
          console.warn('BLE label print failed, using browser print', err)
          toast(t('printFallback'))
          document.body.classList.add('label-print')
          window.print()
        }
      } else if (settings.labelOutput?.startsWith('speedx-') || (settings.labelOutput !== 'driver' && anyPrinterConnected())) {
        await printTag(label.canvas, settings.labelOutput)
      } else {
        document.body.classList.add('label-print')
        window.print()
      }
    } catch (err) { setMessage(String(err)) }
    finally { document.body.classList.remove('label-print'); setPrinting(false) }
  }
  return <section className="p-4 max-w-xl mx-auto">
    <h1 className="text-xl font-bold mb-4">{t('generateBarcode')}</h1>
    <form onSubmit={generate} onChange={() => {setLabel(null); setMessage('')}} className="card-ios p-4 grid gap-3">
      <label>{t('name')}<input required className={field} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>{t('price')} ({settings.currency})<input required className={field} type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} /></label>
      <label>{t('barcode')}<input className={field} value={barcode} placeholder={ur ? 'خودکار کوڈ کے لیے خالی چھوڑیں' : 'Leave blank to generate a code'} onChange={e => setBarcode(e.target.value)} /></label>
      <label>{ur ? 'بارکوڈ کے نیچے حروف' : 'Letters under barcode'}
        <input className={field} dir="auto" value={letterCode} placeholder="UCFF ( ZHFF )" onChange={e => setLetterCode(e.target.value)} />
      </label>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 font-semibold cursor-pointer">
        <span>{t('warranty')}</span>
        <input
          type="checkbox"
          checked={warrantyOn}
          onChange={e => {
            const on = e.target.checked
            setWarrantyOn(on)
            if (!on) { setWarrantyPeriod(''); setWarrantyEnd('') }
          }}
          className="w-5 h-5 accent-primary"
        />
      </label>
      {warrantyOn && (
        <>
          <label>{ur ? 'وارنٹی کی مدت (اختیاری)' : 'Warranty period (optional)'}
            <input className={field} value={warrantyPeriod} placeholder="2 Months" onChange={e => setWarrantyPeriod(e.target.value)} />
          </label>
          <label>{t('warrantyUntil')} ({t('optional')})
            <input className={field} type="date" value={warrantyEnd} onChange={e => setWarrantyEnd(e.target.value)} />
          </label>
        </>
      )}
      <button className="rounded-xl bg-primary text-white py-3 font-bold">{t('generateBarcode')}</button>
    </form>
    {label && <div className="card-ios p-4 mt-4 grid gap-3">
      <img className="w-full max-w-sm mx-auto" src={label.image} alt={label.product.name} />
      <button className="bg-primary text-white rounded-xl py-3" disabled={printing} onClick={() => void print()}>{t('print')}</button>
    </div>}
    {message && <p role="alert">{message}</p>}
    {label && createPortal(<div id="label-print"><style>{'@media print { @page { size: 50mm 30mm; margin: 0 } }'}</style><img src={label.image} alt="" /></div>, document.body)}
  </section>
}
