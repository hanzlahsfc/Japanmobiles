import { useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { toast } from '../lib/toast'
import { fmt, formatBillDate } from '../lib/bill'
import { customersFromBills, entriesFor, latestPurchases, balanceFor } from '../lib/records'
import { contactErrorMessage, contactPickerNote, contactsSupported, pickContacts } from '../lib/contacts'
import { getDevice } from '../lib/device'
import { randomBarcode } from '../lib/labels'
import { renderTag } from '../lib/tag'
import { printTag } from '../lib/labelpos'
import { anyPrinterConnected, connectBluetoothPrinter, isAndroidBrowser, isIOS } from '../lib/printer'
import { btSupported } from '../lib/blepos'
import ReminderModal from '../components/ReminderModal'
import type { CustomerInfo } from '../lib/records'
import type { PurchaseRecord } from '../types'

type SubTab = 'customers' | 'items'

const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm'
const btn = 'rounded-xl px-3 py-2 text-xs font-bold cursor-pointer'
const btnPrimary = btn + ' bg-primary text-white'
const btnGhost = btn + ' border border-border text-primary bg-card'
const btnPayment = btn + ' border border-positive/40 text-positive bg-positive/5'
const btnCredit = btn + ' border border-destructive/40 text-destructive bg-destructive/5'

export default function Ledger() {
  const { t, lang } = useLang()
  const ur = lang === 'ur'
  const bills = useStore((s) => s.bills)
  const settings = useStore((s) => s.settings)
  const ensureCustomer = useStore((s) => s.ensureCustomer)
  const addLedgerEntry = useStore((s) => s.addLedgerEntry)
  const addPurchaseRecord = useStore((s) => s.addPurchaseRecord)
  const deleteCustomer = useStore((s) => s.deleteCustomer)
  const updateLedgerEntry = useStore((s) => s.updateLedgerEntry)

  const [sub] = useState<SubTab>('customers')
  const [query, setQuery] = useState('')
  const customers = useMemo(() => customersFromBills(bills), [bills])
  const purchases = useMemo(() => latestPurchases(bills), [bills])

  // Live customer search: name or phone, case-insensitive.
  const q = query.trim().toLowerCase()
  const filteredCustomers = useMemo(() => {
    if (!q) return customers
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q),
    )
  }, [customers, q])

  // add-customer state
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [manualName, setManualName] = useState('')
  const [manualPhone, setManualPhone] = useState('')
  const [contactMsg, setContactMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  // entry form state: which customer + kind
  const [entryFor, setEntryFor] = useState<CustomerInfo | null>(null)
  const [entryKind, setEntryKind] = useState<'credit' | 'payment'>('credit')
  const [entryAmount, setEntryAmount] = useState('')
  const [entryNote, setEntryNote] = useState('')

  // expanded entries per customer
  const [openEntries, setOpenEntries] = useState<string | null>(null)
  // inline editor for one credit/payment ledger entry
  const [editingEntry, setEditingEntry] = useState<{ billId: string; kind: 'credit' | 'payment'; amount: string; note: string } | null>(null)

  // reminder modal
  const [reminderFor, setReminderFor] = useState<CustomerInfo | null>(null)

  // purchase form
  const [showPurchase, setShowPurchase] = useState(false)
  const [pName, setPName] = useState('')
  const [pPrice, setPPrice] = useState('')
  const [pBarcode, setPBarcode] = useState('')
  const [pLetter, setPLetter] = useState('')
  const [pWarrantyOn, setPWarrantyOn] = useState(false)
  const [pWPeriod, setPWPeriod] = useState('')
  const [pWEnd, setPWEnd] = useState('')
  const [pDealer, setPDealer] = useState('')
  const [pDate, setPDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [pBuyPrice, setPBuyPrice] = useState('')
  const [pQty, setPQty] = useState('1')
  const [labelPreview, setLabelPreview] = useState<{ canvas: HTMLCanvasElement; image: string } | null>(null)
  const [pMsg, setPMsg] = useState('')
  const [printing, setPrinting] = useState(false)

  const deviceName = getDevice().name || t('thisDevice')

  const pickFromContacts = async () => {
    setContactMsg(null)
    if (!contactsSupported()) {
      setContactMsg({ kind: 'err', text: contactPickerNote(ur) })
      return
    }
    try {
      const picked = await pickContacts()
      const c = picked[0]
      if (!c?.phone) {
        setContactMsg({ kind: 'err', text: ur ? 'منتخب رابطے میں فون نمبر نہیں ہے۔' : 'The selected contact has no phone number.' })
        return
      }
      // Contacts fill the phone only — the customer name is entered manually.
      setManualPhone(c.phone)
      setContactMsg({
        kind: 'ok',
        text: ur
          ? 'فون نمبر بھر دیا گیا۔ گاہک کا نام لکھ کر محفوظ کریں۔'
          : 'Phone number filled. Enter the customer name and save.',
      })
    } catch (err) {
      setContactMsg({ kind: 'err', text: contactErrorMessage(err, ur) })
    }
  }

  const addManualCustomer = (e: FormEvent) => {
    e.preventDefault()
    if (!manualName.trim()) return
    ensureCustomer(manualName, manualPhone || undefined)
    setManualName(''); setManualPhone(''); setShowAddCustomer(false)
  }

  const saveEntry = (e: FormEvent) => {
    e.preventDefault()
    if (!entryFor || !entryAmount) return
    addLedgerEntry({
      customerId: entryFor.id,
      customerName: entryFor.name,
      phone: entryFor.phone,
      kind: entryKind,
      amount: Number(entryAmount),
      note: entryNote || undefined,
    })
    setEntryFor(null); setEntryAmount(''); setEntryNote('')
  }

  const balanceOf = (c: CustomerInfo) => balanceFor(bills, c.id)

  const removeCustomer = (c: CustomerInfo) => {
    const ok = window.confirm(ur
      ? `"${c.name}" کو حذف کریں؟ اس گاہک کی تمام لیجر انٹریاں (ادھار اور ادائیگیاں) حذف ہو جائیں گی۔`
      : `Delete "${c.name}"? All ledger entries (credit and payments) for this customer will be removed.`)
    if (!ok) return
    deleteCustomer(c.id)
    if (reminderFor?.id === c.id) setReminderFor(null)
    if (entryFor?.id === c.id) setEntryFor(null)
    if (openEntries === c.id) setOpenEntries(null)
  }

  const resetPurchase = () => {
    setPName(''); setPPrice(''); setPBarcode(''); setPLetter(''); setPWarrantyOn(false)
    setPWPeriod(''); setPWEnd(''); setPDealer(''); setPDate(new Date().toISOString().slice(0, 10))
    setPBuyPrice(''); setPQty('1'); setLabelPreview(null); setPMsg('')
  }

  const buildPurchase = (): Omit<PurchaseRecord, 'deviceId' | 'deviceName' | 'at'> | null => {
    const name = pName.trim()
    if (!name) return null
    return {
      name,
      price: Number(pPrice) || 0,
      barcode: pBarcode.trim() || randomBarcode(),
      letterCode: pLetter.trim() || undefined,
      // Toggle on → optional period (or plain "Warranty") + optional end date;
      // toggle off → no text/date.
      warranty: pWarrantyOn ? (pWPeriod.trim() || 'Warranty') : '',
      warrantyEnd: pWarrantyOn && pWEnd ? pWEnd : undefined,
      dealer: pDealer.trim() || undefined,
      purchaseDate: pDate || undefined,
      purchasePrice: pBuyPrice === '' ? undefined : Number(pBuyPrice),
      purchaseQty: pQty === '' ? undefined : Number(pQty),
    }
  }

  const saveAndPreview = (e: FormEvent) => {
    e.preventDefault()
    const purchase = buildPurchase()
    if (!purchase) return
    try {
      // Render first so a bad barcode doesn't save a record without a label.
      const canvas = renderTag(
        { name: purchase.name, price: purchase.price, barcode: purchase.barcode, letterCode: purchase.letterCode, warranty: purchase.warranty, warrantyEnd: purchase.warrantyEnd },
        { ...settings, tagTemplate: { ...settings.tagTemplate, warranty: { ...settings.tagTemplate?.warranty, text: purchase.warranty ?? '' } } },
      )
      addPurchaseRecord(purchase)
      // Reset the form BEFORE setting the preview: resetPurchase() clears
      // labelPreview, and the last setter in a batch wins.
      resetPurchase()
      setShowPurchase(false)
      setLabelPreview({ canvas, image: canvas.toDataURL() })
    } catch (err) { setPMsg(String(err)) }
  }

  const printLabel = async () => {
    if (!labelPreview || printing) return
    setPrinting(true)
    try {
      const directBt = btSupported && (isAndroidBrowser() || isIOS())
      if (directBt && settings.labelOutput !== 'speedx-usb') {
        try {
          await connectBluetoothPrinter()
          await printTag(labelPreview.canvas, 'speedx-ble')
        } catch (err) {
          // BLE connect/print failed — fall back to the system print screen
          console.warn('BLE label print failed, using browser print', err)
          toast(t('printFallback'))
          document.body.classList.add('label-print')
          window.print()
        }
      } else if (settings.labelOutput?.startsWith('speedx-') || (settings.labelOutput !== 'driver' && anyPrinterConnected())) {
        try {
          await printTag(labelPreview.canvas, settings.labelOutput)
        } catch (err) {
          // The configured printer isn't reachable from this device/browser.
          console.warn('Label print failed, using browser print', err)
          toast(isIOS() && !btSupported ? t('iosBtPrint') : t('printFallback'))
          document.body.classList.add('label-print')
          window.print()
        }
      } else {
        if (isIOS() && !btSupported) toast(t('iosBtPrint'))
        document.body.classList.add('label-print')
        window.print()
      }
    } catch (err) { setPMsg(String(err)) }
    finally { document.body.classList.remove('label-print'); setPrinting(false) }
  }

  const entryLabel = (kind: string, amount: number) =>
    kind === 'credit'
      ? `${t('entryCredit')} · + ${fmt(amount, settings.currency)}`
      : kind === 'payment'
        ? `${t('entryPayment')} · − ${fmt(amount, settings.currency)}`
        : '—'

  return (
    <section className="p-4 max-w-xl mx-auto">
      <h1 className="text-xl font-bold mb-1">{t('ledger')}</h1>
      <p className="text-xs text-muted-foreground mb-3">
        {deviceName ? (ur ? `یہ انٹریز ${deviceName} پر دکھائی جا رہی ہیں` : `Entries synced across devices · this phone: ${deviceName}`) : ''}
      </p>

      {/* customer search */}
      <div className="relative mb-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ur ? 'تلاش' : 'Search'}
          className="w-full rounded-xl border border-border bg-card px-3 py-2.5 pr-10 text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />
        {query !== '' && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={ur ? 'تلاش صاف کریں' : 'Clear search'}
            className="absolute inset-y-0 right-2 my-auto w-7 h-7 rounded-full grid place-items-center text-lg leading-none text-muted-foreground hover:bg-muted cursor-pointer"
          >
            ×
          </button>
        )}
      </div>

      {sub === 'customers' && (
        <>
          <button type="button" onClick={() => setShowAddCustomer((v) => !v)} className={`w-full mb-3 py-3 rounded-xl font-bold ${btnPrimary}`}>
            {showAddCustomer ? t('cancel') : `+ ${t('addCustomer')}`}
          </button>

          {showAddCustomer && (
            <div className="card-ios p-4 mb-4 grid gap-3">
              <button type="button" onClick={() => void pickFromContacts()} className={btnPrimary + ' py-3'}>
                {ur ? 'فون کے رابطے سے منتخب کریں' : 'Pick from phone contacts'}
              </button>
              <form onSubmit={addManualCustomer} className="grid gap-2">
                <input className={field} placeholder={ur ? 'گاہک کا نام' : 'Customer name'} value={manualName} onChange={(e) => setManualName(e.target.value)} required />
                <input className={field} placeholder={ur ? 'موبائل نمبر' : 'Mobile number'} value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} />
                <button className={btnPrimary}>{t('save')}</button>
              </form>
              {contactMsg && (
                <p role="status" className={`text-xs ${contactMsg.kind === 'ok' ? 'text-primary' : 'text-destructive'}`}>
                  {contactMsg.text}
                </p>
              )}
            </div>
          )}

          <ul className="space-y-2">
            {filteredCustomers.map((c) => {
              const bal = balanceOf(c)
              const open = openEntries === c.id
              return (
                <li key={c.id} className="card-ios p-3">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-2xl bg-primary/10 text-primary grid place-items-center font-extrabold shrink-0">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-sm truncate">{c.name}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {c.phone || '—'} · <b className={bal > 0 ? 'text-destructive' : bal < 0 ? 'text-positive' : 'text-muted-foreground'}>{bal > 0 ? t('reminderDue') : bal < 0 ? t('reminderAdvance') : t('reminderClear')}{bal !== 0 ? `: ${fmt(Math.abs(bal), settings.currency)}` : ''}</b>
                      </div>
                    </div>
                    {bal === 0 && (
                      <button
                        type="button"
                        onClick={() => removeCustomer(c)}
                        className="shrink-0 rounded-xl border border-destructive/40 px-3 py-2 text-xs font-bold text-destructive cursor-pointer"
                      >
                        {t('delete')}
                      </button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className={btnGhost} onClick={() => setReminderFor(c)}>{ur ? 'یاد دہانی' : 'Reminder'}</button>
                    <button className={btnCredit} onClick={() => { setEntryFor(c); setEntryKind('credit') }}>{ur ? 'ادھار / کریڈٹ +' : 'Udhar / Credit given +'}</button>
                    <button className={btnPayment} onClick={() => { setEntryFor(c); setEntryKind('payment') }}>{ur ? 'ادائیگی موصول −' : 'Payment received −'}</button>
                    <button className={btnGhost} onClick={() => setOpenEntries(open ? null : c.id)}>{open ? t('cancel') : t('history')}</button>
                  </div>

                  {open && (
                    <div className="mt-3 border-t border-border pt-2 space-y-1.5">
                      {entriesFor(bills, c.id).map(({ bill, entry }) => {
                        const editable = entry.entryKind === 'credit' || entry.entryKind === 'payment'
                        return (
                          <div key={bill.id} className="text-xs">
                            <div className="flex items-center gap-2">
                              <span className={`w-6 h-6 rounded-lg grid place-items-center font-bold shrink-0 ${entry.entryKind === 'credit' ? 'bg-destructive/10 text-destructive' : entry.entryKind === 'payment' ? 'bg-positive/10 text-positive' : 'bg-muted text-muted-foreground'}`}>
                                {entry.entryKind === 'credit' ? '+' : entry.entryKind === 'payment' ? '−' : '•'}
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className={`font-semibold truncate ${entry.entryKind === 'credit' ? 'text-destructive' : entry.entryKind === 'payment' ? 'text-positive' : ''}`}>
                                  {entry.entryKind === 'note' ? (ur ? 'گاہک شامل' : 'Customer added') : entryLabel(entry.entryKind, entry.amount)}
                                  {entry.note && entry.entryKind !== 'note' ? ` · ${entry.note}` : ''}
                                </div>
                                <div className="text-muted-foreground">
                                  {formatBillDate(entry.at)} · {entry.deviceName}
                                </div>
                              </div>
                              {editable && (
                                <button
                                  type="button"
                                  onClick={() => setEditingEntry({ billId: bill.id, kind: entry.entryKind as 'credit' | 'payment', amount: String(entry.amount), note: entry.note ?? '' })}
                                  className="shrink-0 text-[11px] font-bold text-primary cursor-pointer"
                                >
                                  {t('edit')}
                                </button>
                              )}
                            </div>
                            {editingEntry?.billId === bill.id && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault()
                                  updateLedgerEntry(bill.id, {
                                    entryKind: editingEntry.kind,
                                    amount: Number(editingEntry.amount),
                                    note: editingEntry.note,
                                  })
                                  setEditingEntry(null)
                                }}
                                className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-muted/40 p-2"
                              >
                                <select
                                  value={editingEntry.kind}
                                  onChange={(e) => setEditingEntry({ ...editingEntry, kind: e.target.value as 'credit' | 'payment' })}
                                  className="rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold"
                                  aria-label={ur ? 'قسم' : 'Type'}
                                >
                                  <option value="credit">{t('entryCredit')}</option>
                                  <option value="payment">{t('entryPayment')}</option>
                                </select>
                                <input
                                  type="number" min="0.01" step="0.01" required
                                  value={editingEntry.amount}
                                  onChange={(e) => setEditingEntry({ ...editingEntry, amount: e.target.value })}
                                  className="w-20 rounded-lg border border-border bg-card px-2 py-1 text-[11px]"
                                  aria-label={ur ? 'رقم' : 'Amount'}
                                />
                                <input
                                  value={editingEntry.note}
                                  onChange={(e) => setEditingEntry({ ...editingEntry, note: e.target.value })}
                                  placeholder={ur ? 'نوٹ' : 'Note'}
                                  className="min-w-16 flex-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px]"
                                />
                                <button type="submit" className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-white">{t('save')}</button>
                                <button type="button" onClick={() => setEditingEntry(null)} className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-bold">{t('cancel')}</button>
                              </form>
                            )}
                          </div>
                        )
                      })}
                      {entriesFor(bills, c.id).length === 0 && (
                        <p className="text-xs text-muted-foreground py-2">{t('noBills')}</p>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
            {filteredCustomers.length === 0 && (
              <li className="text-center text-muted-foreground text-sm py-10 card-ios">
                {q
                  ? (ur ? 'کوئی نتیجہ نہیں' : 'No results')
                  : (ur ? 'ابھی کوئی گاہک نہیں — رابطے سے شامل کریں یا ادھار بل بنائیں۔' : 'No customers yet — add from contacts or create a credit receipt.')}
              </li>
            )}
          </ul>

          {/* manual give/take entry */}
          {entryFor && (
            <form onSubmit={saveEntry} className="card-ios p-4 mt-4 grid gap-3">
              <div>
                <div className={`text-sm font-bold ${entryKind === 'credit' ? 'text-destructive' : 'text-positive'}`}>
                  {entryFor.name} — {entryKind === 'credit' ? t('entryCredit') : t('entryPayment')}
                </div>
                <p className="text-xs text-muted-foreground">
                  {entryKind === 'credit'
                    ? (ur ? 'گاہک پر بقایا بڑھے گا (+)' : 'Customer owes more (+)')
                    : (ur ? 'بقایا کم ہوگا (−)' : 'Reduces the balance (−)')}
                </p>
              </div>
              <input className={field} type="number" min="0.01" step="0.01" placeholder={settings.currency} value={entryAmount} onChange={(e) => setEntryAmount(e.target.value)} required />
              <input className={field} placeholder={ur ? 'نوٹ (اختیاری)' : 'Note (optional)'} value={entryNote} onChange={(e) => setEntryNote(e.target.value)} />
              <div className="flex gap-2">
                <button type="submit" className={btnPrimary + ' flex-1 py-3'}>{t('save')}</button>
                <button type="button" className={btnGhost + ' flex-1 py-3'} onClick={() => setEntryFor(null)}>{t('cancel')}</button>
              </div>
            </form>
          )}
        </>
      )}

      {sub === 'items' && (
        <>
          <button type="button" onClick={() => { setShowPurchase((v) => !v); resetPurchase() }} className={`w-full mb-3 py-3 rounded-xl font-bold ${btnPrimary}`}>
            {showPurchase ? t('cancel') : `+ ${t('addPurchase')}`}
          </button>

          {showPurchase && (
            <form onSubmit={saveAndPreview} className="card-ios p-4 mb-4 grid gap-3">
              <div className="text-sm font-bold">{t('purchaseItems')}</div>
              <input className={field} placeholder={t('name')} value={pName} onChange={(e) => setPName(e.target.value)} required />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium">{t('price')} ({settings.currency})
                  <input className={field} type="number" min="0" step="0.01" value={pPrice} onChange={(e) => setPPrice(e.target.value)} required /></label>
                <label className="text-xs font-medium">{t('barcode')}
                  <input className={field} value={pBarcode} placeholder={ur ? 'خودکار' : 'Auto'} onChange={(e) => setPBarcode(e.target.value)} /></label>
              </div>
              <input className={field} placeholder={ur ? 'بارکوڈ کے نیچے حروف' : 'Letters under barcode'} value={pLetter} onChange={(e) => setPLetter(e.target.value)} />
              <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-semibold cursor-pointer">
                <span>{t('warranty')}</span>
                <input
                  type="checkbox"
                  checked={pWarrantyOn}
                  onChange={(e) => {
                    const on = e.target.checked
                    setPWarrantyOn(on)
                    if (!on) { setPWPeriod(''); setPWEnd('') }
                  }}
                  className="w-5 h-5 accent-primary"
                />
              </label>
              {pWarrantyOn && (
                <>
                  <label className="text-xs font-medium">{ur ? 'وارنٹی کی مدت (اختیاری)' : 'Warranty period (optional)'}
                    <input className={field} value={pWPeriod} placeholder="2 Months" onChange={(e) => setPWPeriod(e.target.value)} /></label>
                  <label className="text-xs font-medium">{t('warrantyUntil')} ({t('optional')})
                    <input className={field} type="date" value={pWEnd} onChange={(e) => setPWEnd(e.target.value)} /></label>
                </>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium">{ur ? 'ڈیلر کا نام' : 'Dealer name'}
                  <input className={field} value={pDealer} onChange={(e) => setPDealer(e.target.value)} /></label>
                <label className="text-xs font-medium">{ur ? 'خریداری کی تاریخ' : 'Purchase date'}
                  <input className={field} type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} /></label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium">{ur ? 'خریداری قیمت' : 'Purchase price'}
                  <input className={field} type="number" min="0" step="0.01" value={pBuyPrice} onChange={(e) => setPBuyPrice(e.target.value)} /></label>
                <label className="text-xs font-medium">{ur ? 'خریداری تعداد' : 'Purchase qty'}
                  <input className={field} type="number" min="1" step="1" value={pQty} onChange={(e) => setPQty(e.target.value)} /></label>
              </div>
              <button className={btnPrimary + ' py-3'}>{ur ? 'محفوظ کریں اور لیبل دکھائیں' : 'Save & show label'}</button>
              {pMsg && <p role="alert" className="text-xs text-destructive">{pMsg}</p>}
            </form>
          )}

          {labelPreview && (
            <div className="card-ios p-4 mb-4 grid gap-3">
              <img className="w-full max-w-sm mx-auto" src={labelPreview.image} alt="label" />
              <button className={btnPrimary + ' py-3'} disabled={printing} onClick={() => void printLabel()}>
                {printing ? '…' : t('print')}
              </button>
            </div>
          )}

          <ul className="space-y-2">
            {purchases.map(({ purchase }) => (
              <li key={purchase.barcode + purchase.at} className="card-ios p-3">
                <div className="font-bold text-sm">{purchase.name}</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {fmt(purchase.price, settings.currency)}
                  {purchase.barcode ? ` · ${purchase.barcode}` : ''}
                  {purchase.letterCode ? ` · ${purchase.letterCode}` : ''}
                </div>
                <div className="text-xs text-muted-foreground mt-1 space-y-0.5">
                  {purchase.dealer && <div>{ur ? 'ڈیلر' : 'Dealer'}: {purchase.dealer}</div>}
                  {purchase.purchaseDate && <div>{ur ? 'خریداری' : 'Purchased'}: {purchase.purchaseDate}</div>}
                  {purchase.purchasePrice !== undefined && <div>{ur ? 'قیمت' : 'Cost'}: {fmt(purchase.purchasePrice, settings.currency)}{purchase.purchaseQty ? ` × ${purchase.purchaseQty}` : ''}</div>}
                  {purchase.warrantyEnd ? (
                    <div>{t('warrantyUntil')}: {purchase.warrantyEnd.split('-').reverse().join('/')}</div>
                  ) : purchase.warranty ? (
                    <div>{purchase.warranty.trim().toLowerCase() === 'warranty' ? t('warranty') : `${t('warranty')}: ${purchase.warranty}`}</div>
                  ) : null}
                  <div>{formatBillDate(purchase.at)} · {purchase.deviceName}</div>
                </div>
              </li>
            ))}
            {purchases.length === 0 && (
              <li className="text-center text-muted-foreground text-sm py-10 card-ios">
                {ur ? 'ابھی کوئی خریداری محفوظ نہیں۔' : 'No purchase records yet.'}
              </li>
            )}
          </ul>
        </>
      )}

      {labelPreview && createPortal(
        <div id="label-print">
          <style>{'@media print { @page { size: 50mm 30mm; margin: 0 } }'}</style>
          <img src={labelPreview.image} alt="" />
        </div>,
        document.body,
      )}

      {reminderFor && (
        <ReminderModal
          customerName={reminderFor.name}
          balance={balanceOf(reminderFor)}
          settings={settings}
          onClose={() => setReminderFor(null)}
        />
      )}
    </section>
  )
}
