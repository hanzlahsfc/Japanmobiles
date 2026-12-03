import { useState, type FormEvent } from 'react'
import { invoiceTotals, lineAmount, useStore } from '../store'
import { useLang } from '../useLang'
import { fmt } from '../lib/bill'
import ReceiptModal from '../components/ReceiptModal'
import type { Bill, CartLine } from '../types'

export default function Receipts({ original, onDone }: { original?: Bill; onDone?: () => void }) {
  const { t, lang } = useLang()
  const settings = useStore(s => s.settings)
  const cart = useStore(s => s.cart)
  const [copy, setCopy] = useState<CartLine[]>(() => original?.items.map((item, i) => ({ ...item, key: String(i) })) ?? [])
  const lines = original ? copy : cart
  const totals = invoiceTotals(lines, original?.discountType ?? 'none', original?.discountValue ?? 0)
  const userName = useStore(s => s.users.find(u => u.id === s.sessionUserId)?.name)
  const [code, setCode] = useState('')
  const [courier, setCourier] = useState(original?.invoice?.courier ?? '')
  const [remarks, setRemarks] = useState(original?.invoice?.remarks ?? '')
  const [received, setReceived] = useState('')
  const [previous, setPrevious] = useState('')
  const add = useStore(s => s.addCustomToCart)
  const setQtyOnLine = useStore(s => s.setQty)
  const remove = useStore(s => s.removeLine)
  const save = useStore(s => s.checkout)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('1')
  const [customer, setCustomer] = useState(original?.customer ?? '')
  const [method, setMethod] = useState<'cash' | 'qr'>(original?.payMethod === 'qr' ? 'qr' : 'cash')
  const [bill, setBill] = useState<Bill | null>(null)
  const ur = lang === 'ur'
  const field = 'block mt-1 w-full border border-border rounded-xl bg-card px-3 py-2'
  const addLine = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    if (original) setCopy(list => [...list, { key: crypto.randomUUID(), name: name.trim(), unit: 'piece', price: Number(price), qty: Number(qty), code: code.trim() }])
    else add(name, 'piece', Number(price), Number(qty), code.trim())
    setCode('')
    setName(''); setPrice(''); setQty('1')
  }
  return <section className="p-4 max-w-xl mx-auto">
    <h1 className="text-xl font-bold mb-4">{t('createReceipt')}</h1>
    <form onSubmit={addLine} className="card-ios p-4 grid gap-3">
      <label>{ur ? 'آئٹم کوڈ' : 'Item code'}<input className={field} value={code} onChange={e => setCode(e.target.value)} /></label>
      <label>{t('name')}<input className={field} value={name} onChange={e => setName(e.target.value)} required /></label>
      <div className="grid grid-cols-2 gap-3">
        <label>{t('price')} ({settings.currency})<input className={field} type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} required /></label>
        <label>{t('qty')}<input className={field} type="number" min="1" step="1" value={qty} onChange={e => setQty(e.target.value)} required /></label>
      </div>
      <button className="rounded-xl bg-muted py-2 font-bold text-primary">{t('addItem')}</button>
    </form>
    {lines.length > 0 && <div className="mt-4 card-ios p-4 grid gap-3">
      {lines.map(l => <div className="flex items-center gap-3 border-b border-border py-2" key={l.key}>
        <span className="flex-1">{l.name}</span>
        <input type="number" min="0.01" step="any" className="w-16 rounded border border-border p-1" aria-label={t('qty') + ' · ' + l.name} value={l.qty}
          onChange={e => {
            const quantity = e.target.valueAsNumber
            if (!Number.isFinite(quantity) || quantity <= 0) return
            if (original) setCopy(list => list.map(item => item.key === l.key ? { ...item, qty: quantity } : item))
            else setQtyOnLine(l.key, quantity)
          }} /><span>{fmt(lineAmount(l), settings.currency)}</span>
        <button aria-label={t('delete') + ' ' + l.name} onClick={() => original ? setCopy(list => list.filter(item => item.key !== l.key)) : remove(l.key)}>×</button>
      </div>)}
      <strong>{t('total')} · {fmt(totals.total, settings.currency)}</strong>
      <label>{t('customer')} ({t('optional')})<input className={field} value={customer} onChange={e => setCustomer(e.target.value)} /></label>
      <label>{ur ? 'ادائیگی کا طریقہ' : 'Paid by'}<select className={field} value={method} onChange={e => setMethod(e.target.value as 'cash' | 'qr')}>
        <option value="cash">{t('payCash')}</option><option value="qr">{t('payQr')}</option>
      </select></label>
      <label>{ur ? 'کوریئر' : 'Courier'}<input className={field} value={courier} onChange={e => setCourier(e.target.value)} /></label>
      <label>{ur ? 'ریمارکس' : 'Remarks'}<input className={field} value={remarks} onChange={e => setRemarks(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label>{ur ? 'وصول شدہ' : 'Received'}<input type="number" min="0" step="0.01" className={field} placeholder={String(totals.total)} value={received} onChange={e => setReceived(e.target.value)} /></label>
        <label>{ur ? 'پچھلا بقایا' : 'Previous balance'}<input type="number" step="0.01" className={field} placeholder="0" value={previous} onChange={e => setPrevious(e.target.value)} /></label>
      </div>
      <button disabled={!!name || !!price || Number(received) < 0} className="bg-primary text-white py-3 rounded-xl font-bold disabled:opacity-40" onClick={() => {
        const details = { courier, remarks, preparedBy: userName, received: received === '' ? totals.total : Number(received), previousBalance: Number(previous) }
        if (!lines.length) return
        setBill(save(method, original?.discountType ?? 'none', original?.discountValue ?? 0, customer, details, original ? copy : undefined))
        setCopy([]); setCustomer(''); setCourier(''); setRemarks(''); setReceived(''); setPrevious('')
      }}>{t('createReceipt')}</button>
    </div>}
    <ReceiptModal bill={bill} settings={settings} onClose={() => { setBill(null); onDone?.() }} closeLabel={t('dismiss')} />
  </section>
}
