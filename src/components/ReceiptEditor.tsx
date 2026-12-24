import { useMemo, useState, type FormEvent } from 'react'
import { invoiceTotals, lineAmount, useStore } from '../store'
import { useLang } from '../useLang'
import { fmt, formatBillDate } from '../lib/bill'
import { customersFromBills, findCustomerInfo, isSaleBill, purchaseRecords } from '../lib/records'
import { contactErrorMessage, contactPickerNote, contactsSupported, pickContacts } from '../lib/contacts'
import ReceiptModal from './ReceiptModal'
import type { Bill, CartLine } from '../types'

// Per-line discount (Rs) is optional on older carts/invoices — treat it as 0.
const lineDiscount = (l: CartLine) => Math.max(0, (l as CartLine & { discount?: number }).discount ?? 0)

export default function ReceiptEditor({ original, editingBill, onDone }: { original?: Bill; editingBill?: Bill; onDone?: () => void }) {
  const { t, lang } = useLang()
  const settings = useStore(s => s.settings)
  const cart = useStore(s => s.cart)
  const seed = editingBill ?? original
  const [copy, setCopy] = useState<CartLine[]>(() => seed?.items.map((item, i) => ({ ...item, key: String(i) })) ?? [])
  const [editing, setEditing] = useState<Bill | null>(editingBill ?? null)
  const userName = useStore(s => s.users.find(u => u.id === s.sessionUserId)?.name)
  const [remarks, setRemarks] = useState(seed?.invoice?.remarks ?? '')
  const add = useStore(s => s.addCustomToCart)
  const updateCartLine = useStore(s => s.updateCartLine)
  const remove = useStore(s => s.removeLine)
  const save = useStore(s => s.checkout)
  const updateSaleBill = useStore(s => s.updateSaleBill)
  const lines = original || editing ? copy : cart
  const totals = invoiceTotals(lines, 'none', 0)
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('1')
  const [discount, setDiscount] = useState('')
  const [totalOverride, setTotalOverride] = useState('')
  const overrideValue = totalOverride.trim() !== '' && Number.isFinite(Number(totalOverride))
    ? Math.max(0, Number(totalOverride))
    : undefined
  const effectiveTotal = overrideValue ?? totals.total
  const [customer, setCustomer] = useState(seed?.customer ?? '')
  const [customerId, setCustomerId] = useState(seed?.customerId ?? '')
  const [customerPhone, setCustomerPhone] = useState(seed?.customerPhone ?? '')
  const [contactMsg, setContactMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const bills = useStore(s => s.bills)
  const products = useStore(s => s.products)
  const billSeq = useStore(s => s.billSeq)
  const customerList = useMemo(() => customersFromBills(bills), [bills])
  const itemSuggestions = useMemo(() => {
    const map = new Map<string, { name: string; price: number; barcode: string }>()
    const lastSalePrice = new Map<string, number>()
    for (const b of bills) {
      if (!isSaleBill(b)) continue
      for (const item of b.items) {
        const k = item.name.trim().toLowerCase()
        if (k && !lastSalePrice.has(k)) lastSalePrice.set(k, item.price)
      }
    }
    for (const { purchase } of purchaseRecords(bills)) {
      const key = purchase.name.trim().toLowerCase()
      if (!key) continue
      const prev = map.get(key)
      const price = purchase.price > 0 ? purchase.price : (lastSalePrice.get(key) ?? purchase.purchasePrice ?? prev?.price ?? 0)
      if (!prev || price > 0) map.set(key, { name: purchase.name.trim(), price, barcode: purchase.barcode })
    }
    for (const p of products) {
      const key = p.name.trim().toLowerCase()
      if (!key) continue
      const prev = map.get(key)
      if (!prev) map.set(key, { name: p.name, price: p.price, barcode: p.barcode })
      else if (prev.price <= 0 && p.price > 0) map.set(key, { name: p.name, price: p.price, barcode: p.barcode })
    }
    return [...map.values()]
  }, [bills, products])
  const ensureCustomer = useStore(s => s.ensureCustomer)
  const [method, setMethod] = useState<'cash' | 'qr' | 'credit'>(
    seed?.payMethod === 'qr' || seed?.payMethod === 'credit' ? seed.payMethod : 'cash'
  )
  const [bill, setBill] = useState<Bill | null>(null)
  const [billNo, setBillNo] = useState(() => String(editingBill?.no ?? billSeq))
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
    setContactMsg(null)
    if (!contactsSupported()) {
      setContactMsg({ kind: 'err', text: contactPickerNote(ur) })
      return
    }
    try {
      const picked = await pickContacts()
      const c = picked[0]
      if (!c) {
        setContactMsg({ kind: 'err', text: ur ? 'کوئی رابطہ منتخب نہیں ہوا' : 'No contact selected' })
        return
      }
      const name = c.name || c.phone || ''
      const existing = findCustomerInfo(bills, name, c.phone || undefined)
      setCustomer(existing?.name ?? name)
      setCustomerId(existing?.id ?? '')
      setCustomerPhone(existing?.phone ?? c.phone ?? '')
      setContactMsg({
        kind: 'ok',
        text: ur ? `${name} رابطوں سے منتخب ہو گیا۔` : `${name} selected from contacts.`,
      })
    } catch (err) {
      setContactMsg({ kind: 'err', text: contactErrorMessage(err, ur) })
    }
  }

  const onItemNameChange = (value: string) => {
    setName(value)
    const needle = value.trim().toLowerCase()
    if (!needle) return
    const match = itemSuggestions.find(i => i.name.toLowerCase() === needle || (i.barcode && i.barcode.toLowerCase() === needle))
    if (match) {
      if (match.name.toLowerCase() !== needle) setName(match.name)
      setPrice(String(match.price))
    }
  }

  const addLine = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const disc = Math.max(0, Math.round((Number(discount) || 0) * 100) / 100)
    if (original || editing) {
      setCopy(list => [...list, {
        key: crypto.randomUUID(),
        name: name.trim(),
        unit: 'piece',
        price: Number(price),
        qty: Number(qty),
        ...(disc > 0 ? { discount: disc } : {}),
      }])
    } else {
      add(name, 'piece', Number(price), Number(qty), undefined, disc)
    }
    setName(''); setPrice(''); setQty('1'); setDiscount('')
  }

  const startEdit = (bill: Bill) => {
    setEditing(bill)
    setCopy(bill.items.map((item, i) => ({ ...item, key: String(i) })))
    setCustomer(bill.customer ?? '')
    setCustomerId(bill.customerId ?? '')
    setCustomerPhone(bill.customerPhone ?? '')
    setMethod(bill.payMethod === 'qr' || bill.payMethod === 'credit' ? bill.payMethod : 'cash')
    setBillNo(String(bill.no))
    setRemarks(bill.invoice?.remarks ?? '')
    setDiscount('')
    setTotalOverride('')
    setBill(null)
    setViewBill(null)
    setContactMsg(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEdit = () => {
    if (editingBill) {
      setEditing(null)
      onDone?.()
      return
    }
    setEditing(null)
    setCopy([])
    setCustomer(''); setCustomerId(''); setCustomerPhone('')
    setMethod('cash')
    setBillNo(String(useStore.getState().billSeq))
    setRemarks('')
    setDiscount(''); setTotalOverride('')
    setContactMsg(null)
  }
  const updateLine = (line: CartLine, patch: Partial<Pick<CartLine, 'name' | 'price' | 'qty' | 'discount'>>) => {
    const apply = (item: CartLine): CartLine => {
      if (item.key !== line.key) return item
      const next = { ...item, ...patch }
      if (patch.price !== undefined) next.price = Math.max(0, Number.isFinite(patch.price) ? patch.price : 0)
      if (patch.qty !== undefined) next.qty = Math.max(0.01, Number.isFinite(patch.qty) ? patch.qty : 1)
      if (patch.discount !== undefined) next.discount = Math.max(0, Number.isFinite(patch.discount) ? Math.round(patch.discount * 100) / 100 : 0)
      return next
    }
    if (original || editing) {
      setCopy(list => list.map(apply))
      return
    }
    updateCartLine(line.key, patch)
  }
  return <section className="p-4 max-w-xl mx-auto">
    <h1 className="text-xl font-bold mb-4">{editing ? (ur ? 'انوائس میں ترمیم' : 'Edit invoice') : t('createReceipt')}</h1>
    {editing && (
      <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2">
        <span className="min-w-0 font-bold text-primary truncate">
          {`${ur ? 'ترمیم' : 'Editing'} · ${t('billNo')} ${editing.no}`}
        </span>
        <button
          type="button"
          onClick={cancelEdit}
          className="shrink-0 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-primary"
        >
          {t('cancel')}
        </button>
      </div>
    )}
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
    <div className="card-ios p-4 grid gap-2 mb-4">
      <label>{method === 'credit' ? t('customerRequired') : t('customer')}
        <input className={field} list="receipt-customers" value={customer}
          onChange={e => { setCustomer(e.target.value); setCustomerId(''); setCustomerPhone('') }} />
        <datalist id="receipt-customers">
          {customerList.map(c => <option key={c.id} value={c.name} />)}
        </datalist>
      </label>
      <button type="button" onClick={() => void pickContact()} className="rounded-xl border border-border py-2 text-xs font-bold text-primary">
        {ur ? 'فون کے رابطے سے گاہک منتخب کریں' : 'Pick customer from phone contacts'}
      </button>
      {contactMsg && (
        <p role="status" className={`text-xs ${contactMsg.kind === 'ok' ? 'text-primary' : 'text-destructive'}`}>
          {contactMsg.text}
        </p>
      )}
    </div>
    <form onSubmit={addLine} className="card-ios p-4 grid gap-3">
      <label>{t('name')}<input className={field} list="receipt-items" value={name} onChange={e => onItemNameChange(e.target.value)} required />
        <datalist id="receipt-items">
          {itemSuggestions.map(i => <option key={i.name} value={i.name}>{i.price ? `${settings.currency} ${i.price}` : ''}</option>)}
        </datalist>
      </label>
      <div className="grid grid-cols-3 gap-2">
        <label>{t('price')} ({settings.currency})<input className={field} type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} required /></label>
        <label>{t('qty')}<input className={field} type="number" min="1" step="1" value={qty} onChange={e => setQty(e.target.value)} required /></label>
        <label>{ur ? 'رعایت' : 'Discount'}<input className={field} type="number" min="0" step="0.01" placeholder="0" value={discount} onChange={e => setDiscount(e.target.value)} /></label>
      </div>
      <button className="rounded-xl bg-muted py-2 font-bold text-primary">{ur ? 'مزید آئٹمز شامل کریں' : 'Add More Items'}</button>
    </form>
    {lines.length > 0 && <div className="mt-4 card-ios p-4 grid gap-3">
      {lines.map(l => {
        const disc = lineDiscount(l)
        return <div className="border-b border-border pb-3 grid gap-2" key={l.key}>
          <div className="flex items-center gap-2">
            <input
              className="flex-1 min-w-0 rounded-lg border border-border bg-card px-2 py-1.5 text-sm font-semibold"
              aria-label={t('name') + ' · ' + l.name}
              value={l.name}
              onChange={e => updateLine(l, { name: e.target.value })}
            />
            <button
              type="button"
              aria-label={t('delete') + ' ' + l.name}
              className="w-8 h-8 rounded-lg border border-destructive/30 text-destructive shrink-0 cursor-pointer"
              onClick={() => (original || editing) ? setCopy(list => list.filter(item => item.key !== l.key)) : remove(l.key)}
            >×</button>
          </div>
          <div className="flex flex-wrap items-end gap-2 text-[11px] text-muted-foreground">
            <label className="flex flex-col gap-0.5">{t('price')}
              <input type="number" min="0" step="0.01" inputMode="decimal" className="w-20 rounded-lg border border-border bg-card px-2 py-1 text-sm text-foreground"
                aria-label={t('price') + ' · ' + l.name} value={l.price}
                onFocus={e => e.currentTarget.select()}
                onChange={e => updateLine(l, { price: e.target.valueAsNumber })} />
            </label>
            <label className="flex flex-col gap-0.5">{t('qty')}
              <input type="number" min="0.01" step="any" inputMode="decimal" className="w-16 rounded-lg border border-border bg-card px-2 py-1 text-sm text-foreground"
                aria-label={t('qty') + ' · ' + l.name} value={l.qty}
                onFocus={e => e.currentTarget.select()}
                onChange={e => updateLine(l, { qty: e.target.valueAsNumber })} />
            </label>
            <label className="flex flex-col gap-0.5">{ur ? 'رعایت' : 'Dis.'}
              <input type="number" min="0" step="0.01" inputMode="decimal" className="w-16 rounded-lg border border-border bg-card px-2 py-1 text-sm text-foreground"
                aria-label={(ur ? 'رعایت' : 'Dis.') + ' · ' + l.name} value={disc}
                onFocus={e => e.currentTarget.select()}
                onChange={e => updateLine(l, { discount: e.target.valueAsNumber })} />
            </label>
            <span className="ms-auto pb-1 text-sm font-extrabold text-foreground">{fmt(lineAmount(l), settings.currency)}</span>
          </div>
        </div>
      })}
      <strong>{t('total')} · {fmt(effectiveTotal, settings.currency)}</strong>
      <label>{ur ? 'انوائس نمبر' : 'Invoice number'}
        <input className={field + (editing ? ' opacity-60' : '')} type="number" min="1" step="1" inputMode="numeric" value={billNo}
          disabled={!!editing}
          onChange={e => setBillNo(e.target.value)} />
      </label>
      <label>{ur ? 'ریمارکس' : 'Remarks'}<input className={field} value={remarks} onChange={e => setRemarks(e.target.value)} /></label>
      <label>{ur ? 'ادائیگی کا طریقہ' : 'Payment method'}
        <select className={field} value={method} onChange={e => setMethod(e.target.value as 'cash' | 'qr' | 'credit')}>
          <option value="cash">{ur ? 'کیش' : 'Cash'}</option>
          <option value="qr">{ur ? 'بینک / کیو آر' : 'Bank / QR'}</option>
          <option value="credit">{ur ? 'اُدھار' : 'Credit'}</option>
        </select>
      </label>
      <label>{ur ? 'کل رقم' : 'Total Amount'} ({settings.currency})
        <input type="number" min="0" step="0.01" className={field} placeholder={String(totals.total)} value={totalOverride} onChange={e => setTotalOverride(e.target.value)} />
        <span className="mt-1 block text-[11px] text-muted-foreground">{ur ? 'خالی چھوڑیں تو آئٹمز سے حساب ہو گا۔' : 'Leave blank to calculate from the items.'}</span>
      </label>
      <button disabled={!!name || !!price} className="bg-primary text-white py-3 rounded-xl font-bold disabled:opacity-40" onClick={() => {
        if (!lines.length) return
        // credit sales need a ledger customer — refuse to save without one
        if (method === 'credit' && !customer.trim()) {
          setContactMsg({ kind: 'err', text: t('creditNeedsCustomer') })
          return
        }
        const details = { remarks, preparedBy: userName, received: method === 'credit' ? 0 : effectiveTotal, previousBalance: 0 }
        if (editing) {
          const updated = updateSaleBill(editing.id, {
            items: copy,
            customer,
            customerId,
            customerPhone,
            invoice: details,
            payMethod: method,
            discountType: 'none',
            discountValue: 0,
            totalOverride: overrideValue,
          })
          setBill(updated)
          setEditing(null)
          setCopy([])
          setCustomer(''); setCustomerId(''); setCustomerPhone('')
          setRemarks('')
          setDiscount(''); setTotalOverride('')
          setContactMsg(null)
          setBillNo(String(useStore.getState().billSeq))
          return
        }
        const chosenNo = Number(billNo)
        if (!Number.isInteger(chosenNo) || chosenNo < 1) {
          setContactMsg({ kind: 'err', text: ur ? 'انوائس نمبر ایک مثبت عدد ہونا چاہیے' : 'Invoice number must be a positive whole number' })
          return
        }
        // Duplicate invoice numbers are allowed, but only after an explicit confirmation.
        if (saleBills.some(b => b.no === chosenNo)) {
          const warning = ur
            ? `بل نمبر ${chosenNo} پہلے سے موجود ہے۔ کیا آپ اسی نمبر سے دوسرا بل بنانا چاہتے ہیں؟`
            : `Invoice number ${chosenNo} already exists. Create another bill with the same number?`
          if (!confirm(warning)) return
        }
        setContactMsg(null)
        // reuse picked id or create/match one
        let customerRef: { id: string; phone?: string } | undefined = customerId ? { id: customerId, phone: customerPhone || undefined } : undefined
        if (method === 'credit' && customer.trim()) {
          const c = customerRef ? { id: customerRef.id, phone: customerRef.phone } : ensureCustomer(customer, customerPhone || undefined)
          customerRef = { id: c.id, phone: c.phone }
        }
        setBill(save(method, 'none', 0, customer, details, original ? copy : undefined, customerRef, { postLedger: true, billNo: chosenNo, totalOverride: overrideValue }))
        // Continue from the store's updated next auto number (highest used + 1).
        setBillNo(String(useStore.getState().billSeq))
        setDiscount(''); setTotalOverride('')
        setCopy([]); setCustomer(''); setCustomerId(''); setCustomerPhone(''); setRemarks('')
      }}>{editing ? (ur ? 'انوائس اپ ڈیٹ کریں' : 'Update invoice') : (ur ? 'بل بنائیں' : 'Create Bill')}</button>
    </div>}
    <ReceiptModal bill={bill} settings={settings} onClose={() => { setBill(null); onDone?.() }} closeLabel={t('dismiss')} onEdit={() => { if (bill) startEdit(bill) }} />
    <ReceiptModal bill={viewBill} settings={settings} onClose={() => setViewBill(null)} closeLabel={t('dismiss')} onEdit={() => { if (viewBill) startEdit(viewBill) }} />
  </section>
}
