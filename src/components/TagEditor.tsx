import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { renderTag, tagDefaults, type TagKey } from '../lib/tag'

const sample = { name: '40watt 3 Pin Original NFC', price: 8000, barcode: 'UCFF', id: '' }
const labels = {
  en: { title: 'Shop heading', subtitle: 'Shop subtitle', product: 'Product and price', bars: 'Barcode', caption: 'Text under barcode', warranty: 'Warranty', date: 'Date' },
  ur: { title: 'دکان کا عنوان', subtitle: 'ذیلی عنوان', product: 'پروڈکٹ اور قیمت', bars: 'بارکوڈ', caption: 'بارکوڈ کے نیچے متن', warranty: 'وارنٹی', date: 'تاریخ' },
}
export default function TagEditor() {
  const { lang } = useLang()
  const settings = useStore(s => s.settings)
  const products = useStore(s => s.products)
  const update = useStore(s => s.updateSettings)
  const [key, setKey] = useState<TagKey>('title')
  const [id, setId] = useState('')
  const product = products.find(p => p.id === id) ?? sample
  const template = settings.tagTemplate ?? {}
  const el = { ...tagDefaults[key], ...template[key] }
  const edit = (patch: Partial<typeof el>) => update({ tagTemplate: { ...template, [key]: { ...el, ...patch } } })
  const preview = useMemo(() => {
    try { return { url: renderTag(product, settings).toDataURL() } }
    catch (error) { return { error: String(error) } }
  }, [settings, product])
  const tr = (en: string, ur: string) => lang === 'ur' ? ur : en
  const input = 'block w-full mt-1 rounded-lg border border-border bg-card px-2 py-2'
  return <div className="mt-4 grid gap-3 text-sm">
    <label>{tr('Preview product', 'پیش منظر کی پروڈکٹ')}
      <select className={input} value={id} onChange={e => setId(e.target.value)}>
        <option value="">{tr('Example product', 'مثالی پروڈکٹ')}</option>
        {products.filter(p => p.barcode).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
    {preview.url ? <img src={preview.url} alt={tr('Label preview', 'لیبل کا پیش منظر')} className="w-full max-w-sm mx-auto border border-border rounded" /> : <p role="alert">{preview.error}</p>}
    <label>{tr('Edit label element', 'لیبل کا حصہ منتخب کریں')}
      <select className={input} value={key} onChange={e => setKey(e.target.value as TagKey)}>
        {(Object.keys(tagDefaults) as TagKey[]).map(k => <option key={k} value={k}>{labels[lang][k]}</option>)}
      </select>
    </label>
    {key === 'bars' ? <p>{tr('Edit the encoded value in Products → Edit → Barcode.', 'اصل بارکوڈ تبدیل کرنے کے لیے پروڈکٹس میں ترمیم کریں۔')}</p> :
      <label>{labels[lang][key]}<input className={input} value={el.text} onChange={e => edit({ text: e.target.value })} />
        <small>{tr('Available fields', 'دستیاب فیلڈز')} <bdi>{'{name} {price} {barcode} {date}'}</bdi></small>
      </label>}
    {key === 'bars' && <label>{tr('Barcode width %', 'بارکوڈ کی چوڑائی ٪')}
      <input className="block w-full" type="range" min={20} max={100} value={template.barcodeWidth ?? 100} onChange={e => update({ tagTemplate: { ...template, barcodeWidth: Number(e.target.value) } })} />
    </label>}
    {key === 'product' && <label>{tr('Price prefix', 'قیمت کا سابقہ')}<input className={input} value={template.pricePrefix ?? 'Rs= '} onChange={e => update({ tagTemplate: { ...template, pricePrefix: e.target.value } })} /></label>}
    {key === 'date' && <label><input type="checkbox" checked={template.underline ?? true} onChange={e => update({ tagTemplate: { ...template, underline: e.target.checked } })} /> {tr('Underline date', 'تاریخ کے نیچے لکیر')}</label>}
    <div className="grid grid-cols-3 gap-2">
      {(['x', 'y', 'size'] as const).map(k => <label key={k}>{k === 'x' ? tr('Across %','افقی ٪') : k === 'y' ? tr('Down %','عمودی ٪') : tr('Size','سائز')}
        <input className="block w-full" type="range" min={k === 'size' ? 6 : 2} max={k === 'size' ? 60 : 98} value={el[k]} onChange={e => edit({ [k]: Number(e.target.value) })} />
        <output>{el[k]}</output>
      </label>)}
    </div>
  </div>
}
