import { useEffect, useState, type RefObject } from 'react'
import type { Bill, Settings } from '../types'
import { unitLabel } from '../lib/bill'
import { copyImageToClipboard, openWhatsApp, shareImageViaNativeApp } from '../lib/share'

function waPhone(raw: string) {
  let digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = '92' + digits.slice(1)
  else if (digits.length === 10 && !digits.startsWith('92')) digits = '92' + digits
  return digits
}

export function invoiceText(bill: Bill, settings: Settings) {
  const num = (n: number) => n.toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const dateStr = new Date(bill.date).toLocaleDateString('en-GB')
  const pay = bill.payMethod === 'cash' ? 'Cash' : bill.payMethod === 'qr' ? 'Bank / QR' : 'Credit'
  const lines: string[] = [`*${shop}*`, `Sales Invoice #${bill.no}`, `Date: ${dateStr}`]
  if (bill.customer) lines.push(`Customer: ${bill.customer}`)
  lines.push('', '*Items:*')
  bill.items.forEach((item, i) => {
    const disc = Number((item as { discount?: number }).discount) || 0
    const qty = `${num(item.qty)}${item.unit !== 'piece' ? ' ' + unitLabel(item.unit, settings.language) : ''}`
    lines.push(`${i + 1}. ${item.name}`)
    lines.push(`   ${qty} x Rs ${num(item.price)} = Rs ${num(item.amount)}${disc > 0 ? ` (Dis. Rs ${num(disc)})` : ''}`)
  })
  const totalDiscount = Math.round((bill.items.reduce((sum, item) => sum + (Number((item as { discount?: number }).discount) || 0), 0) + (bill.discountAmount || 0)) * 100) / 100
  lines.push('')
  lines.push(`Total Qty: ${num(bill.items.reduce((sum, item) => sum + item.qty, 0))}`)
  if (totalDiscount > 0) lines.push(`Discount: Rs ${num(totalDiscount)}`)
  lines.push(`*Total Amount: Rs ${num(bill.total)}*`)
  lines.push(`Payment: ${pay}`)
  const remarks = bill.invoice?.remarks?.trim()
  if (remarks) lines.push(`Remarks: ${remarks}`)
  if (settings.reminderPhones?.trim()) lines.push(`Contact: ${settings.reminderPhones.trim()}`)
  lines.push('', 'Thank you!')
  return lines.join('\n')
}

export default function ReceiptShare({ paper, bill, settings }: {
  paper: RefObject<HTMLDivElement | null>
  bill: Bill
  settings: Settings
}) {
  const ur = settings.language === 'ur'
  const [result, setResult] = useState<{ file: File | null; bill: Bill; settings: Settings } | null>(null)
  const [manual, setManual] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    const node = paper.current
    if (!node) return
    let active = true
    async function prepare(invoice: HTMLDivElement) {
      try {
        const { toBlob } = await import('html-to-image')
        await Promise.all(Array.from(invoice.querySelectorAll('img'), img => img.decode()))
        if (!active) return
        const blob = await toBlob(invoice, { pixelRatio: 2, backgroundColor: 'white', skipFonts: true })
        if (!blob) throw new Error('Empty invoice image')
        const file = new File([blob], `invoice-${bill.no}.png`, { type: 'image/png' })
        if (active) setResult({ file, bill, settings })
      } catch {
        if (active) setResult({ file: null, bill, settings })
      }
    }
    void prepare(node)
    return () => { active = false }
  }, [paper, bill, settings])

  const ready = result?.bill === bill && result.settings === settings
  const file = ready ? result.file : null
  const text = invoiceText(bill, settings)
  const phone = bill.customerPhone || bill.items[0]?.customerPhone || ''
  const digits = waPhone(phone)
  const waHref = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`

  const share = async () => {
    if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
      setSharing(true)
      try {
        await navigator.share({ files: [file], text, title: `Invoice #${bill.no}` })
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setManual(true)
      } finally { setSharing(false) }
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

  /** Front button: copy the invoice picture, then open WhatsApp directly. */
  const sendPicWhatsApp = async () => {
    if (!file || sharing) return
    setSharing(true)
    setManual(false)
    setCopied(false)
    setStatus(ur ? 'تصویر کاپی ہو رہی ہے…' : 'Copying invoice image…')
    if (await shareImageViaNativeApp(file, text, digits)) {
      setCopied(false)
      setStatus(ur ? 'واٹس ایپ کھل رہا ہے — تصویر کے ساتھ رابطہ چنیں۔' : 'Opening WhatsApp — pick a contact to send the invoice picture.')
      setSharing(false)
      return
    }
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text, title: `Invoice #${bill.no}` })
        setStatus(ur ? 'انوائس تصویر تیار ہے — واٹس ایپ منتخب کر کے بھیجیں۔' : 'Invoice picture ready — choose WhatsApp to send it.')
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          download()
          setManual(true)
        }
      } finally {
        setSharing(false)
      }
      return
    }
    const ok = await copyImageToClipboard(file)
    if (ok) {
      setCopied(true)
      setStatus(ur
        ? 'تصویر کاپی ہو گئی — واٹس ایپ کھل رہا ہے۔ چیٹ والے خانے پر لانگ پریس کر کے پیسٹ کریں۔'
        : 'Image copied — opening WhatsApp. Long-press the chat box and tap Paste.')
    } else {
      download()
      setManual(true)
      setStatus('')
    }
    await new Promise((r) => setTimeout(r, ok ? 600 : 0))
    setSharing(false)
    openWhatsApp(digits, text)
  }

  return <div className="grid gap-3">
    <button type="button" disabled={!ready || sharing} onClick={() => void sendPicWhatsApp()}
      className="w-full py-3 rounded-xl text-white font-bold disabled:opacity-50 cursor-pointer"
      style={{ background: '#25D366' }}>
      {sharing ? '…' : ur ? 'واٹس ایپ پر تصویر بھیجیں' : 'Send invoice image on WhatsApp'}
    </button>
    {status && <p className="text-xs font-medium text-primary" role="status">{status}</p>}
    {copied && !sharing && (
      <p className="text-[11px] text-muted-foreground">
        {ur
          ? 'واٹس ایپ چیٹ کھلنے پر پیغام والے خانے پر لانگ پریس کریں اور پیسٹ دبائیں — انوائس کی تصویر منسلک ہو جائے گی۔'
          : 'In WhatsApp, long-press the message box and tap Paste to attach the invoice image.'}
      </p>
    )}
    <a href={waHref}
      className="block w-full py-3 rounded-xl border border-primary text-primary text-center font-semibold">
      {ur ? 'واٹس ایپ پر ٹیکسٹ بھیجیں' : 'Send text on WhatsApp'}
    </a>
    {!digits && <p className="text-xs text-muted-foreground text-center">
      {ur ? 'گاہک کا واٹس ایپ نمبر انوائس میں لکھیں تاکہ سیدھا اسی کی چیٹ کھلے۔' : 'Add the customer\'s WhatsApp number on the invoice to open their chat directly.'}
    </p>}
    <button type="button" disabled={!ready || sharing} onClick={() => void share()}
      className="w-full py-3 rounded-xl border border-border font-semibold text-muted-foreground disabled:opacity-50 cursor-pointer">
      {sharing ? '…' : ur ? 'دوسرے ایپس میں شیئر کریں' : 'Share to other apps'}
    </button>
    {file && <button type="button" onClick={download}
      className="w-full py-3 rounded-xl border border-border font-semibold cursor-pointer">
      {ur ? 'تصویر محفوظ کریں' : 'Save invoice image'}
    </button>}
    {manual && <div className="text-sm" role="status">
      <p className="text-muted-foreground">{ur ? 'تصویر محفوظ کر کے واٹس ایپ چیٹ میں منسلک کریں۔' : 'Save the invoice image, then attach it in your WhatsApp chat.'}</p>
    </div>}
  </div>
}
