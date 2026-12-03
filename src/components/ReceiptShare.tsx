import { useEffect, useState, type RefObject } from 'react'
import type { Bill, Settings } from '../types'

export default function ReceiptShare({ paper, bill, settings }: {
  paper: RefObject<HTMLDivElement | null>
  bill: Bill
  settings: Settings
}) {
  const ur = settings.language === 'ur'
  const [result, setResult] = useState<{ file: File | null; bill: Bill; settings: Settings } | null>(null)
  const [manual, setManual] = useState(false)
  const [sharing, setSharing] = useState(false)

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
  const share = async () => {
    if (file && navigator.share && navigator.canShare?.({ files: [file] })) {
      setSharing(true)
      try {
        await navigator.share({ files: [file], title: `Invoice #${bill.no}` })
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
  return <div>
    <button type="button" disabled={!ready || sharing} onClick={() => void share()}
      className="w-full py-3 rounded-xl border border-primary text-primary font-semibold disabled:opacity-50">
      {ur ? 'واٹس ایپ پر شیئر کریں' : 'Share to WhatsApp'}
    </button>
    {manual && ready && <div className="mt-2 text-sm" role="status">
      <p>{file
        ? (ur ? 'تصویر محفوظ کریں، پھر واٹس ایپ چیٹ میں منسلک کریں۔' : 'Save the invoice image, then attach it in your WhatsApp chat.')
        : (ur ? 'تصویر تیار نہیں ہو سکی۔ رسید بطور متن بھیجیں۔' : 'The image could not be prepared. You can share the receipt as text.')}</p>
      <div className="flex gap-4 mt-2 font-semibold text-primary">
        {file && <button type="button" onClick={download}>{ur ? 'تصویر محفوظ کریں' : 'Save invoice image'}</button>}
        <a href={'https://wa.me/?text=' + encodeURIComponent(file ? `Invoice #${bill.no}` : paper.current?.innerText ?? '')}
          target="_blank" rel="noopener noreferrer">{ur ? 'واٹس ایپ کھولیں' : 'Open WhatsApp'}</a>
      </div>
    </div>}
  </div>
}
