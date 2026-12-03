import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { useLang } from '../useLang'
import type { Product } from '../types'
import type { Lang, TKey } from '../i18n'
import ItemModal, { type ItemForm } from '../components/ItemModal'
import { renderBarcode, randomBarcode } from '../lib/labels'
import { printTag } from '../lib/labelpos'
import { anyPrinterConnected } from '../lib/printer'
import { renderTag } from '../lib/tag'
import { unitLabel, emojiOf } from '../lib/bill'

const PAGE_SIZE = 24

const BarcodeSvg = memo(function BarcodeSvg({ value, height = 36 }: { value: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    if (ref.current && value) renderBarcode(ref.current, value)
  }, [value])
  return <svg ref={ref} height={height} className="max-w-full" />
})

const ProductRow = memo(function ProductRow({
  product,
  checked,
  lang,
  t,
  onToggle,
  onEdit,
  onDelete,
}: {
  product: Product
  checked: boolean
  lang: Lang
  t: (k: TKey) => string
  onToggle: (id: string) => void
  onEdit: (p: Product) => void
  onDelete: (p: Product) => void
}) {
  const emoji = emojiOf(product.name)
  const cleanName = emoji ? product.name.replace(emoji, '').trim() : product.name

  return (
    <li className="bg-card border border-border rounded-2xl p-3 flex items-center gap-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={() => onToggle(product.id)}
        aria-label={`Select ${product.name}`}
      />
      <div className="flex-1 min-w-0">
        <div className="font-medium text-sm truncate">
          {emoji && <span className="text-base me-1">{emoji}</span>}
          {cleanName}
        </div>
        <div className="text-xs text-muted-foreground">
          Rs {product.price}/{unitLabel(product.unit, lang)}
          {product.barcode ? ` · ${product.barcode}` : ` · ${t('noBarcode')}`}
        </div>
        {product.barcode && (
          <div className="mt-1 opacity-80"><BarcodeSvg value={product.barcode} height={28} /></div>
        )}
      </div>
      <button
        type="button"
        onClick={() => onEdit(product)}
        className="px-3 py-2 rounded-lg bg-muted text-primary text-xs font-semibold cursor-pointer"
      >
        {t('edit')}
      </button>
      <button
        type="button"
        onClick={() => onDelete(product)}
        className="px-3 py-2 rounded-lg text-destructive text-xs font-semibold cursor-pointer"
      >
        {t('delete')}
      </button>
    </li>
  )
})

export default function Products() {
  const { t, lang } = useLang()
  const products = useStore((s) => s.products)
  const settings = useStore((s) => s.settings)
  const updateSettings = useStore((s) => s.updateSettings)
  const addProduct = useStore((s) => s.addProduct)
  const updateProduct = useStore((s) => s.updateProduct)
  const deleteProduct = useStore((s) => s.deleteProduct)
  const logBarcodes = useStore((s) => s.logBarcodes)
  const labelSize = settings.labelSize

  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [edit, setEdit] = useState<Product | 'new' | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [printing, setPrinting] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [browserPrintItems, setBrowserPrintItems] = useState<string[]>([])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return products
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.barcode.includes(q))
  }, [products, query])

  const visibleProducts = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount])
  const remainingCount = Math.max(0, filtered.length - visibleProducts.length)

  useEffect(() => {
    if (browserPrintItems.length === 0) return
    const onAfterPrint = () => {
      document.body.classList.remove('label-print')
      setBrowserPrintItems([])
      setPrinting(false)
    }
    window.addEventListener('afterprint', onAfterPrint)
    const timer = setTimeout(() => {
      document.body.classList.add('label-print')
      window.print()
      // Fallback cleanup in case afterprint doesn't fire in some browsers
      setTimeout(() => {
        document.body.classList.remove('label-print')
        setPrinting(false)
      }, 300)
    }, 80)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('afterprint', onAfterPrint)
      document.body.classList.remove('label-print')
    }
  }, [browserPrintItems])

  const onSubmit = (f: ItemForm) => {
    if (edit === 'new') {
      addProduct({ name: f.name, barcode: f.barcode, price: f.price, unit: f.unit })
    } else if (edit) {
      updateProduct(edit.id, { name: f.name, barcode: f.barcode, price: f.price, unit: f.unit })
    }
    setEdit(null)
  }

  const toggle = useCallback((id: string) => {
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }, [])

  const handleDelete = useCallback(
    (p: Product) => {
      if (!confirm(`${t('delete')} "${p.name}"?`)) return
      deleteProduct(p.id)
      setSelected((s) => {
        if (!s.has(p.id)) return s
        const n = new Set(s)
        n.delete(p.id)
        return n
      })
    },
    [deleteProduct, t],
  )

  const printLabels = async () => {
    if (printing) return
    setStatusMsg(null)
    const targetIds = selected.size ? selected : new Set(filtered.map((p) => p.id))
    const items = products.filter((p) => targetIds.has(p.id) && p.barcode.trim())
    if (items.length === 0) {
      setStatusMsg({ kind: 'err', text: 'No selected products have a barcode to print. Edit an item to add or generate a barcode.' })
      return
    }

    setPrinting(true)
    const logEntries = items.map((p) => ({
      name: p.name,
      barcode: p.barcode.trim(),
      price: p.price,
      unit: p.unit,
      qty: 1,
    }))
    if (settings.labelOutput?.startsWith('speedx-') || (settings.labelOutput !== 'driver' && anyPrinterConnected())) {
      const failures: string[] = []
      const printedEntries = []
      for (const [index, p] of items.entries()) {
        try {
          await printTag(renderTag(p, settings), settings.labelOutput)
          printedEntries.push(logEntries[index])
        } catch (err) {
          failures.push(`${p.name}: ${err instanceof Error ? err.message : String(err)}`)
          if (settings.labelOutput?.startsWith('speedx-')) break
        }
      }
      setPrinting(false)
      setSelected(new Set())
      const printedCount = printedEntries.length
      if (printedCount > 0) logBarcodes(printedEntries)
      if (failures.length > 0) {
        setStatusMsg({
          kind: 'err',
          text: `Printed ${printedCount}/${items.length} labels. Errors: ${failures.slice(0, 2).join('; ')}`,
        })
      } else {
        setStatusMsg({ kind: 'ok', text: `Sent ${printedCount} label${printedCount === 1 ? '' : 's'} to thermal printer.` })
      }
      return
    }

    // Fallback to browser print sheet (#label-print in index.css) when no direct USB/BT printer is connected
    try {
      setBrowserPrintItems(items.map(p => renderTag(p, settings).toDataURL()))
    } catch (error) {
      setStatusMsg({ kind: 'err', text: String(error) })
      setPrinting(false)
      return
    }
    logBarcodes(logEntries)
    setSelected(new Set())
  }

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p) => selected.has(p.id))

  return (
    <div className="px-4 pt-3">
      <div className="flex gap-2 mb-3">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setVisibleCount(PAGE_SIZE)
          }}
          placeholder={t('search')}
          className="flex-1 border border-border rounded-xl px-3 py-3 text-sm bg-card focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <button type="button" onClick={() => setEdit('new')} className="px-4 rounded-xl bg-accent text-secondary font-semibold text-sm cursor-pointer">
          + {t('addItem')}
        </button>
      </div>

      {/* label print controls */}
      <div className="flex items-center gap-2 mb-3 text-sm">
        <label className="flex items-center gap-1.5 text-muted-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={allFilteredSelected}
            onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((p) => p.id)) : new Set())}
          />
          {t('selectAll')}
        </label>
        <select value={labelSize} onChange={(e) => updateSettings({ labelSize: e.target.value as 'small' | 'medium' })} className="border border-border rounded-lg px-2 py-1.5 text-xs bg-card" aria-label={t('labelSize')}>
          <option value="small">{t('labelSmall')}</option>
          <option value="medium">{t('labelMedium')}</option>
        </select>
        <button
          type="button"
          onClick={() => void printLabels()}
          disabled={printing || filtered.length === 0}
          className="ms-auto px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
        >
          {printing ? '…' : t('printLabels')}
        </button>
      </div>

      {statusMsg && (
        <div
          className={`mb-3 rounded-xl px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 ${
            statusMsg.kind === 'err' ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="font-bold cursor-pointer">✕</button>
        </div>
      )}

      <ul className="space-y-2">
        {visibleProducts.map((p) => (
          <ProductRow
            key={p.id}
            product={p}
            checked={selected.has(p.id)}
            lang={lang}
            t={t}
            onToggle={toggle}
            onEdit={setEdit}
            onDelete={handleDelete}
          />
        ))}
        {filtered.length === 0 && (
          <li className="text-center text-muted-foreground text-sm py-8">{t('noProducts')}</li>
        )}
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

      {edit !== null && (
        <ItemModal
          key={edit === 'new' ? 'new' : edit.id}
          open={true}
          showQty={false}
          title={edit === 'new' ? t('addItem') : t('edit')}
          initial={
            edit === 'new'
              ? { unit: 'piece', barcode: randomBarcode() }
              : { name: edit.name, unit: edit.unit, price: edit.price, barcode: edit.barcode }
          }
          onClose={() => setEdit(null)}
          onSubmit={onSubmit}
        />
      )}

      {/* Browser print target for price-tag labels (portaled to body so print CSS hides #app-root cleanly) */}
      {browserPrintItems.length > 0 &&
        createPortal(
          <div id="label-print">
            <style>{'@media print { @page { size: ' + (labelSize === 'small' ? '38mm 25mm' : '50mm 30mm') + '; margin: 0 } }'}</style>
            {browserPrintItems.map((src, i) => <img key={i} src={src} alt="" className={labelSize} />)}
          </div>,
          document.body,
        )}
    </div>
  )
}
