import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Settings } from '../types'
import ReminderCard from './ReminderCard'
import { useBackButton } from '../lib/useBackButton'
import { copyImageToClipboard, openWhatsApp, shareImageViaNativeApp } from '../lib/share'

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

// Payment reminder: preview the reminder card picture, send the picture with
// the bank details as caption, or send the bank details as a text message.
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
  const captureRef = useRef<HTMLDivElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [ready, setReady] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [note, setNote] = useState('')
  const [copied, setCopied] = useState(false)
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
  // The text / picture caption carries only the shop's bank account details;
  // the full reminder is in the image card.
  const bankLines: string[] = []
  if (settings.bankName) bankLines.push(`Bank Name : ${settings.bankName}`)
  if (settings.bankIban) bankLines.push(`Bank Account : ${settings.bankIban}`)
  if (settings.bankTitle) bankLines.push(`Account Title: ${settings.bankTitle}`)
  const reminderText = bankLines.length ? bankLines.join('\n') : lines.join('\n')
  const smsDigits = phone.replace(/[^\d+]/g, '')
  const smsHref = `sms:${smsDigits}?body=${encodeURIComponent(reminderText)}`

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
        if (active) setReady(true)
      }
    }
    void prepare()
    return () => { active = false }
  }, [displayName, balance, settings, salutation])

  const openWhatsAppDirect = () => {
    // Fallback when the browser cannot share files: copy the pic and open
    // WhatsApp directly with the bank text so the contact can be picked there.
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write && file) {
        void navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]).catch(() => {})
      }
    } catch { /* clipboard is optional */ }
    const digits = waPhone(phone)
    const encoded = encodeURIComponent(reminderText)
    const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    const waHref = digits
      ? `https://wa.me/${digits}?text=${encoded}`
      : isMobile
        ? `whatsapp://send?text=${encoded}`
        : `https://wa.me/?text=${encoded}`
    window.setTimeout(() => {
      if (isMobile) window.location.href = waHref
      else window.open(waHref, '_blank', 'noopener')
    }, 300)
  }

  /** Front button: copy the reminder picture, then open WhatsApp directly. */
  const sendWhatsAppPic = async () => {
    if (!file || sharing) {
      if (!file) setNote(ur ? 'تصویر تیار نہیں ہو سکی۔' : 'The reminder picture could not be prepared.')
      return
    }
    setSharing(true)
    setNote('')
    setCopied(false)
    if (await shareImageViaNativeApp(file, reminderText, waPhone(phone))) {
      setNote(ur ? 'واٹس ایپ کھل رہا ہے — تصویر بھیجنے کے لیے رابطہ چنیں۔' : 'Opening WhatsApp — pick a contact to send the reminder picture.')
      setSharing(false)
      return
    }
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: reminderText, title: 'Payment reminder' })
        setNote(ur ? 'تصویر بھیج دی گئی۔' : 'Reminder picture sent.')
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          const link = document.createElement('a')
          link.href = URL.createObjectURL(file)
          link.download = file.name
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 60000)
          setNote(ur ? 'تصویر محفوظ ہو گئی — واٹس ایپ میں منسلک کریں۔' : 'Image saved — attach it in the WhatsApp chat.')
        }
      } finally {
        setSharing(false)
      }
      return
    }
    const ok = await copyImageToClipboard(file)
    if (ok) {
      setCopied(true)
      setNote(ur
        ? 'تصویر کاپی ہو گئی — واٹس ایپ کھل رہا ہے۔ چیٹ والے خانے پر لانگ پریس کر کے پیسٹ کریں۔'
        : 'Image copied — opening WhatsApp. Long-press the chat box and tap Paste.')
    } else {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = file.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      setNote(ur ? 'تصویر محفوظ ہو گئی — واٹس ایپ میں منسلک کریں۔' : 'Image saved — attach it in the WhatsApp chat.')
    }
    await new Promise((r) => setTimeout(r, ok ? 600 : 0))
    setSharing(false)
    openWhatsApp(waPhone(phone), reminderText)
  }

  const sharePic = async () => {
    if (!file || sharing) {
      if (!file) setNote(ur ? 'تصویر تیار نہیں ہو سکی۔' : 'The reminder picture could not be prepared.')
      return
    }
    setSharing(true)
    setNote('')
    // The picture itself can only be handed to WhatsApp through the Android
    // share sheet (Web Share API with files) — links like wa.me carry text only.
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: reminderText, title: 'Payment reminder' })
        setNote(ur ? 'تصویر بھیج دی گئی۔' : 'Reminder picture sent.')
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setNote(ur ? 'شیئر نہیں ہو سکا، واٹس ایپ کھول رہے ہیں۔' : 'Could not share the pic — opening WhatsApp instead.')
          openWhatsAppDirect()
        }
      } finally {
        setSharing(false)
      }
    } else {
      setNote(ur ? 'اس براؤزر میں تصویر شیئر نہیں ہو سکتی، واٹس ایپ کھول رہے ہیں۔' : 'Pic sharing is not available in this browser — opening WhatsApp instead.')
      openWhatsAppDirect()
      setSharing(false)
    }
  }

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
        {/* Fixed 340px offscreen copy used for the shared PNG so the capture is always centered. */}
        <div aria-hidden="true" style={{ position: 'fixed', left: -9999, top: 0, pointerEvents: 'none' }}>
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
          {ur ? 'نمبر لکھیں تو واٹس ایپ یا میسجز میں سیدھا اسی کا رابطہ کھلے گا؛ خالی چھوڑیں تو اپنی مرضی کا رابطہ چنیں۔' : 'Enter the number for a direct WhatsApp or Messages contact, or leave it blank to pick any contact.'}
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
          <button
            type="button"
            disabled={!ready || sharing}
            onClick={() => void sendWhatsAppPic()}
            className="w-full py-3.5 rounded-xl text-white font-bold text-center cursor-pointer disabled:opacity-50"
            style={{ background: '#25D366' }}
          >
            {sharing ? '…' : ur ? 'واٹس ایپ پر تصویر بھیجیں' : 'Send on WhatsApp'}
          </button>
          {note && <p className="text-xs text-muted-foreground" role="status">{note}</p>}
          {copied && !sharing && (
            <p className="text-[11px] text-muted-foreground">
              {ur
                ? 'واٹس ایپ میں پیغام والے خانے پر لانگ پریس کریں اور پیسٹ دبائیں — تصویر بینک تفصیل کے ساتھ منسلک ہو جائے گی۔'
                : 'In WhatsApp, long-press the message box and tap Paste — the reminder picture attaches with the bank details.'}
            </p>
          )}
          <button
            type="button"
            disabled={!ready || sharing}
            onClick={() => void sharePic()}
            className="w-full py-3.5 rounded-xl border border-border font-semibold text-center cursor-pointer disabled:opacity-50"
          >
            {sharing ? '…' : ur ? 'دوسرے ایپس میں تصویر شیئر کریں' : 'Share reminder picture to other apps'}
          </button>
          <a
            href={smsHref}
            className="w-full py-3.5 rounded-xl border border-primary text-primary font-semibold text-center cursor-pointer"
          >
            {ur ? 'میسجز پر ٹیکسٹ بھیجیں' : 'Send Reminder As Text'}
          </a>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {ur
            ? 'واٹس ایپ والا بٹن تصویر کاپی کر کے سیدھا واٹس ایپ کھولتا ہے (چیٹ میں لانگ پریس → پیسٹ)۔ دوسرے ایپس والا بٹن شیئر شیٹ کھولتا ہے، اور ٹیکسٹ والا بٹن میسجز کھولتا ہے۔'
            : 'The WhatsApp button copies the picture and opens WhatsApp directly (long-press → Paste). The other-apps button opens the share sheet, and the text button opens Messages.'}
        </p>
      </div>
    </div>,
    document.body,
  )
}
