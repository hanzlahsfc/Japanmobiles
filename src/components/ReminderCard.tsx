import type { Settings } from '../types'
import { balanceLabel } from '../lib/records'

// Payment-reminder card rendered to an image and shared on WhatsApp.
// Kept compact (about 340 x 400 px) so WhatsApp shows the whole card in the
// chat preview without the recipient having to tap/expand the image.
export default function ReminderCard({
  customerName,
  balance,
  date,
  settings,
  salutation = 'Dear Brother',
}: {
  customerName: string
  balance: number
  date: Date
  settings: Settings
  salutation?: string
}) {
  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const japanHeading = /^japan(?:\s*mobiles?(?:\s*&\s*accessories)?)?$/i.test(shop.trim())
  const num = (n: number) => n.toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const dateStr = [date.getDate(), date.getMonth() + 1, date.getFullYear()].join('/')
  const owes = balance > 0 // customer owes the shop
  const advance = balance < 0 // shop owes the customer (advance / overpaid)

  return (
    <div
      dir="ltr"
      className="w-full rounded-2xl overflow-hidden text-center"
      style={{ background: '#ffffff' }}
    >
      <div
        className="px-4 py-3 text-white"
        style={{ background: 'linear-gradient(135deg, #17807d 0%, #0f5f5d 100%)' }}
      >
        {settings.receiptShowLogo && settings.shopLogo && (
          <img src={settings.shopLogo} alt="" className="mx-auto mb-1.5 max-h-9 object-contain" />
        )}
        <div
          className={japanHeading ? 'text-[44px] leading-none' : 'text-xl font-extrabold leading-tight'}
          style={japanHeading ? { fontFamily: '"Oxford", Georgia, serif' } : undefined}
        >
          {japanHeading ? 'Japan' : shop}
        </div>
        {japanHeading && <div className="mt-1 text-sm tracking-[0.12em] text-teal-100">Mobiles &amp; Accessories</div>}
      </div>

      <div className="px-4 py-3">
        <div className="text-lg font-extrabold leading-tight text-gray-900">Friendly Reminder</div>
        <div className="mt-0.5 text-xs font-semibold text-gray-800">From {shop}</div>

        <div className="mt-2.5 rounded-xl bg-teal-50 border border-teal-100 px-3 py-2">
          <div className="text-[10px] font-bold text-teal-700 tracking-wide">{salutation}</div>
          <div className="text-base font-extrabold leading-tight text-gray-900">{customerName}</div>
        </div>

        <div className="mt-2">
          <div className="text-[10px] font-bold text-gray-600 uppercase tracking-wide">{owes ? 'Payable Amount (Outstanding Balance)' : advance ? 'Advance' : balanceLabel(balance)}</div>
          <div className="text-2xl font-extrabold leading-tight" style={{ color: owes ? '#b91c1c' : advance ? '#0f766e' : '#111827' }}>
            Rs {num(Math.abs(balance))}
          </div>
        </div>

        <div className="mt-2.5 text-xs font-semibold leading-snug text-black space-y-0.5">
          <div>Date: {dateStr}</div>
          <div>Send by: {shop}</div>
          {settings.bankName && <div>Bank Name: {settings.bankName}</div>}
          {settings.bankIban && <div>Bank Account: {settings.bankIban}</div>}
          {settings.bankTitle && <div>Account Title: {settings.bankTitle}</div>}
        </div>

        <div className="mt-3 border-t border-dashed border-gray-300 pt-2 text-xs font-semibold text-gray-900">
          {owes ? 'Please send your payment today. Thanks.' : 'No payment is due. Thank you!'}
        </div>
      </div>
    </div>
  )
}
