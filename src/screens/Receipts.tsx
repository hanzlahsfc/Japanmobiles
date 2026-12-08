import { useMemo, useState, type FormEvent } from 'react'
import { invoiceTotals, lineAmount, useStore } from '../store'
import { useLang } from '../useLang'
import { fmt, formatBillDate } from '../lib/bill'
import { customersFromBills, findCustomerInfo, isSaleBill } from '../lib/records'
import { contactsSupported, pickContacts } from '../lib/contacts'
import ReceiptModal from '../components/ReceiptModal'
import type { Bill, CartLine } from '../types'

// Per-line discount (Rs) is optional on older carts/invoices — treat it as 0.
const lineDiscount = (l: CartLine) => Math.max(0, (l as CartLine & { discount?: number }).discount ?? 0)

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
  const setDiscountOnLine = useStore(s => (s as unknown as { setLineDiscount?: (key: string, discount: number) => void }).setLineDiscount)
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
  const billSeq = useStore(s => s.billSeq)
  const customerList = useMemo(() => customersFromBills(bills), [bills])
  const ensureCustomer = useStore(s => s.ensureCustomer)
  const [method, setMethod] = useState<'cash' | 'qr' | 'credit'>(
    original?.payMethod === 'qr' || original?.payMethod === 'credit' ? original.payMethod : 'cash'
  )
  const [bill, setBill] = useState<Bill | null>(null)
  const [billNo, setBillNo] = useState(() => String(billSeq))
  const [query, setQuery] = useState('')
  const [viewBill, setViewBill] = useState<Bill | null>(null)
  const q = query.trim().toLowerCase()
  const saleBills = useMemo(() => bills.filter(isSaleBill), [bills])
  const matches = useMemo(() => {
    if (!q) return []
    return saleBills.filter(b => {
      const haystack = [
        b.customer ?? '',
        b.customerPhone ?? '',
        b.items[0]?.customerPhone ?? '',
        String(b.no),
        ...b.items.map(item => item.name),
      ].join('\n').toLowerCase()
      return haystack.includes(q)
    })
  }, [saleBills, q])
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
  const updateLineDiscount = (line: CartLine, value: number) => {
    const discount = Number.isFinite(value) ? Math.max(0, Math.round(value * 100) / 100) : 0
    if (original) {
      setCopy(list => list.map(item => item.key === line.key ? ({ ...item, discount } as CartLine) : item))
      return
    }
    // Mirror setQty: prefer the dedicated store setter when the store provides one.
    if (setDiscountOnLine) {
      setDiscountOnLine(line.key, discount)
      return
    }
    useStore.setState(s => ({
      cart: s.cart.map(item => item.key === line.key ? ({ ...item, discount } as CartLine) : item),
    }))
  }
  return <section className="p-4 max-w-xl mx-auto">
    <h1 className="text-xl font-bold mb-4">{t('createReceipt')}</h1>
    <div className="relative mb-4">
      <input
        type="search"
        className="block w-full border border-border rounded-xl bg-card px-3 py-2 pr-10"
        placeholder={ur ? 'تلاش' : 'Search'}
        aria-label={ur ? 'تلاش' : 'Search'}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      {query && (
        <button
          type="button"
          onClick={() => setQuery('')}
          aria-label={ur ? 'تلاش صاف کریں' : 'Clear search'}
          className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full text-lg leading-none text-muted-foreground hover:bg-muted"
        >×</button>
      )}
    </div>
    {q && <div className="mb-4">
      {matches.length === 0
        ? <p className="text-center text-muted-foreground text-sm py-6">{ur ? 'کوئی نتیجہ نہیں' : 'No results'}</p>
        : <ul className="space-y-2">
          {matches.map(b => <li key={b.id} className="card-ios p-3">
            <button type="button" onClick={() => setViewBill(b)} className="w-full text-start cursor-pointer">
              <div className="flex justify-between items-center">
                <span className="font-bold text-sm">{t('billNo')} {b.no}</span>
                <span className="font-extrabold text-primary">{fmt(b.total, settings.currency)}</span>
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {[formatBillDate(b.date), b.customer].filter(Boolean).join(' · ')}
              </div>
            </button>
          </li>)}
        </ul>}
    </div>}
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
      {lines.map(l => {
        const disc = lineDiscount(l)
        return <div className="flex items-center gap-3 border-b border-border py-2" key={l.key}>
          <span className="flex-1">{l.name}</span>
          <input type="number" min="0.01" step="any" className="w-16 rounded border border-border p-1" aria-label={t('qty') + ' · ' + l.name} value={l.qty}
            onChange={e => {
              const quantity = e.target.valueAsNumber
              if (!Number.isFinite(quantity) || quantity <= 0) return
              if (original) setCopy(list => list.map(item => item.key === l.key ? { ...item, qty: quantity } : item))
              else setQtyOnLine(l.key, quantity)
            }} />
          <label className="flex items-center gap-1 text-xs text-muted-foreground">
            {ur ? 'رعایت' : 'Dis.'}
            <input type="number" min="0" step="0.01" className="w-16 rounded border border-border p-1 text-foreground" aria-label={(ur ? 'رعایت' : 'Dis.') + ' · ' + l.name} value={disc}
              onChange={e => updateLineDiscount(l, e.target.valueAsNumber)} />
          </label>
          <span>{fmt(lineAmount(l), settings.currency)}</span>
          <button aria-label={t('delete') + ' ' + l.name} onClick={() => original ? setCopy(list => list.filter(item => item.key !== l.key)) : remove(l.key)}>×</button>
        </div>
      })}
      <strong>{t('total')} · {fmt(totals.total, settings.currency)}</strong>
      <label>{ur ? 'انوائس نمبر' : 'Invoice number'}
        <input className={field} type="number" min="1" step="1" inputMode="numeric" value={billNo}
          onChange={e => setBillNo(e.target.value)} />
      </label>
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
        const chosenNo = Number(billNo)
        if (!Number.isInteger(chosenNo) || chosenNo < 1) {
          setContactMsg(ur ? 'انوائس نمبر ایک مثبت عدد ہونا چاہیے' : 'Invoice number must be a positive whole number')
          return
        }
        // Duplicate invoice numbers are allowed, but only after an explicit confirmation.
        if (saleBills.some(b => b.no === chosenNo)) {
          const warning = ur
            ? `بل نمبر ${chosenNo} پہلے سے موجود ہے۔ کیا آپ اسی نمبر سے دوسرا بل بنانا چاہتے ہیں؟`
            : `Invoice number ${chosenNo} already exists. Create another bill with the same number?`
          if (!confirm(warning)) return
        }
        setContactMsg('')
        // reuse picked id or create/match one
        let customerRef: { id: string; phone?: string } | undefined = customerId ? { id: customerId, phone: customerPhone || undefined } : undefined
        if (method === 'credit' && customer.trim()) {
          const c = customerRef ? { id: customerRef.id, phone: customerRef.phone } : ensureCustomer(customer, customerPhone || undefined)
          customerRef = { id: c.id, phone: c.phone }
        }
        const details = { courier, remarks, preparedBy: userName, received: received === '' ? (method === 'credit' ? 0 : totals.total) : Number(received), previousBalance: Number(previous) }
        setBill(save(method, original?.discountType ?? 'none', original?.discountValue ?? 0, customer, details, original ? copy : undefined, customerRef, { postLedger: !original, billNo: chosenNo }))
        // Continue from the store's updated next auto number (highest used + 1).
        setBillNo(String(useStore.getState().billSeq))
        setCopy([]); setCustomer(''); setCustomerId(''); setCustomerPhone(''); setCourier(''); setRemarks(''); setReceived(''); setPrevious('')
      }}>{t('createReceipt')}</button>
    </div>}
    <ReceiptModal bill={bill} settings={settings} onClose={() => { setBill(null); onDone?.() }} closeLabel={t('dismiss')} />
    <ReceiptModal bill={viewBill} settings={settings} onClose={() => setViewBill(null)} closeLabel={t('dismiss')} />
  </section>
}
