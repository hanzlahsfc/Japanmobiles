import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Settings } from '../types'
import ReminderCard from './ReminderCard'
import { useBackButton } from '../lib/useBackButton'

const SALUTATIONS = ['Dear Brother', 'Dear Sister', 'Dear Uncle', 'Dear Aunty'] as const
type Salutation = typeof SALUTATIONS[number]

// Payment reminder: show the card picture and send the bank details as a text
// message through the phone's Messages (SMS) app to any contact.
export default function ReminderModal({
  customerName,
  customerPhone,
  balance,
  settings,
  onClose,
}: {
  customerName: string
  customerPhone?: string
  balance: number
  settings: Settings
  onClose: () => void
}) {
  const ur = settings.language === 'ur'
  const [today] = useState(() => new Date())
  const [salutation, setSalutation] = useState<Salutation>('Dear Brother')
  const [displayName, setDisplayName] = useState(customerName)
  const [phone, setPhone] = useState(customerPhone ?? '')
  const owes = balance > 0
  useBackButton(true, onClose)

  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const amount = Math.abs(balance).toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const dateStr = [today.getDate(), today.getMonth() + 1, today.getFullYear()].join('/')
  const lines = ['Friendly Reminder', `From ${shop}`, `${salutation} ${displayName.trim() || 'Customer'},`]
  if (owes) lines.push(`Payable Amount: Rs ${amount}`, 'Please send your payment today. Thanks.')
  else if (balance === 0) lines.push('No payment is due. Thank you!')
  else lines.push(`Advance: Rs ${amount}`, 'No payment is due. Thank you!')
  lines.push(`Date: ${dateStr}`)
  if (settings.bankName) lines.push(`Bank Name : ${settings.bankName}`)
  if (settings.bankIban) lines.push(`Bank Account : ${settings.bankIban}`)
  if (settings.bankTitle) lines.push(`Account Title: ${settings.bankTitle}`)
  const bankLines: string[] = []
  if (settings.bankName) bankLines.push(`Bank Name : ${settings.bankName}`)
  if (settings.bankIban) bankLines.push(`Bank Account : ${settings.bankIban}`)
  if (settings.bankTitle) bankLines.push(`Account Title: ${settings.bankTitle}`)
  const reminderText = bankLines.length ? bankLines.join('\n') : lines.join('\n')
  const smsDigits = phone.replace(/[^\d+]/g, '')
  const smsHref = `sms:${smsDigits}?body=${encodeURIComponent(reminderText)}`

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-card w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
        <div className="mx-auto w-full max-w-[340px]">
          <ReminderCard
            customerName={displayName.trim() || 'Customer'}
            balance={balance}
            date={today}
            settings={settings}
            salutation={salutation}
          />
        </div>

        {!owes && (
          <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-900">
            {ur ? 'اس گاہک کا کوئی بقایا نہیں ہے۔' : `This customer has ${balance === 0 ? 'no pending balance' : 'an advance balance'}.`}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <label className="text-xs font-medium">
            {ur ? 'کسٹمر کا نام' : 'Customer name'}
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm"
            />
          </label>
          <label className="text-xs font-medium">
            {ur ? 'موبائل نمبر' : 'Mobile number'}
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="03xx-xxxxxxx"
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm"
            />
          </label>
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          {ur ? 'نمبر لکھیں تو میسج سیدھا اسی نمبر پر کھلے گا؛ خالی چھوڑیں تو میسجز میں اپنی مرضی کا رابطہ چنیں۔' : 'Enter the number to open that contact in Messages, or leave it blank to pick any contact.'}
        </p>

        <div className="mt-3">
          <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            {ur ? 'سلام' : 'Greeting'}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {SALUTATIONS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={salutation === s}
                onClick={() => setSalutation(s)}
                className={`rounded-xl border px-1 py-2 text-xs font-bold cursor-pointer ${
                  salutation === s ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 mt-4">
          <a
            href={smsHref}
            className="w-full py-3.5 rounded-xl bg-primary text-white font-semibold text-center cursor-pointer"
          >
            {ur ? 'میسجز پر ٹیکسٹ بھیجیں' : 'Send Reminder As Text'}
          </a>
        </div>
      </div>
    </div>,
    document.body,
  )
}
