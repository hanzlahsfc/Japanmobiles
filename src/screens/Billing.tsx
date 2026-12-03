import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { calcAmount, useStore } from '../store'
import { useLang } from '../useLang'
import type { Bill, CartLine, Product } from '../types'
import type { Lang, TKey } from '../i18n'
import ScanModal from '../components/ScanModal'
import ItemModal, { type ItemForm } from '../components/ItemModal'
import CheckoutSheet from '../components/CheckoutSheet'
import ReceiptModal from '../components/ReceiptModal'
import { unitLabel, emojiOf } from '../lib/bill'

const CartRow = memo(function CartRow({
  line,
  lang,
  t,
  onSetQty,
  onRemove,
}: {
  line: CartLine
  lang: Lang
  t: (k: TKey) => string
  onSetQty: (key: string, qty: number) => void
  onRemove: (key: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const amount = calcAmount(line)
  const step = line.unit === 'g' ? 50 : line.unit === 'kg' ? 0.25 : 1

  const commitDraft = () => {
    if (draft === null) return
    const parsed = parseFloat(draft)
    setDraft(null)
    if (Number.isFinite(parsed) && parsed > 0) {
      onSetQty(line.key, parsed)
    }
  }

  return (
    <li className="px-3 py-2.5 flex items-center gap-2">
      <div className="flex-1 min-w-0">
        <div className="font-medium text-sm truncate">{line.name}</div>
        <div className="text-xs text-muted-foreground">
          {line.unit === 'rupees' ? unitLabel(line.unit, lang) : `Rs ${line.price}/${unitLabel(line.unit, lang)}`}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            setDraft(null)
            onSetQty(line.key, Math.round((line.qty - step) * 100) / 100)
          }}
          className="w-9 h-9 rounded-lg bg-muted font-bold cursor-pointer"
          aria-label="-"
        >
          −
        </button>
        <input
          value={draft !== null ? draft : String(line.qty)}
          inputMode="decimal"
          onFocus={() => setDraft(String(line.qty))}
          onChange={(e) => {
            const raw = e.target.value
            setDraft(raw)
            const parsed = parseFloat(raw)
            if (Number.isFinite(parsed) && parsed > 0 && !raw.endsWith('.')) {
              onSetQty(line.key, parsed)
            }
          }}
          onBlur={commitDraft}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          className="w-16 text-center border border-border rounded-lg py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          aria-label={t('qty')}
        />
        <button
          type="button"
          onClick={() => {
            setDraft(null)
            onSetQty(line.key, Math.round((line.qty + step) * 100) / 100)
          }}
          className="w-9 h-9 rounded-lg bg-muted font-bold cursor-pointer"
          aria-label="+"
        >
          +
        </button>
      </div>
      <div className="w-20 text-end font-semibold text-sm">Rs {amount.toLocaleString('en-PK')}</div>
      <button
        type="button"
        onClick={() => onRemove(line.key)}
        className="w-9 h-9 grid place-items-center text-destructive cursor-pointer"
        aria-label={t('delete')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M8 6V4h8v2m1 0-1 14H8L7 6"/></svg>
      </button>
    </li>
  )
})

const QuickAddCard = memo(function QuickAddCard({
  product,
  lang,
  onAdd,
}: {
  product: Product
  lang: Lang
  onAdd: (p: Product) => void
}) {
  const emoji = emojiOf(product.name)
  const cleanName = emoji ? product.name.replace(emoji, '').trim() : product.name
  return (
    <button
      type="button"
      onClick={() => onAdd(product)}
      className="text-start bg-card hover:bg-primary/5 border border-border rounded-2xl p-3 cursor-pointer transition-colors hover:shadow-sm"
    >
      <div className="text-[13px] font-bold leading-tight line-clamp-2">
        {emoji && <span className="text-lg me-1">{emoji}</span>}
        {cleanName}
      </div>
      <div className="mt-1.5 inline-block text-[11px] font-extrabold text-white bg-primary px-2 py-0.5 rounded-full">Rs {product.price}</div>
      <span className="text-[10px] text-muted-foreground ms-1">/{unitLabel(product.unit, lang)}</span>
    </button>
  )
})

export default function Billing() {
  const { t, lang } = useLang()
  const cart = useStore((s) => s.cart)
  const products = useStore((s) => s.products)
  const settings = useStore((s) => s.settings)
  const addToCart = useStore((s) => s.addToCart)
  const addCustomToCart = useStore((s) => s.addCustomToCart)
  const addProduct = useStore((s) => s.addProduct)
  const setQty = useStore((s) => s.setQty)
  const removeLine = useStore((s) => s.removeLine)
  const clearCart = useStore((s) => s.clearCart)
  const findByBarcode = useStore((s) => s.findByBarcode)

  const [scanOpen, setScanOpen] = useState(false)
  const [itemOpen, setItemOpen] = useState(false)
  const [pendingBarcode, setPendingBarcode] = useState('')
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [receipt, setReceipt] = useState<Bill | null>(null)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState('')
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current) }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 1600)
  }, [])

  const subtotal = useMemo(() => Math.round(cart.reduce((a, l) => a + calcAmount(l), 0) * 100) / 100, [cart])
  const totalQty = useMemo(() => Math.round(cart.reduce((a, l) => a + l.qty, 0) * 100) / 100, [cart])

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return activeProducts
      .filter((p) => p.name.toLowerCase().includes(q) || p.barcode.includes(q))
      .slice(0, 6)
  }, [query, activeProducts])

  const handleScan = useCallback(
    (code: string) => {
      const trimmed = code.trim()
      if (!trimmed) return
      const p = findByBarcode(trimmed)
      if (p) {
        addToCart(p)
        showToast(`+ ${p.name}`)
      } else {
        // unknown barcode → prompt to create product with this barcode
        setPendingBarcode(trimmed)
        setItemOpen(true)
      }
    },
    [findByBarcode, addToCart, showToast],
  )

  const closeScan = useCallback(() => setScanOpen(false), [])

  const handleQuickAdd = useCallback(
    (p: Product) => {
      addToCart(p)
      showToast(`+ ${p.name}`)
    },
    [addToCart, showToast],
  )

  const handleSearchKeyDown = (key: string) => {
    if (key === 'Escape') {
      setQuery('')
      return
    }
    if (key !== 'Enter') return
    const q = query.trim()
    if (!q) return
    const exact = findByBarcode(q)
    if (exact) {
      addToCart(exact)
      showToast(`+ ${exact.name}`)
      setQuery('')
      return
    }
    if (filtered.length === 1) {
      addToCart(filtered[0])
      showToast(`+ ${filtered[0].name}`)
      setQuery('')
    }
  }

  const handleItemSubmit = (f: ItemForm) => {
    if (pendingBarcode) {
      const p = addProduct({
        name: f.name,
        barcode: f.barcode || pendingBarcode,
        price: f.price,
        cost: f.cost,
        unit: f.unit,
      })
      addToCart(p, f.qty)
      showToast(`+ ${p.name}`)
    } else {
      addCustomToCart(f.name, f.unit, f.price, f.cost, f.qty)
      showToast(`+ ${f.name}`)
    }
    setPendingBarcode('')
    setItemOpen(false)
  }

  return (
    <div className="px-4 pt-3">
      {/* subtotal strip — pastel tiles like History */}
      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="rounded-2xl p-3 text-center border border-border" style={{ background: 'var(--color-pastel-mint)' }}>
          <div className="text-[11px] font-bold text-secondary/70">{t('subtotal')}</div>
          <div className="font-extrabold text-secondary text-sm">Rs {subtotal.toLocaleString('en-PK')}</div>
        </div>
        <div className="rounded-2xl p-3 text-center border border-border" style={{ background: 'var(--color-pastel-butter)' }}>
          <div className="text-[11px] font-bold text-secondary/70">{t('qty')}</div>
          <div className="font-extrabold text-secondary text-sm">{totalQty}</div>
        </div>
        <div className="rounded-2xl p-3 text-center border border-border" style={{ background: 'var(--color-pastel-sky)' }}>
          <div className="text-[11px] font-bold text-secondary/70">{t('total')}</div>
          <div className="font-extrabold text-secondary text-sm">Rs {subtotal.toLocaleString('en-PK')}</div>
        </div>
      </div>

      {/* big centered scan button */}
      <button
        type="button"
        onClick={() => setScanOpen(true)}
        className="w-full max-w-xs mx-auto flex items-center justify-center gap-2.5 bg-primary text-white rounded-[22px] px-6 py-4 font-extrabold text-base cursor-pointer min-h-[60px] shadow-[0_8px_24px_rgba(23,128,125,0.35)] active:scale-[0.97] transition-transform mb-3"
        aria-label={t('scan')}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M3 7V5a2 2 0 0 1 2-2h2m10 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2m4-4h6m-3-3v6"/></svg>
        {t('scan')}
      </button>

      {/* search row */}
      <div className="flex gap-2 mb-3">
        <div className="relative flex-1">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => handleSearchKeyDown(e.key)}
            placeholder={t('search')}
            className="w-full border border-border rounded-xl px-3 py-3.5 text-sm bg-card focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {filtered.length > 0 && (
            <div className="absolute z-30 inset-x-0 top-full mt-1 bg-card border border-border rounded-xl shadow-lg divide-y divide-border">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    addToCart(p)
                    showToast(`+ ${p.name}`)
                    setQuery('')
                  }}
                  className="w-full flex justify-between px-3 py-2.5 text-sm cursor-pointer hover:bg-muted"
                >
                  <span className="font-medium">{p.name}</span>
                  <span className="text-muted-foreground">Rs {p.price}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[1fr_330px] lg:gap-4 lg:items-start">
        <div>
          {/* cart */}
          <div className="card-ios overflow-hidden">
            {cart.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground text-sm">{t('emptyCart')}</div>
            ) : (
              <ul className="divide-y divide-border">
                {cart.map((l) => (
                  <CartRow
                    key={l.key}
                    line={l}
                    lang={lang}
                    t={t}
                    onSetQty={setQty}
                    onRemove={removeLine}
                  />
                ))}
              </ul>
            )}
          </div>

          {/* actions */}
          <div className="grid grid-cols-3 gap-2 mt-3">
            <button
              type="button"
              onClick={() => { setPendingBarcode(''); setItemOpen(true) }}
              className="py-3.5 rounded-2xl bg-primary/10 text-primary font-bold text-sm cursor-pointer"
            >
              + {t('customItem')}
            </button>
            <button
              type="button"
              onClick={clearCart}
              disabled={cart.length === 0}
              className="py-3.5 rounded-2xl bg-card border border-border font-bold text-sm cursor-pointer disabled:opacity-40"
            >
              {t('clear')}
            </button>
            <button
              type="button"
              onClick={() => setCheckoutOpen(true)}
              disabled={cart.length === 0}
              className="py-3.5 rounded-2xl bg-accent text-secondary font-extrabold text-sm cursor-pointer shadow-[0_4px_14px_rgba(23,128,125,0.35)] disabled:opacity-40"
            >
              {t('charge')} · Rs {subtotal.toLocaleString('en-PK')}
            </button>
          </div>
        </div>

        {/* quick-add grid · desktop only */}
        <div className="hidden lg:block">
          <div className="card-ios p-3">
            <div className="text-xs font-extrabold text-muted-foreground uppercase tracking-wide mb-2 px-1">{t('products')}</div>
            <div className="grid grid-cols-2 gap-2 max-h-[62vh] overflow-y-auto pe-1">
              {activeProducts.map((p) => (
                <QuickAddCard key={p.id} product={p} lang={lang} onAdd={handleQuickAdd} />
              ))}
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-24 inset-x-0 z-50 flex justify-center pointer-events-none">
          <div className="bg-secondary text-white px-5 py-2.5 rounded-full text-sm font-semibold shadow-xl animate-toast">{toast}</div>
        </div>
      )}

      <ScanModal open={scanOpen} onClose={closeScan} onScan={handleScan} />
      {itemOpen && (
        <ItemModal
          key={pendingBarcode || 'custom'}
          open={itemOpen}
          title={pendingBarcode ? `${t('addItem')} · ${t('barcode')}: ${pendingBarcode}` : t('customItem')}
          initial={pendingBarcode ? { barcode: pendingBarcode, unit: 'piece' } : undefined}
          onClose={() => { setItemOpen(false); setPendingBarcode('') }}
          onSubmit={handleItemSubmit}
        />
      )}
      {checkoutOpen && (
        <CheckoutSheet
          open={checkoutOpen}
          subtotal={subtotal}
          onClose={() => setCheckoutOpen(false)}
          onDone={(b) => { setCheckoutOpen(false); setReceipt(b) }}
        />
      )}
      <ReceiptModal bill={receipt} settings={settings} onClose={() => setReceipt(null)} />
    </div>
  )
}
