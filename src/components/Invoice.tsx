import type { Bill, Settings } from '../types'
import { unitLabel } from '../lib/bill'

export default function Invoice({ bill, settings }: { bill: Bill; settings: Settings }) {
  const label = (en: string, ur: string) => settings.language === 'ur' ? ur : en
  const num = (n: number) => n.toLocaleString('en-PK', { maximumFractionDigits: 2 })
  const lineDiscount = (item: Bill['items'][number]) => {
    const discount = (item as { discount?: number }).discount
    return discount && discount > 0 ? discount : 0
  }
  const details = bill.invoice
  const received = details?.received ?? (bill.payMethod === 'credit' ? 0 : bill.total)
  const balance = Math.round((bill.total - received) * 100) / 100
  const previous = details?.previousBalance ?? 0
  const shop = settings.shopName && settings.shopName !== 'My Shop' ? settings.shopName : 'Japan Mobiles & Accessories'
  const japanHeading = /^japan(?: mobiles?(?:\s*&\s*accessories)?)?$/i.test(shop.trim())
  const shopAddress = settings.address?.trim() || (japanHeading ? 'Sarafa Bazar, Near HBL Bank, Kachehry Road, Mandi Bahauddin.' : '')
  return <article className="invoice-paper" dir={settings.language === 'ur' ? 'rtl' : 'ltr'}>
    <header>
      {settings.receiptShowLogo && settings.shopLogo && <img src={settings.shopLogo} alt="" />}
      <strong className={japanHeading ? 'invoice-japan' : undefined}>{japanHeading ? 'Japan' : shop}</strong>
      {japanHeading && <div>Mobiles &amp; Accessories</div>}
      {shopAddress && <div>{shopAddress}</div>}
      {settings.phone && <div>{label('Phone', 'فون')}: {settings.phone}</div>}
      <h2>{label('SALES INVOICE', 'سیلز انوائس')}</h2>
    </header>
    <div className="invoice-pair"><span>{label('Inv Date', 'تاریخ')}: {new Date(bill.date).toLocaleDateString('en-GB')}</span><b>{label('Inv #', 'انوائس نمبر')} {bill.no}</b></div>
    <div>{label('Customer', 'گاہک')}: {bill.customer}</div>
    <table><thead><tr>{[label('#','#'), label('Item Details','تفصیل'), label('Qty','تعداد'), label('Price','قیمت'), label('Dis.','رعایت'), label('Amount','رقم')].map(v => <th key={v}>{v}</th>)}</tr></thead>
      <tbody>{bill.items.map((item, i) => <tr key={i}><td>{i + 1}</td><td>{item.name}</td><td>{num(item.qty)}{item.unit !== 'piece' && ' ' + unitLabel(item.unit, settings.language)}</td><td>{num(item.price)}</td><td>{num(lineDiscount(item))}</td><td>{num(item.amount)}</td></tr>)}</tbody>
    </table>
    <div className="invoice-totals">
      <div><span>{label('Total Quantity','کل تعداد')}</span><b>{num(bill.items.reduce((sum, item) => sum + item.qty, 0))}</b></div>
      {[
        ...(bill.discountAmount ? [
          [label('Subtotal', 'کل'), bill.subtotal] as const,
          [label('Discount', 'رعایت'), bill.discountAmount] as const,
        ] : []),
        [label('Total Amount', 'کل رقم'), bill.total] as const,
        [label('Received Amount', 'وصول شدہ رقم'), received] as const,
        [label('Previous Balance', 'پچھلا بقایا'), previous] as const,
        [label('Current Balance', 'موجودہ بقایا'), balance + previous] as const,
      ].map(([key, value], index, rows) => (
        <div key={key} className={index === rows.length - 1 || (bill.discountAmount ? index === 2 : index === 0) ? 'invoice-total-strong' : undefined}>
          <span>{key}</span><b>{num(Number(value))}</b>
        </div>
      ))}
    </div>
    <p>{label('Remarks','ریمارکس')}: {details?.remarks}</p>
    {settings.reminderPhones && (
      <div className="invoice-reminder">
        <span className="reminder-title">{label('Contact Number', 'رابطہ نمبر')}:</span>
        {settings.reminderPhones.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean).map((p, i) => <div key={i}>{p}</div>)}
      </div>
    )}
    <div className="invoice-pair"><span>{label('Prepared By','تیار کنندہ')}: Japan Mobiles</span></div>
    <footer>
      {settings.footer || label('THANK YOU','شکریہ')}
      <small className="invoice-credit" lang="en" dir="ltr">Designed by cemzlah.com</small>
    </footer>
  </article>
}
