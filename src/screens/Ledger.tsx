import { useMemo, useState, type FormEvent } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { fmt, formatBillDate } from '../lib/bill'
import { customersFromBills, ledgerEntries } from '../lib/records'
import { contactErrorMessage, contactPickerNote, contactsSupported, pickContacts } from '../lib/contacts'
import { getDevice } from '../lib/device'
import CustomerDetail from '../components/CustomerDetail'

const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm'
const btn = 'rounded-xl px-3 py-2 text-xs font-bold cursor-pointer'
const btnPrimary = btn + ' bg-primary text-white'

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return (name.trim().slice(0, 2) || '?').toUpperCase()
}

function shortLast(iso: string, ur: boolean) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const yest = new Date(now); yest.setDate(now.getDate() - 1)
  const sameYesterday = d.toDateString() === yest.toDateString()
  const time = d.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })
  if (sameDay) return `${ur ? 'آج' : 'Today'} • ${time}`
  if (sameYesterday) return `${ur ? 'کل' : 'Yesterday'} • ${time}`
  return formatBillDate(iso)
}

export default function Ledger() {
  const { t, lang } = useLang()
  const ur = lang === 'ur'
  const bills = useStore((s) => s.bills)
  const settings = useStore((s) => s.settings)
  const ensureCustomer = useStore((s) => s.ensureCustomer)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sub, setSub] = useState<'customers' | 'history'>('customers')
  const [query, setQuery] = useState('')
  const [histQuery, setHistQuery] = useState('')
  const [histVisible, setHistVisible] = useState(30)
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [manualName, setManualName] = useState('')
  const [manualPhone, setManualPhone] = useState('')
  const [contactMsg, setContactMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const customers = useMemo(() => customersFromBills(bills), [bills])
  const q = query.trim().toLowerCase()
  const filteredCustomers = useMemo(() => {
    if (!q) return customers
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q),
    )
  }, [customers, q])

  const youWillGive = customers.filter((c) => c.balance < 0).reduce((sum, c) => sum + Math.abs(c.balance), 0)
  const youWillGet = customers.filter((c) => c.balance > 0).reduce((sum, c) => sum + c.balance, 0)

  const ledger = useMemo(
    () => ledgerEntries(bills).sort((a, b) => b.entry.at.localeCompare(a.entry.at)),
    [bills],
  )
  const hq = histQuery.trim().toLowerCase()
  const filteredLedger = useMemo(() => {
    if (!hq) return ledger
    return ledger.filter(({ bill, entry }) =>
      [
        entry.customerName,
        entry.phone,
        entry.billNo,
        entry.note,
        entry.amount,
        entry.amount.toLocaleString('en-PK'),
        entry.at,
        formatBillDate(entry.at),
        bill.no,
        ...bill.items.map((item) => item.name),
      ].some((part) => part != null && String(part).toLowerCase().includes(hq)),
    )
  }, [ledger, hq])
  const visibleLedger = filteredLedger.slice(0, histVisible)
  const remainingLedger = Math.max(0, filteredLedger.length - visibleLedger.length)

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
        text: ur ? 'فون نمبر بھر دیا گیا۔ گاہک کا نام لکھ کر محفوظ کریں۔' : 'Phone number filled. Enter the customer name and save.',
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

  if (selectedId) {
    return (
      <CustomerDetail
        customerId={selectedId}
        bills={bills}
        settings={settings}
        onBack={() => setSelectedId(null)}
      />
    )
  }

  return (
    <section className="p-4 max-w-xl mx-auto">
      <h1 className="text-xl font-bold mb-1">{ur ? 'کسٹمرز' : 'Ledger'}</h1>
      <p className="text-xs text-muted-foreground mb-3">
        {deviceName ? (ur ? `یہ انٹریز ${deviceName} پر دکھائی جا رہی ہیں` : `Entries synced across devices · this phone: ${deviceName}`) : ''}
      </p>

      <div className="grid grid-cols-2 gap-2 mb-4">
        {(['customers', 'history'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setSub(key)}
            className={`py-2.5 rounded-2xl text-sm font-bold cursor-pointer transition-all ${
              sub === key ? 'bg-secondary text-white shadow-md' : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {key === 'customers' ? (ur ? 'کسٹمرز' : 'Customers') : (ur ? 'لیجر ہسٹری' : 'Ledger History')}
          </button>
        ))}
      </div>

      {sub === 'customers' && (<>
      {/* Give & take totals */}
      <div className="card-ios p-4 mb-3 grid grid-cols-2 gap-4">
        <div>
          <div className="text-lg font-extrabold text-positive">{fmt(youWillGive, settings.currency)}</div>
          <div className="text-[11px] font-semibold text-muted-foreground">{ur ? 'آپ کو دینا ہے' : 'You will give'}</div>
        </div>
        <div className="border-s border-border ps-4">
          <div className="text-lg font-extrabold text-destructive">{fmt(youWillGet, settings.currency)}</div>
          <div className="text-[11px] font-semibold text-muted-foreground">{ur ? 'آپ کو ملنا ہے' : 'You will get'}</div>
        </div>
      </div>

      {/* customer search */}
      <div className="relative mb-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ur ? 'نام، نمبر یا شہر تلاش کریں' : 'Search name, phone or city'}
          className="w-full rounded-xl border border-border bg-card px-3 py-2.5 pe-10 text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />
        {query !== '' && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label={ur ? 'تلاش صاف کریں' : 'Clear search'}
            className="absolute inset-y-0 end-2 my-auto w-7 h-7 rounded-full grid place-items-center text-lg leading-none text-muted-foreground hover:bg-muted cursor-pointer"
          >
            ×
          </button>
        )}
      </div>

      <button type="button" onClick={() => setShowAddCustomer((v) => !v)} className={`w-full mb-3 py-3 rounded-xl font-bold ${btnPrimary}`}>
        {showAddCustomer ? t('cancel') : `+ ${t('addCustomer')}`}
      </button>

      {showAddCustomer && (
        <div className="card-ios p-4 mb-4 grid gap-3">
          <button type="button" onClick={() => void pickFromContacts()} className={btnPrimary + ' py-3'}>
            {ur ? 'فون کے رابطے سے منتخب کریں' : 'Pick from phone contacts'}
          </button>
          <form onSubmit={addManualCustomer} className="grid gap-2">
            <input className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" placeholder={ur ? 'گاہک کا نام' : 'Customer name'} value={manualName} onChange={(e) => setManualName(e.target.value)} required />
            <input className={field} placeholder={ur ? 'موبائل نمبر' : 'Mobile number'} value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} />
            <button className={btnPrimary + ' py-2.5'}>{t('save')}</button>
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
          const owes = c.balance > 0
          const advance = c.balance < 0
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setSelectedId(c.id)}
                className="w-full card-ios p-3 flex items-center gap-3 text-start cursor-pointer"
              >
                <span className="w-11 h-11 rounded-full bg-secondary/15 text-secondary grid place-items-center font-extrabold text-sm shrink-0">
                  {initials(c.name)}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm truncate">{c.name}</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {shortLast(c.lastAt, ur)}{c.phone ? ` · ${c.phone}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`font-extrabold text-sm ${owes ? 'text-destructive' : advance ? 'text-positive' : 'text-muted-foreground'}`}>
                    {advance ? '− ' : ''}{fmt(Math.abs(c.balance), settings.currency)}
                  </div>
                  <div className={`text-[10px] font-semibold ${owes ? 'text-destructive' : advance ? 'text-positive' : 'text-muted-foreground'}`}>
                    {owes ? (ur ? 'آپ کو ملے گا' : "You'll Get") : advance ? (ur ? 'آپ کو دینا ہے' : "You'll Give") : (ur ? 'حساب صاف' : 'Settled up')}
                  </div>
                </div>
              </button>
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

      <div className="mt-5 rounded-2xl bg-muted/60 p-3 text-center">
        <button type="button" onClick={() => setShowAddCustomer(true)} className="inline-flex items-center gap-1.5 rounded-full bg-secondary text-white px-5 py-2.5 text-xs font-bold cursor-pointer">
          <span className="text-base leading-none">+</span> {ur ? 'نیا کسٹمر' : 'Add Customer'}
        </button>
      </div>
      </>)}

      {sub === 'history' && (
        <>
          <div className="relative mb-3">
            <input
              type="search"
              value={histQuery}
              onChange={(e) => { setHistQuery(e.target.value); setHistVisible(30) }}
              placeholder={ur ? 'کسٹمر، رقم یا نوٹ تلاش کریں' : 'Search customer, amount or note'}
              className="w-full rounded-xl border border-border bg-card px-3 py-2.5 pe-10 text-sm [&::-webkit-search-cancel-button]:appearance-none"
            />
            {histQuery !== '' && (
              <button
                type="button"
                onClick={() => { setHistQuery(''); setHistVisible(30) }}
                aria-label={ur ? 'تلاش صاف کریں' : 'Clear search'}
                className="absolute inset-y-0 end-2 my-auto w-7 h-7 rounded-full grid place-items-center text-lg leading-none text-muted-foreground hover:bg-muted cursor-pointer"
              >
                ×
              </button>
            )}
          </div>
          <p className="text-xs text-muted-foreground mb-3">
            {ur ? 'ہر انٹری ریکارڈ ہے کہ کس فون سے بنی۔' : 'Every entry records which phone created it.'}
          </p>
          <ul className="space-y-2">
            {visibleLedger.map(({ bill, entry }) => (
              <li key={bill.id} className="card-ios p-3 flex items-center gap-3">
                <span className={`w-9 h-9 rounded-xl grid place-items-center shrink-0 font-bold ${
                  entry.entryKind === 'credit' ? 'bg-destructive/10 text-destructive' : entry.entryKind === 'payment' ? 'bg-positive/10 text-positive' : 'bg-muted text-muted-foreground'
                }`}>
                  {entry.entryKind === 'credit' ? '+' : entry.entryKind === 'payment' ? '−' : '•'}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm truncate">
                    {entry.customerName}
                    {entry.entryKind !== 'note' && (
                      <>
                        {' · '}
                        <span className={entry.entryKind === 'credit' ? 'text-destructive' : 'text-positive'}>
                          {t(entry.entryKind === 'credit' ? 'entryCredit' : 'entryPayment')} {entry.entryKind === 'credit' ? '+' : '−'} Rs {entry.amount.toLocaleString('en-PK')}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {entry.entryKind === 'note' ? (ur ? 'کسٹمر شامل کیا' : 'Customer added') : (entry.note || '')}
                    {entry.note && entry.entryKind !== 'note' ? ' · ' : ''}
                    {formatBillDate(entry.at)} · {entry.deviceName}
                    {entry.billNo ? ` · ${t('billNo')} ${entry.billNo}` : ''}
                  </div>
                </div>
              </li>
            ))}
            {filteredLedger.length === 0 && (
              <li className="text-center text-muted-foreground text-sm py-10 card-ios">
                {hq
                  ? (ur ? 'کوئی نتیجہ نہیں' : 'No results')
                  : (ur ? 'ابھی کوئی لیجر انٹری نہیں' : 'No ledger entries yet.')}
              </li>
            )}
          </ul>
          {remainingLedger > 0 && (
            <button
              type="button"
              onClick={() => setHistVisible((c) => c + 30)}
              className="w-full mt-3 py-3 rounded-2xl bg-card border border-border text-sm font-bold text-primary cursor-pointer"
            >
              {t('loadMore')} ({remainingLedger})
            </button>
          )}
        </>
      )}
    </section>
  )
}
