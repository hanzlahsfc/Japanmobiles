import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Bill, Settings } from '../types'
import { useLang } from '../useLang'

export default function PurchaseReceipt({
  bill,
  settings,
  onClose,
  onCreateLabel,
}: {
  bill: Bill | null
  settings: Settings
  onClose: () => void
  onCreateLabel?: () => void
}) {
  const { lang } = useLang()
  const ur = lang === 'ur'
  const [printed, setPrinted] = useState(false)

  useEffect(() => {
    if (!printed) return
    const onAfterPrint = () => setPrinted(false)
    const timer = window.setTimeout(() => window.print(), 80)
    window.addEventListener('afterprint', onAfterPrint)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', onAfterPrint)
    }
  }, [printed])

  if (!bill) return null
  const rec = bill.record ?? bill.items[0]?.record
  const purchase = rec?.type === 'purchase' ? rec.purchase : null
  if (!purchase) return null

  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const japanHeading = /^japan(?: mobiles?(?:\s*&\s*accessories)?)?$/i.test(shop.trim())
  const shopAddress = settings.address?.trim() || (japanHeading ? 'Sarafa Bazar, Near HBL Bank, Kachehry Road, Mandi Bahauddin.' : '')
  const qty = Math.max(1, purchase.purchaseQty ?? 1)
  const rate = purchase.purchasePrice ?? purchase.price
  const amount = Math.round(rate * qty * 100) / 100
  const date = purchase.purchaseDate
    ? new Date(purchase.purchaseDate + 'T00:00:00').toLocaleDateString('en-GB')
    : new Date(purchase.at).toLocaleDateString('en-GB')
  const num = (n: number) => n.toLocaleString('en-PK', { maximumFractionDigits: 2 })

  const paper = (
    <article className="invoice-paper" dir={ur ? 'rtl' : 'ltr'}>
      <header>
        {settings.receiptShowLogo && settings.shopLogo && <img src={settings.shopLogo} alt="" />}
        <strong className={japanHeading ? 'invoice-japan' : undefined}>{japanHeading ? 'Japan' : shop}</strong>
        {japanHeading && <div>Mobiles &amp; Accessories</div>}
        {shopAddress && <div>{shopAddress}</div>}
        {settings.phone && <div>{ur ? 'فون' : 'Phone'}: {settings.phone}</div>}
        <h2>{ur ? 'خریداری رسید' : 'PURCHASE RECEIPT'}</h2>
      </header>
      <div className="invoice-pair">
        <span>{ur ? 'تاریخ' : 'Purchase Date'}: {date}</span>
        <b>{ur ? 'رسید نمبر' : 'Receipt #'} {purchase.receiptNo ?? '-'}</b>
      </div>
      <div>{ur ? 'ڈیلر' : 'Dealer'}: {purchase.dealer || '-'}</div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>{ur ? 'تفصیل' : 'Item Details'}</th>
            <th>{ur ? 'تعداد' : 'Qty'}</th>
            <th>{ur ? 'ریٹ' : 'Rate'}</th>
            <th>{ur ? 'رقم' : 'Amount'}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>1</td>
            <td>{purchase.name}</td>
            <td>{num(qty)}</td>
            <td>{num(rate)}</td>
            <td>{num(amount)}</td>
          </tr>
        </tbody>
      </table>
      <div className="invoice-totals">
        <div><span>{ur ? 'کل تعداد' : 'Total Quantity'}</span><b>{num(qty)}</b></div>
        <div className="invoice-total-strong"><span>{ur ? 'کل رقم' : 'Total Amount'}</span><b>{num(amount)}</b></div>
        <div><span>{ur ? 'فروخت قیمت' : 'Selling Price'}</span><b>{num(purchase.price)}</b></div>
        {purchase.barcode && <div><span>{ur ? 'بارکوڈ' : 'Barcode'}</span><b>{purchase.barcode}</b></div>}
      </div>
      <footer>
        {settings.footer || (ur ? 'شکریہ' : 'THANK YOU')}
        <small className="invoice-credit" lang="en" dir="ltr">Designed by cemzlah.com</small>
      </footer>
    </article>
  )

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-card w-full max-w-lg rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
        <div>{paper}</div>
        <div className="grid gap-3 mt-4">
          {onCreateLabel && (
            <button
              type="button"
              onClick={onCreateLabel}
              className="py-3.5 rounded-xl border border-primary text-primary font-semibold cursor-pointer"
            >
              {ur ? 'لیبل بنائیں' : 'Create label'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrinted(true)}
            className="py-3.5 rounded-xl bg-primary text-white font-semibold cursor-pointer"
          >
            {ur ? 'رسید پرنٹ کریں' : 'Print receipt'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3.5 rounded-xl border border-border font-semibold cursor-pointer"
          >
            {ur ? 'بند کریں' : 'Done'}
          </button>
        </div>
      </div>
      {printed && createPortal(<div id="receipt-print">{paper}</div>, document.body)}
    </div>
  )
}
