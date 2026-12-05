import type { Bill, Settings } from '../types'
import { dict, type Lang } from '../i18n'

const t = (lang: Lang) => dict[lang]

const EMOJI_RE = /\p{Extended_Pictographic}|\uFE0F|\u200D/gu

const billDateFormatter = new Intl.DateTimeFormat('en-PK', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatBillDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : billDateFormatter.format(d)
}

export function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function stripEmoji(s: string) {
  return s.replace(EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim()
}

export function emojiOf(name: string): string {
  const m = name.match(/^\s*(\p{Extended_Pictographic})/u)
  return m ? m[1] : ''
}

export function fmt(n: number, currency = 'PKR') {
  return `${currency === 'PKR' ? 'Rs' : currency} ${n.toLocaleString('en-PK', { maximumFractionDigits: 2 })}`
}

export function unitLabel(u: string, lang: Lang) {
  const d = t(lang)
  if (u === 'kg') return d.kg
  if (u === 'g') return d.g
  if (u === 'rupees') return d.rupees
  return d.piece
}

export function billText(bill: Bill, s: Settings) {
  const lang = s.language
  const d = t(lang)
  const cur = s.currency === 'PKR' ? 'Rs' : s.currency
  const line = '--------------------------------'
  const rows: string[] = []
  rows.push(s.shopName || 'Japan Mobiles')
  if (s.phone) rows.push(s.phone)
  if (s.address) rows.push(s.address)
  rows.push(line)
  rows.push(`${d.billNo} ${bill.no}   ${formatBillDate(bill.date)}`)
  if (bill.customer) rows.push(`${d.customer}: ${bill.customer}`)
  rows.push(line)
  for (const it of bill.items) {
    rows.push(stripEmoji(it.name))
    if (it.unit === 'rupees') {
      rows.push(`  ${cur} ${it.qty}   = ${cur} ${it.amount}`)
    } else {
      const qtyStr = it.unit === 'kg' || it.unit === 'g' ? `${it.qty} ${unitLabel(it.unit, lang)}` : `${it.qty}×`
      rows.push(`  ${qtyStr} @ ${cur} ${it.price}   = ${cur} ${it.amount}`)
    }
  }
  rows.push(line)
  rows.push(`${d.subtotal.padEnd(20)} ${cur} ${bill.subtotal}`)
  if (bill.discountAmount > 0) {
    const dv = bill.discountType === 'pct' ? `${bill.discountValue}%` : `${cur} ${bill.discountValue}`
    rows.push(`${(d.discount + ' ' + dv).padEnd(20)} -${cur} ${bill.discountAmount}`)
  }
  rows.push(`${d.total.padEnd(20)} ${cur} ${bill.total}`)
  rows.push(line)
  rows.push(`Paid: ${bill.payMethod === 'cash' ? d.payCash : bill.payMethod === 'qr' ? d.payQr : d.payCredit}`)
  const reminderPhones = s.reminderPhones?.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean) ?? []
  if (reminderPhones.length) {
    rows.push('Payment Reminder:')
    for (const p of reminderPhones) rows.push('  ' + p)
  }
  if (s.footer) rows.push(s.footer)
  rows.push('--- Japan Mobiles ---')
  return rows.join('\n')
}

export function billHtml(bill: Bill, s: Settings) {
  const lang = s.language
  const d = t(lang)
  const cur = escapeHtml(s.currency === 'PKR' ? 'Rs' : s.currency)
  const rows = bill.items
    .map((it) => {
      const detail =
        it.unit === 'rupees'
          ? `${cur} ${escapeHtml(String(it.qty))}`
          : `${escapeHtml(String(it.qty))} ${escapeHtml(unitLabel(it.unit, lang))} × ${cur} ${escapeHtml(String(it.price))}`
      return `<tr>
        <td>${escapeHtml(stripEmoji(it.name))}<br/><span style="font-size:10px">${detail}</span></td>
        <td style="text-align:right;white-space:nowrap">${cur} ${escapeHtml(String(it.amount))}</td>
      </tr>`
    })
    .join('')
  const dv = bill.discountType === 'pct' ? `${escapeHtml(String(bill.discountValue))}%` : `${cur} ${escapeHtml(String(bill.discountValue))}`
  const logo = s.receiptShowLogo && s.shopLogo ? `<img src="${escapeHtml(s.shopLogo)}" style="display:block;margin:0 auto;max-width:120px;max-height:60px" alt=""/>` : ''
  return `<div dir="${lang === 'ur' ? 'rtl' : 'ltr'}" style="font-family:monospace">
    ${logo}
    <div style="text-align:center;font-weight:bold;font-size:14px">${escapeHtml(s.shopName || 'Japan Mobiles')}</div>
    ${s.phone ? `<div style="text-align:center">${escapeHtml(s.phone)}</div>` : ''}
    ${s.address ? `<div style="text-align:center">${escapeHtml(s.address)}</div>` : ''}
    <hr/>
    <div>${escapeHtml(d.billNo)} ${escapeHtml(String(bill.no))} · ${escapeHtml(formatBillDate(bill.date))}</div>
    ${bill.customer ? `<div>${escapeHtml(d.customer)}: ${escapeHtml(bill.customer)}</div>` : ''}
    <table>${rows}</table>
    <hr/>
    <table>
      <tr><td>${escapeHtml(d.subtotal)}</td><td style="text-align:right">${cur} ${escapeHtml(String(bill.subtotal))}</td></tr>
      ${bill.discountAmount > 0 ? `<tr><td>${escapeHtml(d.discount)} (${dv})</td><td style="text-align:right">-${cur} ${escapeHtml(String(bill.discountAmount))}</td></tr>` : ''}
      <tr><td><b>${escapeHtml(d.total)}</b></td><td style="text-align:right"><b>${cur} ${escapeHtml(String(bill.total))}</b></td></tr>
    </table>
    <hr/>
    <div>Paid: ${escapeHtml(bill.payMethod === 'cash' ? d.payCash : bill.payMethod === 'qr' ? d.payQr : d.payCredit)}</div>
    ${s.footer ? `<div style="text-align:center;margin-top:4px">${escapeHtml(s.footer)}</div>` : ''}
    <div style="text-align:center;margin-top:8px">--- Japan Mobiles ---</div>
  </div>`
}

export function whatsappUrl(bill: Bill, s: Settings) {
  return `https://wa.me/?text=${encodeURIComponent(billText(bill, s))}`
}
