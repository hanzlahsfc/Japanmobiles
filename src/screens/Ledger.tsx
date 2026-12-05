import { useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { toast } from '../lib/toast'
import { fmt, formatBillDate } from '../lib/bill'
import { customersFromBills, entriesFor, latestPurchases, balanceFor } from '../lib/records'
import { contactsSupported, pickContacts, type PickedContact } from '../lib/contacts'
import { getDevice } from '../lib/device'
import { randomBarcode } from '../lib/labels'
import { renderTag } from '../lib/tag'
import { printTag } from '../lib/labelpos'
import { anyPrinterConnected, connectAndroidBluetoothPrinter, isAndroidBrowser } from '../lib/printer'
import ReminderModal from '../components/ReminderModal'
import type { CustomerInfo } from '../lib/records'
import type { PurchaseRecord } from '../types'

type SubTab = 'customers' | 'items'

const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm'
const btn = 'rounded-xl px-3 py-2 text-xs font-bold cursor-pointer'
const btnPrimary = btn + ' bg-primary text-white'
const btnGhost = btn + ' border border-border text-primary bg-card'

export default function Ledger() {
  const { t, lang } = useLang()
  const ur = lang === 'ur'
  const bills = useStore((s) => s.bills)
  const settings = useStore((s) => s.settings)
  const ensureCustomer = useStore((s) => s.ensureCustomer)
  const addLedgerEntry = useStore((s) => s.addLedgerEntry)
  const addPurchaseRecord = useStore((s) => s.addPurchaseRecord)

  const [sub, setSub] = useState<SubTab>('customers')
  const customers = useMemo(() => customersFromBills(bills), [bills])
  const purchases = useMemo(() => latestPurchases(bills), [bills])

  // add-customer state
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [manualName, setManualName] = useState('')
  const [manualPhone, setManualPhone] = useState('')
  const [contactMsg, setContactMsg] = useState('')

  // entry form state: which customer + kind
  const [entryFor, setEntryFor] = useState<CustomerInfo | null>(null)
  const [entryKind, setEntryKind] = useState<'credit' | 'payment'>('credit')
  const [entryAmount, setEntryAmount] = useState('')
  const [entryNote, setEntryNote] = useState('')

  // expanded entries per customer
  const [openEntries, setOpenEntries] = useState<string | null>(null)

  // reminder modal
  const [reminderFor, setReminderFor] = useState<CustomerInfo | null>(null)

  // purchase form
  const [showPurchase, setShowPurchase] = useState(false)
  const [pName, setPName] = useState('')
  const [pPrice, setPPrice] = useState('')
  const [pBarcode, setPBarcode] = useState('')
  const [pLetter, setPLetter] = useState('')
  const [pWarranty, setPWarranty] = useState('')
  const [pWStart, setPWStart] = useState('')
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
    setContactMsg('')
    try {
      const picked: PickedContact[] = await pickContacts()
      if (!picked.length) {
        setContactMsg(ur ? 'کوئی رابطہ منتخب نہیں ہوا' : 'No contact selected')
        return
      }
      for (const c of picked) {
        const name = c.name || c.phone || 'Customer'
        ensureCustomer(name, c.phone || undefined)
      }
      setShowAddCustomer(false)
    } catch (err) {
      setContactMsg(err instanceof Error ? err.message : String(err))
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

  const resetPurchase = () => {
    setPName(''); setPPrice(''); setPBarcode(''); setPLetter(''); setPWarranty('')
    setPWStart(''); setPWEnd(''); setPDealer(''); setPDate(new Date().toISOString().slice(0, 10))
    setPBuyPrice(''); setPQty('1'); setLabelPreview(null); setPMsg('')
  }

  const buildPurchase = (): Omit<PurchaseRecord, 'deviceId' | 'deviceName' | 'at'> | null => {
    const name = pName.trim()
    if (!name) return null
    if ((pWStart || pWEnd) && (!pWStart || !pWEnd || pWEnd < pWStart)) {
      setPMsg(ur ? 'وارنٹی کی درست تاریخیں درج کریں۔' : 'Enter both warranty dates. Expiry must be on or after the start date.')
      return null
    }
    return {
      name,
      price: Number(pPrice) || 0,
      barcode: pBarcode.trim() || randomBarcode(),
      letterCode: pLetter.trim() || undefined,
      warranty: pWarranty.trim() || undefined,
      warrantyStart: pWStart || undefined,
      warrantyEnd: pWEnd || undefined,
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
        { name: purchase.name, price: purchase.price, barcode: purchase.barcode, letterCode: purchase.letterCode, warrantyStart: purchase.warrantyStart, warrantyEnd: purchase.warrantyEnd },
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
      if (isAndroidBrowser() && settings.labelOutput !== 'speedx-usb') {
        try {
          await connectAndroidBluetoothPrinter()
          await printTag(labelPreview.canvas, 'speedx-ble')
        } catch (err) {
          // BLE connect/print failed — fall back to the system print screen
          console.warn('BLE label print failed, using browser print', err)
          toast(t('printFallback'))
          document.body.classList.add('label-print')
          window.print()
        }
      } else if (settings.labelOutput?.startsWith('speedx-') || (settings.labelOutput !== 'driver' && anyPrinterConnected())) {
        await printTag(labelPreview.canvas, settings.labelOutput)
      } else {
        document.body.classList.add('label-print')
        window.print()
      }
    } catch (err) { setPMsg(String(err)) }
    finally { document.body.classList.remove('label-print'); setPrinting(false) }
  }

  const entryLabel = (kind: string, amount: number) =>
    kind === 'credit' ? `+ ${fmt(amount, settings.currency)}` : kind === 'payment' ? `− ${fmt(amount, settings.currency)}` : '—'

  return (
    <section className="p-4 max-w-xl mx-auto">
      <h1 className="text-xl font-bold mb-1">{t('ledger')}</h1>
      <p className="text-xs text-muted-foreground mb-3">
        {deviceName ? (ur ? `یہ انٹریز ${deviceName} پر دکھائی جا رہی ہیں` : `Entries synced across devices · this phone: ${deviceName}`) : ''}
      </p>

      {/* sub tabs */}
      <div className="grid grid-cols-2 gap-2 mb-4">
        {(['customers', 'items'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setSub(k)}
            className={`py-2.5 rounded-2xl text-sm font-bold cursor-pointer transition-all ${
              sub === k ? 'bg-secondary text-white shadow-md' : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {k === 'customers' ? t('customers') : t('purchaseItems')}
          </button>
        ))}
      </div>

      {sub === 'customers' && (
        <>
          <button type="button" onClick={() => setShowAddCustomer((v) => !v)} className={`w-full mb-3 py-3 rounded-xl font-bold ${btnPrimary}`}>
            {showAddCustomer ? t('cancel') : `+ ${t('addCustomer')}`}
          </button>

          {showAddCustomer && (
            <div className="card-ios p-4 mb-4 grid gap-3">
              {contactsSupported() && (
                <button type="button" onClick={() => void pickFromContacts()} className={btnPrimary + ' py-3'}>
                  {ur ? 'فون کے رابطے سے منتخب کریں' : 'Pick from phone contacts'}
                </button>
              )}
              {!contactsSupported() && (
                <p className="text-xs text-muted-foreground">
                  {ur ? 'اس براؤزر پر رابطوں کی فہرست دستیاب نہیں — نیچے نام اور نمبر درج کریں۔' : 'Contact list is not available in this browser — enter name and number below.'}
                </p>
              )}
              <form onSubmit={addManualCustomer} className="grid gap-2">
                <input className={field} placeholder={t('name')} value={manualName} onChange={(e) => setManualName(e.target.value)} required />
                <input className={field} placeholder={ur ? 'موبائل نمبر' : 'Mobile number'} value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} />
                <button className={btnPrimary}>{t('save')}</button>
              </form>
              {contactMsg && <p role="alert" className="text-xs text-destructive">{contactMsg}</p>}
            </div>
          )}

          <ul className="space-y-2">
            {customers.map((c) => {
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
                        {c.phone || '—'} · <b className={bal > 0 ? 'text-destructive' : 'text-primary'}>{bal > 0 ? t('reminderDue') : bal < 0 ? t('reminderAdvance') : t('reminderClear')}{bal !== 0 ? `: ${fmt(Math.abs(bal), settings.currency)}` : ''}</b>
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className={btnGhost} onClick={() => setReminderFor(c)}>{ur ? 'یاد دہانی' : 'Reminder'}</button>
                    <button className={btnGhost} onClick={() => { setEntryFor(c); setEntryKind('credit') }}>{ur ? 'ادھار +' : 'Credit +'}</button>
                    <button className={btnGhost} onClick={() => { setEntryFor(c); setEntryKind('payment') }}>{ur ? 'ادائیگی −' : 'Payment −'}</button>
                    <button className={btnGhost} onClick={() => setOpenEntries(open ? null : c.id)}>{open ? t('cancel') : t('history')}</button>
                  </div>

                  {open && (
                    <div className="mt-3 border-t border-border pt-2 space-y-1.5">
                      {entriesFor(bills, c.id).map(({ bill, entry }) => (
                        <div key={bill.id} className="flex items-center gap-2 text-xs">
                          <span className={`w-6 h-6 rounded-lg grid place-items-center font-bold shrink-0 ${entry.entryKind === 'credit' ? 'bg-destructive/10 text-destructive' : entry.entryKind === 'payment' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                            {entry.entryKind === 'credit' ? '+' : entry.entryKind === 'payment' ? '−' : '•'}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold truncate">
                              {entry.entryKind === 'note' ? (ur ? 'گاہک شامل' : 'Customer added') : entryLabel(entry.entryKind, entry.amount)}
                              {entry.note && entry.entryKind !== 'note' ? ` · ${entry.note}` : ''}
                            </div>
                            <div className="text-muted-foreground">
                              {formatBillDate(entry.at)} · {entry.deviceName}
                            </div>
                          </div>
                        </div>
                      ))}
                      {entriesFor(bills, c.id).length === 0 && (
                        <p className="text-xs text-muted-foreground py-2">{t('noBills')}</p>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
            {customers.length === 0 && (
              <li className="text-center text-muted-foreground text-sm py-10 card-ios">
                {ur ? 'ابھی کوئی گاہک نہیں — رابطے سے شامل کریں یا ادھار بل بنائیں۔' : 'No customers yet — add from contacts or create a credit receipt.'}
              </li>
            )}
          </ul>

          {/* manual give/take entry */}
          {entryFor && (
            <form onSubmit={saveEntry} className="card-ios p-4 mt-4 grid gap-3">
              <div className="text-sm font-bold">
                {entryFor.name} — {entryKind === 'credit' ? (ur ? 'ادھار (گاہک پر++)' : 'Credit (customer owes more)') : (ur ? 'ادائیگی (گاہک نے دیا--)' : 'Payment (customer paid)')}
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
              <input className={field} placeholder={ur ? 'وارنٹی (اختیاری)' : 'Warranty (optional)'} value={pWarranty} onChange={(e) => setPWarranty(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium">{ur ? 'وارنٹی شروع' : 'Warranty start'}
                  <input className={field} type="date" value={pWStart} required={!!pWEnd} onChange={(e) => setPWStart(e.target.value)} /></label>
                <label className="text-xs font-medium">{ur ? 'وارنٹی ختم' : 'Warranty expiry'}
                  <input className={field} type="date" min={pWStart || undefined} value={pWEnd} required={!!pWStart} onChange={(e) => setPWEnd(e.target.value)} /></label>
              </div>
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
                  {purchase.warranty && <div>{ur ? 'وارنٹی' : 'Warranty'}: {purchase.warranty}</div>}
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
          <style>{'@media print { @page { size: ' + (labelPreview.canvas.width === 304 ? '38mm 25mm' : '50mm 30mm') + '; margin: 0 } }'}</style>
          <img className={labelPreview.canvas.width === 304 ? 'small' : 'medium'} src={labelPreview.image} alt="" />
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
