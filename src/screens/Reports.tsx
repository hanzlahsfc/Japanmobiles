import { useMemo, useState, type FormEvent } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import { fmt, formatBillDate } from '../lib/bill'
import { expenseEntries, isSaleBill, ledgerEntries, purchaseRecords } from '../lib/records'
import type { ExpenseKind } from '../types'

const field = 'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm'

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export default function Reports() {
  const { lang } = useLang()
  const ur = lang === 'ur'
  const bills = useStore((s) => s.bills)
  const settings = useStore((s) => s.settings)
  const addExpenseEntry = useStore((s) => s.addExpenseEntry)
  const deleteExpenseEntry = useStore((s) => s.deleteExpenseEntry)

  const [month, setMonth] = useState(() => monthKey(new Date()))
  const [kind, setKind] = useState<ExpenseKind>('shop')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [msg, setMsg] = useState('')

  const inMonth = (iso: string) => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return false
    return monthKey(d) === month
  }

  const summary = useMemo(() => {
    const saleBills = bills.filter((b) => isSaleBill(b) && inMonth(b.date))
    const monthlySale = Math.round(saleBills.reduce((sum, b) => sum + (b.total || 0), 0) * 100) / 100
    const saleCashReceived = Math.round(
      saleBills.reduce((sum, b) => {
        const received = b.invoice?.received ?? (b.payMethod === 'credit' ? 0 : b.total)
        return sum + (Number.isFinite(received) ? received : 0)
      }, 0) * 100,
    ) / 100
    const ledgerPayments = Math.round(
      ledgerEntries(bills)
        .filter(({ entry }) => entry.entryKind === 'payment' && inMonth(entry.at))
        .reduce((sum, { entry }) => sum + entry.amount, 0) * 100,
    ) / 100
    const purchaseFromLabels = Math.round(
      purchaseRecords(bills)
        .filter(({ purchase }) => inMonth(purchase.at))
        .reduce((sum, { purchase }) => {
          const qty = Math.max(1, purchase.purchaseQty ?? 1)
          return sum + ((purchase.purchasePrice ?? purchase.price) || 0) * qty
        }, 0) * 100,
    ) / 100
    const monthExpenses = expenseEntries(bills).filter(({ expense }) => inMonth(expense.at))
    const sumKind = (k: ExpenseKind) =>
      Math.round(monthExpenses.filter(({ expense }) => expense.kind === k).reduce((sum, { expense }) => sum + expense.amount, 0) * 100) / 100
    const monthlyPurchase = Math.round((purchaseFromLabels + sumKind('purchase')) * 100) / 100
    const monthlyExpenses = sumKind('shop')
    const personalExpenses = sumKind('personal')
    const cashInHand = Math.round((saleCashReceived + ledgerPayments - monthlyPurchase - monthlyExpenses - personalExpenses) * 100) / 100
    const profitLoss = Math.round((monthlySale - monthlyPurchase - monthlyExpenses) * 100) / 100
    return {
      saleBills: saleBills.length,
      monthlySale,
      monthlyPurchase,
      monthlyExpenses,
      personalExpenses,
      cashInHand,
      profitLoss,
      monthExpenses: monthExpenses.sort((a, b) => b.expense.at.localeCompare(a.expense.at)),
    }
  }, [bills, month])

  const addEntry = (ev: FormEvent) => {
    ev.preventDefault()
    const amt = Number(amount)
    if (!Number.isFinite(amt) || amt <= 0) {
      setMsg(ur ? 'درست رقم درج کریں۔' : 'Enter a valid amount.')
      return
    }
    const [y, m, d] = date.split('-').map(Number)
    const now = new Date()
    const when = new Date(y, (m || 1) - 1, d || 1, now.getHours(), now.getMinutes(), 0, 0)
    addExpenseEntry({ kind, amount: amt, note: note.trim() || undefined, at: when.toISOString() })
    setAmount(''); setNote(''); setMsg('')
  }

  const monthLabel = useMemo(() => {
    const [y, m] = month.split('-').map(Number)
    const d = new Date(y, (m || 1) - 1, 1)
    return d.toLocaleDateString('en-PK', { month: 'long', year: 'numeric' })
  }, [month])

  const cards: { label: string; value: number; tone?: 'good' | 'bad' }[] = [
    { label: ur ? 'ماہانہ سیل' : 'Monthly Sale', value: summary.monthlySale },
    { label: ur ? 'ماہانہ خریداری' : 'Monthly Purchase', value: summary.monthlyPurchase },
    { label: ur ? 'ماہانہ اخراجات' : 'Monthly Expenses', value: summary.monthlyExpenses },
    { label: ur ? 'ذاتی اخراجات' : 'Personal Expenses', value: summary.personalExpenses },
    { label: ur ? 'کیش ان ہینڈ' : 'Cash in Hand', value: summary.cashInHand },
    { label: ur ? 'نفع یا نقصان' : 'Profit or Loss', value: summary.profitLoss, tone: summary.profitLoss >= 0 ? 'good' : 'bad' },
  ]

  return (
    <section className="p-4 max-w-xl mx-auto pb-12">
      <h1 className="text-xl font-bold mb-1">{ur ? 'رپورٹس' : 'Reports'}</h1>
      <p className="text-xs text-muted-foreground mb-3">{ur ? 'مہینے کے حساب سے کاروبار کا خلاصہ' : 'Monthly business summary'}</p>

      <div className="flex items-center gap-2 mb-3">
        <button
          type="button"
          onClick={() => {
            const [y, m] = month.split('-').map(Number)
            const d = new Date(y, m - 2, 1)
            setMonth(monthKey(d))
          }}
          className="w-10 h-10 rounded-xl border border-border bg-card text-primary font-bold cursor-pointer"
          aria-label="Previous month"
        >‹</button>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value || monthKey(new Date()))}
          className="flex-1 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-semibold text-center"
        />
        <button
          type="button"
          onClick={() => {
            const [y, m] = month.split('-').map(Number)
            const d = new Date(y, m, 1)
            setMonth(monthKey(d))
          }}
          className="w-10 h-10 rounded-xl border border-border bg-card text-primary font-bold cursor-pointer"
          aria-label="Next month"
        >›</button>
      </div>
      <p className="text-center text-xs font-semibold text-muted-foreground mb-3">{monthLabel}</p>

      <div className="grid grid-cols-2 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="card-ios p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.label}</div>
            <div className={`mt-1 text-lg font-extrabold ${
              c.tone === 'good' ? 'text-positive' : c.tone === 'bad' ? 'text-destructive' : c.value < 0 ? 'text-destructive' : ''
            }`}>
              {c.value < 0 ? '− ' : ''}{fmt(Math.abs(c.value), settings.currency)}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        {ur
          ? 'کیش ان ہینڈ = سیل کی وصولی + کسٹمر ادائیگیاں − خریداری − اخراجات − ذاتی اخراجات۔ نفع/نقصان = سیل − خریداری − اخراجات۔'
          : 'Cash in Hand = sale receipts + customer payments − purchases − expenses − personal. Profit/Loss = Sale − Purchase − Expenses.'}
      </p>

      <div className="card-ios p-4 mt-4">
        <h2 className="font-bold text-sm mb-1">{ur ? 'نیا اخراج / خریداری درج کریں' : 'Add expense / purchase'}</h2>
        <form onSubmit={addEntry} className="mt-2 grid gap-3">
          <div className="grid grid-cols-3 gap-2">
            {([
              ['shop', ur ? 'دکان کا خرچ' : 'Shop expense'],
              ['personal', ur ? 'ذاتی خرچ' : 'Personal'],
              ['purchase', ur ? 'خریداری' : 'Purchase'],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`rounded-xl border py-2 text-[11px] font-bold cursor-pointer ${
                  kind === k ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium">{ur ? 'رقم' : 'Amount'} ({settings.currency})
              <input className={field} type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            </label>
            <label className="text-xs font-medium">{ur ? 'تاریخ' : 'Date'}
              <input className={field} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
          <label className="text-xs font-medium">{ur ? 'تفصیل (اختیاری)' : 'Details (optional)'}
            <input className={field} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {msg && <p className="text-xs text-destructive">{msg}</p>}
          <button type="submit" className="rounded-xl bg-primary text-white py-3 text-sm font-bold cursor-pointer">
            {ur ? 'محفوظ کریں' : 'Save'}
          </button>
        </form>
      </div>

      <div className="mt-4">
        <h2 className="font-bold text-sm mb-2">{ur ? 'اس مہینے کے اخراجات اور خریداری' : 'This month’s expenses & purchases'}</h2>
        <ul className="space-y-2">
          {summary.monthExpenses.map(({ bill, expense }) => (
            <li key={bill.id} className="card-ios p-3 flex items-center gap-3">
              <span className={`w-9 h-9 rounded-xl grid place-items-center text-xs font-extrabold shrink-0 ${
                expense.kind === 'purchase' ? 'bg-primary/10 text-primary' : expense.kind === 'personal' ? 'bg-amber-500/15 text-amber-700' : 'bg-destructive/10 text-destructive'
              }`}>
                {expense.kind === 'purchase' ? 'P' : expense.kind === 'personal' ? 'PE' : 'E'}
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm truncate">{expense.note || (expense.kind === 'shop' ? 'Shop expense' : expense.kind === 'personal' ? 'Personal expense' : 'Purchase')}</div>
                <div className="text-[11px] text-muted-foreground">
                  {expense.kind === 'shop' ? (ur ? 'دکان کا خرچ' : 'Shop expense') : expense.kind === 'personal' ? (ur ? 'ذاتی خرچ' : 'Personal expense') : (ur ? 'خریداری' : 'Purchase')} · {formatBillDate(expense.at)}
                </div>
              </div>
              <div className="text-sm font-extrabold shrink-0">{fmt(expense.amount, settings.currency)}</div>
              <button
                type="button"
                onClick={() => { if (window.confirm(ur ? 'یہ انٹری حذف کریں؟' : 'Delete this entry?')) deleteExpenseEntry(bill.id) }}
                aria-label={ur ? 'حذف کریں' : 'Delete'}
                className="shrink-0 w-8 h-8 rounded-lg border border-destructive/30 text-destructive cursor-pointer"
              >×</button>
            </li>
          ))}
          {summary.monthExpenses.length === 0 && (
            <li className="text-center text-sm text-muted-foreground py-8 card-ios">{ur ? 'اس مہینے کوئی اخراج درج نہیں۔' : 'No expenses recorded this month.'}</li>
          )}
        </ul>
      </div>
    </section>
  )
}
