import { useState, type FormEvent } from 'react'
import { lineAmount, useStore } from '../store'
import { useLang } from '../useLang'
import { fmt } from '../lib/bill'
import ReceiptModal from '../components/ReceiptModal'
import type { Bill } from '../types'

export default function Receipts() {
  const { t, lang } = useLang()
  const settings = useStore(s => s.settings)
  const lines = useStore(s => s.cart)
  const add = useStore(s => s.addCustomToCart)
  const remove = useStore(s => s.removeLine)
  const save = useStore(s => s.checkout)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('1')
  const [customer, setCustomer] = useState('')
  const [method, setMethod] = useState<'cash' | 'qr'>('cash')
  const [bill, setBill] = useState<Bill | null>(null)
  const ur = lang === 'ur'
  const field = 'block mt-1 w-full border border-border rounded-xl bg-card px-3 py-2'
  const addLine = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    add(name, 'piece', Number(price), Number(qty))
    setName(''); setPrice(''); setQty('1')
  }
  return <section className="p-4 max-w-xl mx-auto">
    <h1 className="text-xl font-bold mb-4">{t('createReceipt')}</h1>
    <form onSubmit={addLine} className="card-ios p-4 grid gap-3">
      <label>{t('name')}<input className={field} value={name} onChange={e => setName(e.target.value)} required /></label>
      <div className="grid grid-cols-2 gap-3">
        <label>{t('price')} ({settings.currency})<input className={field} type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} required /></label>
        <label>{t('qty')}<input className={field} type="number" min="1" step="1" value={qty} onChange={e => setQty(e.target.value)} required /></label>
      </div>
      <button className="rounded-xl bg-muted py-2 font-bold text-primary">{t('addItem')}</button>
    </form>
    {lines.length > 0 && <div className="mt-4 card-ios p-4 grid gap-3">
      {lines.map(l => <div className="flex items-center gap-3 border-b border-border py-2" key={l.key}>
        <span className="flex-1">{l.name} × {l.qty}</span><span>{fmt(lineAmount(l), settings.currency)}</span>
        <button aria-label={t('delete') + ' ' + l.name} onClick={() => remove(l.key)}>×</button>
      </div>)}
      <strong>{t('total')} · {fmt(lines.reduce((sum,l) => sum + lineAmount(l), 0), settings.currency)}</strong>
      <label>{t('customer')} ({t('optional')})<input className={field} value={customer} onChange={e => setCustomer(e.target.value)} /></label>
      <label>{ur ? 'ادائیگی کا طریقہ' : 'Paid by'}<select className={field} value={method} onChange={e => setMethod(e.target.value as 'cash' | 'qr')}>
        <option value="cash">{t('payCash')}</option><option value="qr">{t('payQr')}</option>
      </select></label>
      <button disabled={!!name || !!price} className="bg-primary text-white py-3 rounded-xl font-bold disabled:opacity-40" onClick={() => { setBill(save(method, 'none', 0, customer)); setCustomer('') }}>{t('createReceipt')}</button>
    </div>}
    <ReceiptModal bill={bill} settings={settings} onClose={() => setBill(null)} closeLabel={t('dismiss')} />
  </section>
}
