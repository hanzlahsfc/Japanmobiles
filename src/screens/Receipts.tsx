import { useMemo, useState, type FormEvent } from 'react'
import { invoiceTotals, lineAmount, useStore } from '../store'
import { useLang } from '../useLang'
import { fmt } from '../lib/bill'
import { customersFromBills, findCustomerInfo } from '../lib/records'
import { contactsSupported, pickContacts } from '../lib/contacts'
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
  const [customerId, setCustomerId] = useState(original?.customerId ?? '')
  const [customerPhone, setCustomerPhone] = useState(original?.customerPhone ?? '')
  const [contactMsg, setContactMsg] = useState('')
  const bills = useStore(s => s.bills)
  const customerList = useMemo(() => customersFromBills(bills), [bills])
  const ensureCustomer = useStore(s => s.ensureCustomer)
  const [method, setMethod] = useState<'cash' | 'qr' | 'credit'>(
    original?.payMethod === 'qr' || original?.payMethod === 'credit' ? original.payMethod : 'cash'
  )
  const [bill, setBill] = useState<Bill | null>(null)
  const ur = lang === 'ur'
  const field = 'block mt-1 w-full border border-border rounded-xl bg-card px-3 py-2'
  const pickContact = async () => {
    setContactMsg('')
    try {
      const picked = await pickContacts()
      const c = picked[0]
      if (!c) { setContactMsg(ur ? 'کوئی رابطہ منتخب نہیں ہوا' : 'No contact selected'); return }
      const name = c.name || c.phone || ''
      const existing = findCustomerInfo(bills, name, c.phone || undefined)
      setCustomer(existing?.name ?? name)
      setCustomerId(existing?.id ?? '')
      setCustomerPhone(existing?.phone ?? c.phone ?? '')
    } catch (err) {
      setContactMsg(err instanceof Error ? err.message : String(err))
    }
  }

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
      <label>{method === 'credit' ? t('customerRequired') : `${t('customer')} (${t('optional')})`}
        <input className={field} list="receipt-customers" value={customer}
          onChange={e => { setCustomer(e.target.value); setCustomerId(''); setCustomerPhone('') }} />
        <datalist id="receipt-customers">
          {customerList.map(c => <option key={c.id} value={c.name} />)}
        </datalist>
      </label>
      {contactsSupported() && (
        <button type="button" onClick={() => void pickContact()} className="rounded-xl border border-border py-2 text-xs font-bold text-primary">
          {ur ? 'فون کے رابطے سے گاہک منتخب کریں' : 'Pick customer from phone contacts'}
        </button>
      )}
      {contactMsg && <p role="alert" className="text-xs text-destructive">{contactMsg}</p>}
      <label>{ur ? 'ادائیگی کا طریقہ' : 'Paid by'}<select className={field} value={method} onChange={e => setMethod(e.target.value as 'cash' | 'qr' | 'credit')}>
        <option value="cash">{t('payCash')}</option><option value="qr">{t('payQr')}</option><option value="credit">{t('payCredit')}</option>
      </select></label>
      <label>{ur ? 'کوریئر' : 'Courier'}<input className={field} value={courier} onChange={e => setCourier(e.target.value)} /></label>
      <label>{ur ? 'ریمارکس' : 'Remarks'}<input className={field} value={remarks} onChange={e => setRemarks(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label>{ur ? 'وصول شدہ' : 'Received'}<input type="number" min="0" step="0.01" className={field} placeholder={String(totals.total)} value={received} onChange={e => setReceived(e.target.value)} /></label>
        <label>{ur ? 'پچھلا بقایا' : 'Previous balance'}<input type="number" step="0.01" className={field} placeholder="0" value={previous} onChange={e => setPrevious(e.target.value)} /></label>
      </div>
      <button disabled={!!name || !!price || Number(received) < 0} className="bg-primary text-white py-3 rounded-xl font-bold disabled:opacity-40" onClick={() => {
        if (!lines.length) return
        // credit sales need a ledger customer — refuse to save without one
        if (method === 'credit' && !customer.trim()) {
          setContactMsg(t('creditNeedsCustomer'))
          return
        }
        setContactMsg('')
        // reuse picked id or create/match one
        let customerRef: { id: string; phone?: string } | undefined = customerId ? { id: customerId, phone: customerPhone || undefined } : undefined
        if (method === 'credit' && customer.trim()) {
          const c = customerRef ? { id: customerRef.id, phone: customerRef.phone } : ensureCustomer(customer, customerPhone || undefined)
          customerRef = { id: c.id, phone: c.phone }
        }
        const details = { courier, remarks, preparedBy: userName, received: received === '' ? (method === 'credit' ? 0 : totals.total) : Number(received), previousBalance: Number(previous) }
        setBill(save(method, original?.discountType ?? 'none', original?.discountValue ?? 0, customer, details, original ? copy : undefined, customerRef, { postLedger: !original }))
        setCopy([]); setCustomer(''); setCustomerId(''); setCustomerPhone(''); setCourier(''); setRemarks(''); setReceived(''); setPrevious('')
      }}>{t('createReceipt')}</button>
    </div>}
    <ReceiptModal bill={bill} settings={settings} onClose={() => { setBill(null); onDone?.() }} closeLabel={t('dismiss')} />
  </section>
}
