import { toBlob } from 'html-to-image'
import { billHtml } from './bill'
import type { Bill, Settings } from '../types'

export async function receiptImage(bill: Bill, settings: Settings) {
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;pointer-events:none'
  holder.setAttribute('aria-hidden', 'true')
  const receipt = document.createElement('div')
  receipt.style.cssText = 'width:360px;padding:18px;background:white;color:black;font:14px/1.5 monospace;overflow-wrap:anywhere'
  receipt.innerHTML = billHtml(bill, settings)
  receipt.querySelectorAll('table').forEach(table => { table.style.width = '100%' })
  holder.append(receipt)
  document.body.append(holder)
  try {
    await Promise.all(Array.from(receipt.querySelectorAll('img'), img => img.decode()))
    const blob = await toBlob(receipt, { pixelRatio: 2, backgroundColor: 'white', skipFonts: true })
    if (!blob) throw new Error('Could not render receipt')
    return new File([blob], 'receipt-' + bill.no + '.png', { type: 'image/png' })
  } finally {
    holder.remove()
  }
}
