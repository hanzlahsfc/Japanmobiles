import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Settings } from '../types'
import ReminderCard from './ReminderCard'
import { useBackButton } from '../lib/useBackButton'

const SALUTATIONS = ['Dear Brother', 'Dear Sister', 'Dear Uncle', 'Dear Aunty'] as const
type Salutation = typeof SALUTATIONS[number]

function waPhone(raw: string) {
  let digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = '92' + digits.slice(1)
  else if (digits.length === 10 && !digits.startsWith('92')) digits = '92' + digits
  return digits
}

// Preview + share a payment-reminder card image (WhatsApp / save).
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
  const cardRef = useRef<HTMLDivElement>(null)
  const captureRef = useRef<HTMLDivElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [ready, setReady] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [manual, setManual] = useState(false)
  const [today] = useState(() => new Date())
  const [salutation, setSalutation] = useState<Salutation>('Dear Brother')
  const [displayName, setDisplayName] = useState(customerName)
  const [phone, setPhone] = useState(customerPhone ?? '')
  const owes = balance > 0
  useBackButton(true, onClose)

  useEffect(() => {
    const node = captureRef.current
    if (!node) return
    let active = true
    async function prepare() {
      try {
        const { toBlob } = await import('html-to-image')
        await Promise.all(Array.from(node!.querySelectorAll('img'), (img) => img.decode()))
        const blob = await toBlob(node!, {
          pixelRatio: 2,
          width: node!.offsetWidth,
          height: node!.offsetHeight,
          backgroundColor: '#ffffff',
          style: { margin: '0', boxShadow: 'none' },
        })
        if (!blob) throw new Error('empty')
        if (active) {
          setFile(new File([blob], `reminder-${displayName.replace(/\W+/g, '-') || 'customer'}.png`, { type: 'image/png' }))
          setReady(true)
        }
      } catch {
        if (active) setReady(true) // allow text fallback
      }
    }
    void prepare()
    return () => { active = false }
  }, [displayName, balance, settings, salutation])

  const share = async () => {
    if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
      setSharing(true)
      try {
        await navigator.share({ files: [file], text: reminderText, title: 'Payment reminder' })
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setManual(true)
      } finally {
        setSharing(false)
      }
    } else {
      setManual(true)
    }
  }

  const download = () => {
    if (!file) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = file.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }

  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const amount = Math.abs(balance).toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const dateStr = [today.getDate(), today.getMonth() + 1, today.getFullYear()].join('/')
  const lines = ['Friendly Reminder', `From ${shop}`, `${salutation} ${displayName.trim() || 'Customer'},`]
  if (owes) lines.push(`Payable Amount: Rs ${amount}`, 'Please send your payment today. Thanks.')
  else if (balance === 0) lines.push('No payment is due. Thank you!')
  else lines.push(`Advance: Rs ${amount}`, 'No payment is due. Thank you!')
  lines.push(`Date: ${dateStr}`)
  if (settings.bankName) lines.push(`Bank Name: ${settings.bankName}`)
  if (settings.bankIban) lines.push(`Bank Account: ${settings.bankIban}`)
  if (settings.bankTitle) lines.push(`Account Title: ${settings.bankTitle}`)
  // The text message (WhatsApp or Messages) carries only the shop's bank account
  // details; the full reminder is in the image card above it.
  const bankLines: string[] = []
  if (settings.bankName) bankLines.push(`Bank Name : ${settings.bankName}`)
  if (settings.bankIban) bankLines.push(`Bank Account : ${settings.bankIban}`)
  if (settings.bankTitle) bankLines.push(`Account Title: ${settings.bankTitle}`)
  const reminderText = bankLines.length ? bankLines.join('\n') : lines.join('\n')
  const digits = waPhone(phone)
  const encodedText = encodeURIComponent(reminderText)
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  // With a number we open that customer's chat; with a blank number the app's own
  // scheme opens WhatsApp directly on the phone so any contact can be picked.
  const waHref = digits
    ? `https://wa.me/${digits}?text=${encodedText}`
    : isMobile
      ? `whatsapp://send?text=${encodedText}`
      : `https://wa.me/?text=${encodedText}`
  const smsDigits = phone.replace(/[^\d+]/g, '')
  const smsHref = `sms:${smsDigits}?body=${encodedText}`

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-card w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
        <div ref={cardRef} className="mx-auto w-full max-w-[340px]">
          <ReminderCard
            customerName={displayName.trim() || 'Customer'}
            balance={balance}
            date={today}
            settings={settings}
            salutation={salutation}
          />
        </div>
        {/* Fixed 340px offscreen copy used for the shared PNG so the capture is always centered.
            The captured node itself must stay in-flow (static) inside the offscreen wrapper,
            otherwise html-to-image renders the fixed position into a blank image. */}
        <div
          aria-hidden="true"
          style={{ position: 'fixed', left: -9999, top: 0, pointerEvents: 'none' }}
        >
          <div ref={captureRef} style={{ width: 340, background: '#ffffff' }}>
            <ReminderCard
              customerName={displayName.trim() || 'Customer'}
              balance={balance}
              date={today}
              settings={settings}
              salutation={salutation}
            />
          </div>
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
            {ur ? 'واٹس ایپ نمبر' : 'WhatsApp number'}
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="03xx-xxxxxxx"
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm"
            />
          </label>
        </div>
        {!digits && (
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {ur ? 'نمبر لکھیں تو چیٹ سیدھی گاہک کی کھلے گی؛ خالی چھوڑیں تو واٹس ایپ یا میسجز میں اپنی مرضی کا رابطہ چنیں۔' : 'Enter the number to open the customer\'s chat directly, or leave it blank to pick any contact in WhatsApp or Messages.'}
          </p>
        )}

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
            href={waHref}
            className="w-full py-3.5 rounded-xl bg-primary text-white font-semibold text-center cursor-pointer"
          >
            {ur ? 'واٹس ایپ پر یاد دہانی بھیجیں' : 'Send Reminder on WhatsApp'}
          </a>
          <a
            href={smsHref}
            className="w-full py-3.5 rounded-xl border border-primary text-primary font-semibold text-center cursor-pointer"
          >
            {ur ? 'میسجز پر ٹیکسٹ بھیجیں' : 'Send Reminder As Text'}
          </a>
          <button
            type="button"
            disabled={!ready || sharing}
            onClick={() => void share()}
            className="w-full py-3 rounded-xl border border-primary text-primary font-semibold cursor-pointer disabled:opacity-50"
          >
            {sharing ? '…' : ur ? 'تصویر واٹس ایپ پر شیئر کریں' : 'Share reminder image'}
          </button>
          {file && (
            <button type="button" onClick={download} className="w-full py-3 rounded-xl border border-border font-semibold cursor-pointer">
              {ur ? 'تصویر محفوظ کریں' : 'Save image'}
            </button>
          )}
          {manual && (
            <div className="text-sm" role="status">
              <p className="text-muted-foreground">
                {ur ? 'تصویر محفوظ کر کے واٹس ایپ چیٹ میں منسلک کریں۔' : 'Save the image, then attach it in your WhatsApp chat.'}
              </p>
            </div>
          )}
          <button type="button" onClick={onClose} className="w-full py-3 rounded-xl border border-border font-semibold cursor-pointer">
            {ur ? 'بند کریں' : 'Close'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
