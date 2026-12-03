import type { Settings } from '../types'

export interface PayOption {
  id: 'upi' | 'jazzcash' | 'easypaisa' | 'bank' | 'link'
  label: string
  detail: string
  payload: string // what goes into the QR
}

export function paymentOptions(s: Settings, amount: number, billNo: number): PayOption[] {
  const opts: PayOption[] = []
  const tn = `Hisabok Bill #${billNo}`

  if (s.upiId) {
    const pa = s.upiId.includes('@') ? s.upiId : ''
    if (pa) {
      opts.push({
        id: 'upi',
        label: 'UPI / Raast',
        detail: pa,
        payload: `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(s.shopName)}&am=${amount}&cu=PKR&tn=${encodeURIComponent(tn)}`,
      })
    }
  }
  if (s.jazzcashAccount) {
    opts.push({
      id: 'jazzcash',
      label: 'JazzCash',
      detail: s.jazzcashAccount,
      payload: s.paymentLinkTemplate
        ? s.paymentLinkTemplate.replaceAll('{amount}', String(amount))
        : `jazzcash:${s.jazzcashAccount}:${amount}`,
    })
  }
  if (s.easypaisaAccount) {
    opts.push({
      id: 'easypaisa',
      label: 'Easypaisa',
      detail: s.easypaisaAccount,
      payload: s.paymentLinkTemplate
        ? s.paymentLinkTemplate.replaceAll('{amount}', String(amount))
        : `easypaisa:${s.easypaisaAccount}:${amount}`,
    })
  }
  if (s.bankIban) {
    opts.push({
      id: 'bank',
      label: s.bankTitle || 'Bank',
      detail: s.bankIban,
      payload: s.paymentLinkTemplate
        ? s.paymentLinkTemplate.replaceAll('{amount}', String(amount))
        : `bank:${s.bankIban}:${amount}`,
    })
  }
  if (s.paymentLinkTemplate && !opts.length) {
    opts.push({
      id: 'link',
      label: 'Payment Link',
      detail: s.paymentLinkTemplate.slice(0, 60),
      payload: s.paymentLinkTemplate.replaceAll('{amount}', String(amount)),
    })
  }
  return opts
}
