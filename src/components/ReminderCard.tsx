import type { Settings } from '../types'
import { balanceLabel } from '../lib/records'

// Payment-reminder card rendered to an image and shared on WhatsApp.
// Layout mirrors the client's existing reminder text.
export default function ReminderCard({
  customerName,
  balance,
  date,
  settings,
}: {
  customerName: string
  balance: number
  date: Date
  settings: Settings
}) {
  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const japanHeading = /^japan(?:\s*mobiles?(?:\s*&\s*accessories)?)?$/i.test(shop.trim())
  const num = (n: number) => n.toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const dateStr = [date.getDate(), date.getMonth() + 1, date.getFullYear()].join('/')
  const bankLine = [settings.bankName, settings.bankIban].filter(Boolean).join(' ')
  const owes = balance > 0 // customer owes the shop
  const advance = balance < 0 // shop owes the customer (advance / overpaid)

  return (
    <div
      dir="ltr"
      className="w-[340px] rounded-2xl overflow-hidden text-center"
      style={{ background: '#ffffff', boxShadow: '0 8px 30px rgba(0,0,0,0.18)' }}
    >
      <div
        className="px-5 py-4 text-white"
        style={{ background: 'linear-gradient(135deg, #17807d 0%, #0f5f5d 100%)' }}
      >
        {settings.receiptShowLogo && settings.shopLogo && (
          <img src={settings.shopLogo} alt="" className="mx-auto mb-2 max-h-12 object-contain" />
        )}
        <div className="font-extrabold text-lg tracking-tight">
          {japanHeading ? 'Japan' : shop}
        </div>
        {japanHeading && <div className="text-xs text-teal-100">Mobiles &amp; Accessories</div>}
      </div>

      <div className="px-5 py-5">
        <div className="text-xl font-extrabold text-gray-900">{owes ? 'A Friendly Reminder' : 'Account Statement'}</div>
        <div className="mt-1 text-sm font-semibold text-gray-600">
          {owes ? 'Please send Your Payment Today' : advance ? 'You have credit with us' : 'Your account is clear'}
        </div>
        <div className="mt-0.5 text-xs text-gray-400">Thanks</div>

        <div className="mt-4 rounded-xl bg-teal-50 border border-teal-100 px-4 py-3">
          <div className="text-xs font-bold text-teal-700 uppercase tracking-wide">Customer</div>
          <div className="text-lg font-extrabold text-gray-900">{customerName}</div>
        </div>

        <div className="mt-3">
          <div className="text-xs font-bold text-gray-500 uppercase tracking-wide">{balanceLabel(balance)}</div>
          <div className="text-3xl font-extrabold" style={{ color: owes ? '#b91c1c' : advance ? '#0f766e' : '#111827' }}>
            {advance ? '− ' : ''}Rs {num(Math.abs(balance))}
          </div>
        </div>

        <div className="mt-4 text-xs text-gray-500 space-y-1">
          <div>Date: {dateStr}</div>
          <div>Sent By {shop}</div>
          {bankLine && <div>Bank Account: {bankLine}</div>}
          {settings.bankTitle && <div>Account Title: {settings.bankTitle}</div>}
        </div>
      </div>

      <div className="px-5 pb-4">
        <div className="border-t border-dashed border-gray-200 pt-3 text-[10px] text-gray-400">
          {settings.footer || 'Thank you!'}
        </div>
      </div>
    </div>
  )
}
