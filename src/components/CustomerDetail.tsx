import { useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { fmt, formatBillDate } from '../lib/bill'
import { customersFromBills, ledgerFeedFor } from '../lib/records'
import ReminderModal from './ReminderModal'
import { useBackButton } from '../lib/useBackButton'
import type { Bill, CustomerProfile, LedgerEntry, Settings } from '../types'

type EntryKind = 'credit' | 'payment'

const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm'

function toLocalDateInput(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function toLocalTimeInput(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '12:00'
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
function combineLocal(date: string, time: string) {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = (time || '12:00').split(':').map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0)
  return Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString()
}

function initialOf(name: string) {
  return (name.trim().charAt(0) || '?').toUpperCase()
}

export default function CustomerDetail({
  customerId,
  bills,
  settings,
  onBack,
}: {
  customerId: string
  bills: Bill[]
  settings: Settings
  onBack: () => void
}) {
  const { lang } = useLang()
  const ur = lang === 'ur'
  const addLedgerEntry = useStore((s) => s.addLedgerEntry)
  const updateLedgerEntry = useStore((s) => s.updateLedgerEntry)
  const deleteLedgerEntry = useStore((s) => s.deleteLedgerEntry)
  const deleteCustomer = useStore((s) => s.deleteCustomer)
  const saveCustomerProfile = useStore((s) => s.saveCustomerProfile)

  const customer = useMemo(
    () => customersFromBills(bills).find((c) => c.id === customerId),
    [bills, customerId],
  )
  const feed = useMemo(() => ledgerFeedFor(bills, customerId), [bills, customerId])

  const [query, setQuery] = useState('')
  const [reminderOpen, setReminderOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)

  const [entry, setEntry] = useState<{
    mode: 'add' | 'edit'
    billId?: string
    kind: EntryKind
    amount: string
    note: string
    date: string
    time: string
  } | null>(null)

  const [reportRange, setReportRange] = useState({ start: '', end: '' })
  useBackButton(!!entry, () => setEntry(null))
  useBackButton(reportOpen, () => setReportOpen(false))
  useBackButton(profileOpen, () => setProfileOpen(false))

  const [profile, setProfile] = useState<Partial<CustomerProfile>>({})

  if (!customer) {
    return (
      <section className="p-4 max-w-xl mx-auto">
        <button type="button" onClick={onBack} className="rounded-xl border border-border px-3 py-2 text-xs font-bold text-primary">← {ur ? 'واپس' : 'Back'}</button>
        <p className="mt-4 text-sm text-muted-foreground">{ur ? 'گاہک نہیں ملا۔' : 'Customer not found.'}</p>
      </section>
    )
  }

  const balance = customer.balance
  const owes = balance > 0
  const advance = balance < 0
  const q = query.trim().toLowerCase()
  const filteredFeed = q
    ? feed.filter(({ entry: e }) =>
        [e.note, e.amount, e.entryKind, formatBillDate(e.at)].some((v) => String(v ?? '').toLowerCase().includes(q)),
      )
    : feed

  const openAdd = (kind: EntryKind) => {
    const now = new Date()
    setEntry({
      mode: 'add',
      kind,
      amount: '',
      note: '',
      date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
      time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    })
  }
  const openEdit = (bill: Bill, e: LedgerEntry) => {
    setEntry({
      mode: 'edit',
      billId: bill.id,
      kind: e.entryKind === 'payment' ? 'payment' : 'credit',
      amount: String(e.amount),
      note: e.note ?? '',
      date: toLocalDateInput(e.at),
      time: toLocalTimeInput(e.at),
    })
  }

  const saveEntry = (ev: FormEvent) => {
    ev.preventDefault()
    if (!entry) return
    const amount = Number(entry.amount)
    if (!Number.isFinite(amount) || amount <= 0) return
    const at = combineLocal(entry.date, entry.time)
    if (entry.mode === 'add') {
      addLedgerEntry({
        customerId: customer.id,
        customerName: customer.name,
        phone: customer.phone,
        kind: entry.kind,
        amount,
        note: entry.note || undefined,
        at,
      })
    } else if (entry.billId) {
      updateLedgerEntry(entry.billId, { entryKind: entry.kind, amount, note: entry.note, at })
    }
    setEntry(null)
  }

  const removeEntry = () => {
    if (!entry?.billId) return
    const ok = window.confirm(ur ? 'یہ انٹری حذف کریں؟' : 'Delete this entry?')
    if (!ok) return
    deleteLedgerEntry(entry.billId)
    setEntry(null)
  }

  const openProfile = () => {
    setProfile({
      name: customer.name,
      phone: customer.phone ?? '',
      cnic: customer.cnic ?? '',
      address: customer.address ?? '',
      creditLimit: customer.creditLimit,
      installmentEnabled: customer.installmentEnabled ?? false,
      installmentFrequency: customer.installmentFrequency ?? 'monthly',
      installmentAmount: customer.installmentAmount,
      installmentRemaining: customer.installmentRemaining,
      installmentStart: customer.installmentStart ?? '',
      salesman: customer.salesman ?? '',
    })
    setProfileOpen(true)
  }

  const saveProfile = (ev: FormEvent) => {
    ev.preventDefault()
    saveCustomerProfile(customer.id, {
      ...profile,
      name: (profile.name ?? '').trim() || customer.name,
      phone: (profile.phone ?? '').trim() || undefined,
      cnic: (profile.cnic ?? '').trim() || undefined,
      address: (profile.address ?? '').trim() || undefined,
      creditLimit: profile.creditLimit !== undefined && Number.isFinite(Number(profile.creditLimit)) ? Number(profile.creditLimit) : undefined,
      installmentAmount: profile.installmentAmount !== undefined && Number.isFinite(Number(profile.installmentAmount)) ? Number(profile.installmentAmount) : undefined,
      installmentRemaining: profile.installmentRemaining !== undefined && Number.isFinite(Number(profile.installmentRemaining)) ? Number(profile.installmentRemaining) : undefined,
      installmentStart: profile.installmentStart || undefined,
      salesman: (profile.salesman ?? '').trim() || undefined,
    })
    setProfileOpen(false)
  }

  const removeCustomer = () => {
    const ok = window.confirm(
      ur
        ? `"${customer.name}" اور اس کی تمام انٹریاں حذف کریں؟`
        : `Delete "${customer.name}" and all ledger entries for this customer?`,
    )
    if (!ok) return
    deleteCustomer(customer.id)
    setProfileOpen(false)
    onBack()
  }

  const reportRows = feed.filter(({ entry: e }) => {
    if (reportRange.start && e.at.slice(0, 10) < reportRange.start) return false
    if (reportRange.end && e.at.slice(0, 10) > reportRange.end) return false
    return true
  })
  const reportGave = Math.round(reportRows.filter((r) => r.entry.entryKind === 'credit').reduce((s, r) => s + r.entry.amount, 0) * 100) / 100
  const reportGot = Math.round(reportRows.filter((r) => r.entry.entryKind === 'payment').reduce((s, r) => s + r.entry.amount, 0) * 100) / 100
  const reportNet = Math.round((reportGave - reportGot) * 100) / 100

  return (
    <section className="p-4 max-w-xl mx-auto pb-12">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label={ur ? 'واپس' : 'Back'} className="w-9 h-9 rounded-full border border-border grid place-items-center text-primary font-bold cursor-pointer">←</button>
        <span className="w-10 h-10 rounded-full bg-primary/10 text-primary grid place-items-center font-extrabold">{initialOf(customer.name)}</span>
        <div className="min-w-0 flex-1">
          <div className="font-bold text-base truncate">{customer.name}</div>
          <div className="text-xs text-muted-foreground truncate">{customer.phone || (ur ? 'گاہک' : 'Customer')}</div>
        </div>
        <button type="button" onClick={openProfile} aria-label={ur ? 'گاہک کی پروفائل' : 'Customer profile'} className="w-9 h-9 rounded-full border border-border grid place-items-center text-primary cursor-pointer">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="3.5" /><path d="M4 20c0-3.5 3.6-5.5 8-5.5s8 2 8 5.5" /></svg>
        </button>
      </div>

      <div className={`mt-4 rounded-2xl p-4 ${owes ? 'bg-destructive/10' : advance ? 'bg-positive/10' : 'bg-muted'}`}>
        <div className={`text-2xl font-extrabold ${owes ? 'text-destructive' : advance ? 'text-positive' : 'text-muted-foreground'}`}>
          {advance ? '− ' : ''}{fmt(Math.abs(balance), settings.currency)}
        </div>
        <div className={`text-sm font-semibold ${owes ? 'text-destructive' : advance ? 'text-positive' : 'text-muted-foreground'}`}>
          {owes ? (ur ? 'آپ کو ملنا ہے' : 'You will get') : advance ? (ur ? 'آپ کو دینا ہے' : 'You will give') : (ur ? 'حساب صاف ہے' : 'Settled up')}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button type="button" onClick={() => setReportOpen(true)} className="rounded-xl border border-border bg-card py-2.5 text-xs font-bold text-primary cursor-pointer">{ur ? 'رپورٹ' : 'Report'}</button>
        <button type="button" onClick={() => setReminderOpen(true)} className="rounded-xl border border-border bg-card py-2.5 text-xs font-bold text-primary cursor-pointer">{ur ? 'یاد دہانی' : 'Reminder'}</button>
        <button type="button" onClick={openProfile} className="rounded-xl border border-border bg-card py-2.5 text-xs font-bold text-primary cursor-pointer">{ur ? 'پروفائل' : 'Profile'}</button>
      </div>

      <div className="relative mt-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={ur ? 'انٹری تلاش کریں' : 'Search entries'}
          className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm"
        />
      </div>

      <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-2 px-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        <span>{ur ? 'انٹریاں' : 'Entries'}</span>
        <span className="w-20 text-right">{ur ? 'آپ نے دیا' : 'You Gave'}</span>
        <span className="w-20 text-right">{ur ? 'آپ کو ملا' : 'You Got'}</span>
      </div>

      <ul className="mt-1 space-y-2">
        {filteredFeed.map(({ bill, entry: e, balanceAfter }) => (
          <li key={bill.id}>
            <button
              type="button"
              onClick={() => openEdit(bill, e)}
              className="w-full card-ios p-3 text-start grid grid-cols-[1fr_auto_auto] gap-2 items-center cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[11px] text-muted-foreground">{formatBillDate(e.at)}</div>
                <div className="text-sm font-semibold truncate">{e.note || (e.entryKind === 'credit' ? (ur ? 'ادھار' : 'Credit given') : (ur ? 'ادائیگی' : 'Payment received'))}</div>
                <div className={`text-[11px] font-semibold ${balanceAfter > 0 ? 'text-destructive' : balanceAfter < 0 ? 'text-positive' : 'text-muted-foreground'}`}>
                  {ur ? 'بقایا' : 'Bal.'} {fmt(Math.abs(balanceAfter), settings.currency)}{balanceAfter < 0 ? ` (${ur ? 'ایڈوانس' : 'advance'})` : ''}
                </div>
              </div>
              <span className="w-20 text-right text-sm font-extrabold text-destructive">
                {e.entryKind === 'credit' ? Math.abs(e.amount).toLocaleString('en-PK', { maximumFractionDigits: 2 }) : ''}
              </span>
              <span className="w-20 text-right text-sm font-extrabold text-positive">
                {e.entryKind === 'payment' ? Math.abs(e.amount).toLocaleString('en-PK', { maximumFractionDigits: 2 }) : ''}
              </span>
            </button>
          </li>
        ))}
        {filteredFeed.length === 0 && (
          <li className="text-center text-sm text-muted-foreground py-8 card-ios">
            {ur ? 'ابھی کوئی انٹری نہیں۔' : 'No entries yet.'}
          </li>
        )}
      </ul>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <button type="button" onClick={() => openAdd('credit')} className="rounded-2xl bg-destructive text-white py-3.5 text-sm font-extrabold cursor-pointer">
          {ur ? 'آپ نے دیا' : 'YOU GAVE'} {settings.currency === 'PKR' ? 'Rs' : settings.currency}
        </button>
        <button type="button" onClick={() => openAdd('payment')} className="rounded-2xl bg-positive text-white py-3.5 text-sm font-extrabold cursor-pointer">
          {ur ? 'آپ کو ملا' : 'YOU GOT'} {settings.currency === 'PKR' ? 'Rs' : settings.currency}
        </button>
      </div>

      {/* Add / edit Give & Take entry */}
      {entry && createPortal(
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" onClick={(ev) => { if (ev.target === ev.currentTarget) setEntry(null) }}>
          <form onSubmit={saveEntry} className="bg-card w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto grid gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">
                {entry.mode === 'add'
                  ? entry.kind === 'credit' ? `${ur ? 'آپ نے دیا' : 'You Gave'} — ${customer.name}` : `${ur ? 'آپ کو ملا' : 'You Got'} — ${customer.name}`
                  : `${ur ? 'انٹری میں ترمیم' : 'Edit entry'} — ${customer.name}`}
              </h3>
              <button type="button" onClick={() => setEntry(null)} className="text-muted-foreground text-lg">×</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setEntry({ ...entry, kind: 'credit' })} className={`rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${entry.kind === 'credit' ? 'border-destructive bg-destructive/10 text-destructive' : 'border-border text-muted-foreground'}`}>
                {ur ? 'آپ نے دیا' : 'You Gave'}
              </button>
              <button type="button" onClick={() => setEntry({ ...entry, kind: 'payment' })} className={`rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${entry.kind === 'payment' ? 'border-positive bg-positive/10 text-positive' : 'border-border text-muted-foreground'}`}>
                {ur ? 'آپ کو ملا' : 'You Got'}
              </button>
            </div>
            <label className="text-xs font-medium">{ur ? 'رقم' : 'Amount'} ({settings.currency})
              <input className={field} type="number" min="0.01" step="0.01" inputMode="decimal" value={entry.amount} onChange={(ev) => setEntry({ ...entry, amount: ev.target.value })} required autoFocus />
            </label>
            <label className="text-xs font-medium">{ur ? 'تفصیل (اختیاری)' : 'Details (optional)'}
              <input className={field} value={entry.note} onChange={(ev) => setEntry({ ...entry, note: ev.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium">{ur ? 'تاریخ' : 'Date'}
                <input className={field} type="date" value={entry.date} onChange={(ev) => setEntry({ ...entry, date: ev.target.value })} />
              </label>
              <label className="text-xs font-medium">{ur ? 'وقت' : 'Time'}
                <input className={field} type="time" value={entry.time} onChange={(ev) => setEntry({ ...entry, time: ev.target.value })} />
              </label>
            </div>
            <button type="submit" className="rounded-xl bg-primary text-white py-3 text-sm font-bold cursor-pointer">{ur ? 'محفوظ کریں' : 'Save'}</button>
            {entry.mode === 'edit' && (
              <button type="button" onClick={removeEntry} className="rounded-xl border border-destructive/40 text-destructive py-3 text-sm font-bold cursor-pointer">{ur ? 'یہ انٹری حذف کریں' : 'Delete this entry'}</button>
            )}
          </form>
        </div>,
        document.body,
      )}

      {/* Customer report */}
      {reportOpen && createPortal(
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" onClick={(ev) => { if (ev.target === ev.currentTarget) setReportOpen(false) }}>
          <div className="bg-card w-full max-w-lg rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{ur ? `${customer.name} کی رپورٹ` : `Report of ${customer.name}`}</h3>
              <button type="button" onClick={() => setReportOpen(false)} className="text-muted-foreground text-lg">×</button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="text-xs font-medium">{ur ? 'شروع تاریخ' : 'Start date'}
                <input className={field} type="date" value={reportRange.start} onChange={(ev) => setReportRange({ ...reportRange, start: ev.target.value })} />
              </label>
              <label className="text-xs font-medium">{ur ? 'آخری تاریخ' : 'End date'}
                <input className={field} type="date" value={reportRange.end} onChange={(ev) => setReportRange({ ...reportRange, end: ev.target.value })} />
              </label>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-muted p-2.5">
                <div className="text-[10px] uppercase font-bold text-muted-foreground">{ur ? 'انٹریاں' : 'Entries'}</div>
                <div className="text-sm font-extrabold">{reportRows.length}</div>
              </div>
              <div className="rounded-xl bg-destructive/10 p-2.5">
                <div className="text-[10px] uppercase font-bold text-destructive">{ur ? 'آپ نے دیا' : 'You Gave'}</div>
                <div className="text-sm font-extrabold text-destructive">{fmt(reportGave, settings.currency)}</div>
              </div>
              <div className="rounded-xl bg-positive/10 p-2.5">
                <div className="text-[10px] uppercase font-bold text-positive">{ur ? 'آپ کو ملا' : 'You Got'}</div>
                <div className="text-sm font-extrabold text-positive">{fmt(reportGot, settings.currency)}</div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl border border-border px-3 py-2.5">
              <span className="text-sm font-bold">{ur ? 'نیٹ بیلنس' : 'Net Balance'}</span>
              <span className={`text-base font-extrabold ${reportNet > 0 ? 'text-destructive' : reportNet < 0 ? 'text-positive' : ''}`}>{fmt(Math.abs(reportNet), settings.currency)}</span>
            </div>
            <ul className="mt-3 space-y-2 max-h-72 overflow-y-auto">
              {reportRows.map(({ bill, entry: e, balanceAfter }) => (
                <li key={bill.id} className="rounded-xl border border-border p-2.5 text-xs grid grid-cols-[1fr_auto_auto] gap-2 items-center">
                  <div className="min-w-0">
                    <div className="text-muted-foreground">{formatBillDate(e.at)}</div>
                    <div className="font-semibold truncate">{e.note || (e.entryKind === 'credit' ? 'Credit' : 'Payment')}</div>
                    <div className="text-muted-foreground">{ur ? 'بقایا' : 'Bal.'} {fmt(Math.abs(balanceAfter), settings.currency)}</div>
                  </div>
                  <span className="w-16 text-right font-bold text-destructive">{e.entryKind === 'credit' ? e.amount.toLocaleString('en-PK') : ''}</span>
                  <span className="w-16 text-right font-bold text-positive">{e.entryKind === 'payment' ? e.amount.toLocaleString('en-PK') : ''}</span>
                </li>
              ))}
              {reportRows.length === 0 && <li className="text-center text-sm text-muted-foreground py-6">{ur ? 'اس مدت میں کوئی انٹری نہیں۔' : 'No entries in this period.'}</li>}
            </ul>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => window.print()} className="rounded-xl border border-primary text-primary py-3 text-xs font-bold cursor-pointer">{ur ? 'پرنٹ / PDF' : 'Print / PDF'}</button>
              <a
                href={'https://wa.me/?text=' + encodeURIComponent(
                  `Report of ${customer.name}\nEntries: ${reportRows.length}\nYou Gave: Rs ${reportGave.toLocaleString('en-PK')}\nYou Got: Rs ${reportGot.toLocaleString('en-PK')}\nNet Balance: Rs ${reportNet.toLocaleString('en-PK')}`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-primary text-white py-3 text-xs font-bold text-center"
              >
                {ur ? 'واٹس ایپ پر بھیجیں' : 'Send on WhatsApp'}
              </a>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {reportOpen && createPortal(
        <div id="receipt-print">
          <div style={{ textAlign: 'center', fontWeight: 700 }}>{settings.shopName || 'Japan Mobiles & Accessories'}</div>
          <div style={{ textAlign: 'center' }}>Customer Report — {customer.name}</div>
          {(reportRange.start || reportRange.end) && (
            <div style={{ textAlign: 'center' }}>{reportRange.start || 'Start'} to {reportRange.end || 'End'}</div>
          )}
          <div style={{ borderTop: '1px dashed #000', margin: '4px 0' }} />
          <div>Entries: {reportRows.length}</div>
          <div>You Gave: {fmt(reportGave, settings.currency)}</div>
          <div>You Got: {fmt(reportGot, settings.currency)}</div>
          <div>Net Balance: {fmt(reportNet, settings.currency)}</div>
          <div style={{ borderTop: '1px dashed #000', margin: '4px 0' }} />
          {reportRows.map(({ bill, entry: e, balanceAfter }) => (
            <div key={bill.id} style={{ marginBottom: 3 }}>
              <div>{formatBillDate(e.at)} — {e.entryKind === 'credit' ? 'Credit' : 'Payment'} {e.amount.toLocaleString('en-PK')}</div>
              {e.note ? <div>{e.note}</div> : null}
              <div>Bal: {fmt(Math.abs(balanceAfter), settings.currency)}</div>
            </div>
          ))}
        </div>,
        document.body,
      )}

      {/* Customer profile */}
      {profileOpen && createPortal(
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" onClick={(ev) => { if (ev.target === ev.currentTarget) setProfileOpen(false) }}>
          <form onSubmit={saveProfile} className="bg-card w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto grid gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{ur ? 'کسٹمر پروفائل' : 'Customer Profile'}</h3>
              <button type="button" onClick={() => setProfileOpen(false)} className="text-muted-foreground text-lg">×</button>
            </div>
            <label className="text-xs font-medium">{ur ? 'نام' : 'Name'}
              <input className={field} value={profile.name ?? ''} onChange={(ev) => setProfile({ ...profile, name: ev.target.value })} required />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium">{ur ? 'موبائل نمبر' : 'Mobile Number'}
                <input className={field} value={profile.phone ?? ''} onChange={(ev) => setProfile({ ...profile, phone: ev.target.value })} />
              </label>
              <label className="text-xs font-medium">CNIC
                <input className={field} value={profile.cnic ?? ''} onChange={(ev) => setProfile({ ...profile, cnic: ev.target.value })} />
              </label>
            </div>
            <label className="text-xs font-medium">{ur ? 'پتہ' : 'Address'}
              <input className={field} value={profile.address ?? ''} onChange={(ev) => setProfile({ ...profile, address: ev.target.value })} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium">{ur ? 'کریڈٹ لمٹ' : 'Credit Limit'}
                <input className={field} type="number" min="0" step="0.01" value={profile.creditLimit ?? ''} onChange={(ev) => setProfile({ ...profile, creditLimit: ev.target.value === '' ? undefined : Number(ev.target.value) })} />
              </label>
              <label className="text-xs font-medium">{ur ? 'سیلز مین' : 'Salesman'}
                <input className={field} value={profile.salesman ?? ''} onChange={(ev) => setProfile({ ...profile, salesman: ev.target.value })} />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={!!profile.installmentEnabled} onChange={(ev) => setProfile({ ...profile, installmentEnabled: ev.target.checked })} className="w-4 h-4 accent-primary" />
              {ur ? 'قسط' : 'Installment'}
            </label>
            {profile.installmentEnabled && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {(['monthly', 'weekly', 'daily'] as const).map((freq) => (
                    <button key={freq} type="button" onClick={() => setProfile({ ...profile, installmentFrequency: freq })} className={`rounded-xl border py-2 text-xs font-bold cursor-pointer ${profile.installmentFrequency === freq ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>
                      {freq === 'monthly' ? (ur ? 'ماہانہ' : 'Monthly') : freq === 'weekly' ? (ur ? 'ہفتہ وار' : 'Weekly') : (ur ? 'روزانہ' : 'Daily')}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium">{ur ? 'قسط رقم' : 'Installment amount'}
                    <input className={field} type="number" min="0" step="0.01" value={profile.installmentAmount ?? ''} onChange={(ev) => setProfile({ ...profile, installmentAmount: ev.target.value === '' ? undefined : Number(ev.target.value) })} />
                  </label>
                  <label className="text-xs font-medium">{ur ? 'باقی اقساط' : 'Remaining installments'}
                    <input className={field} type="number" min="0" step="1" value={profile.installmentRemaining ?? ''} onChange={(ev) => setProfile({ ...profile, installmentRemaining: ev.target.value === '' ? undefined : Number(ev.target.value) })} />
                  </label>
                </div>
                <label className="text-xs font-medium">{ur ? 'شروع تاریخ' : 'Start date'}
                  <input className={field} type="date" value={profile.installmentStart ?? ''} onChange={(ev) => setProfile({ ...profile, installmentStart: ev.target.value })} />
                </label>
              </>
            )}
            <button type="submit" className="rounded-xl bg-primary text-white py-3 text-sm font-bold cursor-pointer">{ur ? 'محفوظ کریں' : 'Save profile'}</button>
            <button type="button" onClick={removeCustomer} className="rounded-xl border border-destructive/40 text-destructive py-3 text-sm font-bold cursor-pointer">{ur ? 'کسٹمر حذف کریں' : 'Delete customer'}</button>
          </form>
        </div>,
        document.body,
      )}

      {reminderOpen && (
        <ReminderModal
          customerName={customer.name}
          customerPhone={customer.phone}
          balance={balance}
          settings={settings}
          onClose={() => setReminderOpen(false)}
        />
      )}
    </section>
  )
}
