import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useLang } from '../useLang'
import type { Bill } from '../types'
import { formatBillDate, whatsappUrl } from '../lib/bill'
import ReceiptModal from '../components/ReceiptModal'

const PAGE_SIZE = 30

function localDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export default function History() {
  const { t } = useLang()
  const bills = useStore((s) => s.bills)
  const settings = useStore((s) => s.settings)
  const [range, setRange] = useState<'7' | '30' | 'all'>('all')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [view, setView] = useState<Bill | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const selectRange = (r: '7' | '30' | 'all') => {
    setRange(r)
    setVisibleCount(PAGE_SIZE)
    setNowMs(Date.now())
  }

  const filtered = useMemo(() => {
    if (range === 'all') return bills
    const days = parseInt(range, 10)
    const cutoff = nowMs - days * 86400000
    return bills.filter((b) => new Date(b.date).getTime() >= cutoff)
  }, [bills, range, nowMs])

  const stats = useMemo(() => {
    let revenue = 0
    let profit = 0
    for (const b of filtered) {
      revenue += b.total
      let itemsProfit = 0
      for (const it of b.items) {
        const cost = it.cost ?? it.price
        const effectiveQty =
          it.unit === 'g'
            ? it.qty / 1000
            : it.unit === 'rupees'
              ? it.price > 0
                ? it.qty / it.price
                : 0
              : it.qty
        itemsProfit += (it.price - cost) * effectiveQty
      }
      const share = b.subtotal > 0 ? b.discountAmount / b.subtotal : 0
      profit += itemsProfit * (1 - share)
    }
    return { revenue: Math.round(revenue * 100) / 100, profit, count: filtered.length }
  }, [filtered])

  // daily sales buckets in local timezone
  const { daily, maxDaily } = useMemo(() => {
    const days = range === 'all' ? 30 : parseInt(range, 10)
    const map = new Map<string, number>()
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(nowMs - i * 86400000)
      map.set(localDateKey(d), 0)
    }
    for (const b of filtered) {
      const k = localDateKey(new Date(b.date))
      if (map.has(k)) map.set(k, (map.get(k) ?? 0) + b.total)
    }
    const list = [...map.entries()].map(([date, total]) => ({ date, total }))
    const max = Math.max(...list.map((d) => d.total), 1)
    return { daily: list, maxDaily: max }
  }, [filtered, range, nowMs])

  // top items by revenue
  const topItems = useMemo(() => {
    const m = new Map<string, { qty: number; revenue: number }>()
    for (const b of filtered) {
      for (const it of b.items) {
        const e = m.get(it.name) ?? { qty: 0, revenue: 0 }
        e.qty += it.unit === 'g' ? it.qty / 1000 : it.unit === 'rupees' ? 1 : it.qty
        e.revenue += it.amount
        m.set(it.name, e)
      }
    }
    return [...m.entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 5)
  }, [filtered])

  // payment method split + pending credit in a single pass
  const { paySplit, pendingCredit } = useMemo(() => {
    const m: Record<string, { total: number; count: number }> = {}
    let credit = 0
    for (const b of filtered) {
      const e = m[b.payMethod] ?? { total: 0, count: 0 }
      e.total += b.total
      e.count += 1
      m[b.payMethod] = e
      if (b.payMethod === 'credit') credit += b.total
    }
    return { paySplit: m, pendingCredit: Math.round(credit * 100) / 100 }
  }, [filtered])

  const visibleBills = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])
  const remainingCount = Math.max(0, filtered.length - visibleBills.length)

  return (
    <div className="px-4 pt-3">
      <div className="grid grid-cols-3 gap-2 mb-3">
        {(['7', '30', 'all'] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => selectRange(r)}
            className={`py-2.5 rounded-2xl text-sm font-bold cursor-pointer transition-all ${
              range === r ? 'bg-secondary text-white shadow-md' : 'bg-card border border-border text-muted-foreground'
            }`}
          >
            {r === '7' ? t('last7') : r === '30' ? t('last30') : t('allTime')}
          </button>
        ))}
      </div>

      {/* stat cards — pastel tiles */}
      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="rounded-2xl p-3 text-center border border-border" style={{ background: 'var(--color-pastel-mint)' }}>
          <div className="text-[11px] font-bold text-secondary/70">{t('revenue')}</div>
          <div className="font-extrabold text-secondary text-sm">Rs {stats.revenue.toLocaleString('en-PK')}</div>
        </div>
        <div className="rounded-2xl p-3 text-center border border-border" style={{ background: 'var(--color-pastel-butter)' }}>
          <div className="text-[11px] font-bold text-secondary/70">{t('profit')}</div>
          <div className="font-extrabold text-secondary text-sm">Rs {Math.round(stats.profit).toLocaleString('en-PK')}</div>
        </div>
        <div className="rounded-2xl p-3 text-center border border-border" style={{ background: 'var(--color-pastel-sky)' }}>
          <div className="text-[11px] font-bold text-secondary/70">{t('bills')}</div>
          <div className="font-extrabold text-secondary text-sm">{stats.count}</div>
        </div>
      </div>

      {/* daily sales chart */}
      <div className="card-ios p-4 mb-3">
        <h3 className="font-bold text-sm mb-3">{t('dailySales')}</h3>
        <div className="flex items-stretch gap-1 h-28">
          {daily.map((d) => (
            <div key={d.date} className="flex-1 flex flex-col items-center gap-1 min-w-0 h-full">
              <div className="flex-1 w-full flex items-end">
                <div
                  className="w-full rounded-t-lg bg-primary/80 transition-[height] duration-300"
                  style={{ height: d.total > 0 ? `${Math.max(6, (d.total / maxDaily) * 100)}%` : '3px', opacity: d.total > 0 ? 1 : 0.25 }}
                  title={`${d.date}: Rs ${d.total.toLocaleString('en-PK')}`}
                />
              </div>
              <div className="text-[9px] text-muted-foreground truncate w-full text-center shrink-0">
                {d.date.slice(5)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* top items */}
      {topItems.length > 0 && (
        <div className="card-ios p-4 mb-3">
          <h3 className="font-bold text-sm mb-2">{t('topItems')}</h3>
          {topItems.map(([name, v], i) => (
            <div key={name} className="flex items-center gap-2 py-1.5">
              <span className="w-5 h-5 rounded-lg bg-muted text-[11px] font-bold grid place-items-center text-secondary">{i + 1}</span>
              <span className="flex-1 text-sm font-medium truncate">{name}</span>
              <span className="text-xs text-muted-foreground">{Math.round(v.qty * 10) / 10} {t('qtySold')}</span>
              <span className="text-sm font-bold text-primary">Rs {Math.round(v.revenue).toLocaleString('en-PK')}</span>
            </div>
          ))}
        </div>
      )}

      {/* payment split + pending credit */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-2 mb-4">
        <div className="card-ios p-4">
          <h3 className="font-bold text-sm mb-2">{t('paymentSplit')}</h3>
          {(['cash', 'qr', 'credit'] as const).map((m, i) => {
            const e = paySplit[m] ?? { total: 0, count: 0 }
            const colors = ['#17807d', '#8a8f3a', '#7a6fd0']
            return (
              <div key={m} className="flex items-center gap-3 py-2 border-b border-border/60 last:border-0">
                <span className="w-3 h-3 rounded-full shrink-0 ring-2 ring-white" style={{ background: colors[i] }} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold leading-tight">{m === 'cash' ? t('payCash') : m === 'qr' ? t('payQr') : t('payCredit')}</div>
                  <div className="text-[11px] text-muted-foreground">{e.count} {t('bills')}</div>
                </div>
                <div className="text-sm font-extrabold text-secondary whitespace-nowrap">Rs {Math.round(e.total).toLocaleString('en-PK')}</div>
              </div>
            )
          })}
        </div>
        <div className="rounded-2xl p-4 border border-border flex flex-col justify-center" style={{ background: 'var(--color-pastel-lavender)' }}>
          <div className="text-[11px] font-bold text-secondary/70">{t('pendingCredit')}</div>
          <div className="font-extrabold text-secondary text-2xl whitespace-nowrap">Rs {pendingCredit.toLocaleString('en-PK')}</div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground mb-3">{t('profitHint')}</p>

      {/* bill list (paginated for performance) */}
      <ul className="space-y-2">
        {visibleBills.map((b) => (
          <li key={b.id} className="card-ios p-3">
            <button type="button" onClick={() => setView(b)} className="w-full text-start cursor-pointer">
              <div className="flex justify-between items-center">
                <span className="font-bold text-sm">{t('billNo')} {b.no}</span>
                <span className="font-extrabold text-primary">Rs {b.total.toLocaleString('en-PK')}</span>
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">
                {formatBillDate(b.date)} · {b.items.length} {t('itemsSold')} ·{' '}
                {b.payMethod === 'cash' ? t('payCash') : b.payMethod === 'qr' ? t('payQr') : t('payCredit')}
                {b.customer ? ` · ${b.customer}` : ''}
              </div>
            </button>
            <div className="flex gap-2 mt-2">
              <button
                type="button"
                onClick={() => window.open(whatsappUrl(b, settings), '_blank', 'noopener,noreferrer')}
                className="flex-1 py-2 rounded-xl bg-[#25D366]/10 text-[#128C4B] text-xs font-bold cursor-pointer"
              >
                {t('whatsapp')}
              </button>
            </div>
          </li>
        ))}
        {filtered.length === 0 && <li className="text-center text-muted-foreground text-sm py-10">{t('noBills')}</li>}
      </ul>

      {remainingCount > 0 && (
        <button
          type="button"
          onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
          className="w-full mt-3 py-3 rounded-2xl bg-card border border-border text-sm font-bold text-primary cursor-pointer"
        >
          {t('loadMore')} ({remainingCount})
        </button>
      )}

      <ReceiptModal bill={view} settings={settings} onClose={() => setView(null)} closeLabel={t('dismiss')} />
    </div>
  )
}
