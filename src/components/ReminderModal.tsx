import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Settings } from '../types'
import ReminderCard from './ReminderCard'
import { balanceLabel } from '../lib/records'

const SALUTATIONS = ['Dear Brother', 'Dear Sister', 'Dear Uncle', 'Dear Aunty'] as const
type Salutation = typeof SALUTATIONS[number]

// Preview + share a payment-reminder card image (WhatsApp / save).
export default function ReminderModal({
  customerName,
  balance,
  settings,
  onClose,
}: {
  customerName: string
  balance: number
  settings: Settings
  onClose: () => void
}) {
  const ur = settings.language === 'ur'
  const cardRef = useRef<HTMLDivElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [ready, setReady] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [manual, setManual] = useState(false)
  const [today] = useState(() => new Date())
  const [salutation, setSalutation] = useState<Salutation>('Dear Brother')

  useEffect(() => {
    const node = cardRef.current
    if (!node) return
    let active = true
    async function prepare() {
      try {
        const { toBlob } = await import('html-to-image')
        await Promise.all(Array.from(node!.querySelectorAll('img'), (img) => img.decode()))
        const blob = await toBlob(node!, { pixelRatio: 2, backgroundColor: 'white' })
        if (!blob) throw new Error('empty')
        if (active) {
          setFile(new File([blob], `reminder-${customerName.replace(/\W+/g, '-')}.png`, { type: 'image/png' }))
          setReady(true)
        }
      } catch {
        if (active) setReady(true) // allow text fallback
      }
    }
    void prepare()
    return () => { active = false }
  }, [customerName, balance, settings, salutation])

  const share = async () => {
    if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
      setSharing(true)
      try {
        await navigator.share({ files: [file], title: 'Payment reminder' })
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

  const dateStr = [today.getDate(), today.getMonth() + 1, today.getFullYear()].join('/')
  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const bankLine = [settings.bankName, settings.bankIban].filter(Boolean).join(' ')
  const reminderText = [
    'Friendly Reminder',
    `${salutation}: ${customerName}`,
    `${balance > 0 ? 'Pending payment' : balanceLabel(balance)}: ${balance < 0 ? '− ' : ''}Rs ${Math.abs(balance).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`,
    `Date: ${dateStr}`,
    `Send by: ${shop}`,
    bankLine ? `Bank Account: ${bankLine}` : '',
    settings.bankTitle ? `Account Title: ${settings.bankTitle}` : '',
    'Please send your payment today. Thanks.',
  ].filter(Boolean).join('\n')

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-card w-full max-w-md rounded-t-2xl sm:rounded-2xl p-5 animate-slide-up max-h-[92dvh] overflow-y-auto">
        {/* offscreen-ish but visible: show the actual card as preview */}
        <div ref={cardRef} className="mx-auto w-fit max-w-full">
          <ReminderCard customerName={customerName} balance={balance} date={today} settings={settings} salutation={salutation} />
        </div>

        <div className="mt-4">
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
            onClick={() => void share()}
            className="w-full py-3.5 rounded-xl bg-primary text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {sharing ? '…' : ur ? 'واٹس ایپ پر بھیجیں' : 'Share to WhatsApp'}
          </button>
          {file && (
            <button type="button" onClick={download} className="w-full py-3 rounded-xl border border-border font-semibold cursor-pointer">
              {ur ? 'تصویر محفوظ کریں' : 'Save image'}
            </button>
          )}
          <a
            href={'https://wa.me/?text=' + encodeURIComponent(reminderText)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 rounded-xl border border-border font-semibold text-center"
          >
            {ur ? 'واٹس ایپ پر متن بھیجیں' : 'Send text on WhatsApp'}
          </a>
          {manual && (
            <div className="text-sm" role="status">
              <p className="text-muted-foreground">
                {ur ? 'تصویر محفوظ کر کے واٹس ایپ چیٹ میں منسلک کریں۔' : 'Save the image, then attach it in your WhatsApp chat.'}
              </p>
              <a
                href={'https://wa.me/?text=' + encodeURIComponent(reminderText)}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-primary"
              >
                {ur ? 'واٹس ایپ کھولیں' : 'Open WhatsApp'}
              </a>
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
