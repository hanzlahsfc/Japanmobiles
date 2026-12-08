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
  return <article className="invoice-paper" dir={settings.language === 'ur' ? 'rtl' : 'ltr'}>
    <header>
      {settings.receiptShowLogo && settings.shopLogo && <img src={settings.shopLogo} alt="" />}
      <strong className={japanHeading ? 'invoice-japan' : undefined}>{japanHeading ? 'Japan' : shop}</strong>
      {japanHeading && <div>Mobiles &amp; Accessories</div>}
      {settings.address && <div>{settings.address}</div>}
      {settings.phone && <div>{label('Phone', 'فون')}: {settings.phone}</div>}
      <h2>{label('SALES INVOICE', 'سیلز انوائس')}</h2>
    </header>
    <div className="invoice-pair"><span>{label('Inv Date', 'تاریخ')}: {new Date(bill.date).toLocaleDateString('en-GB')}</span><b>{label('Inv #', 'انوائس نمبر')} {bill.no}</b></div>
    <div>{label('Customer', 'گاہک')}: {bill.customer}</div>
    <div>{label('Courier', 'کوریئر')}: {details?.courier}</div>
    <table><thead><tr>{[label('#','#'), label('Item Details','تفصیل'), label('Qty','تعداد'), label('Price','قیمت'), label('Dis.','رعایت'), label('Amount','رقم')].map(v => <th key={v}>{v}</th>)}</tr></thead>
      <tbody>{bill.items.map((item, i) => <tr key={i}><td>{i + 1}</td><td>{item.name}</td><td>{num(item.qty)}{item.unit !== 'piece' && ' ' + unitLabel(item.unit, settings.language)}</td><td>{num(item.price)}</td><td>{num(lineDiscount(item))}</td><td>{num(item.amount)}</td></tr>)}</tbody>
    </table>
    <div className="invoice-summary"><div>{label('Total Quantity','کل تعداد')}<br/><b>{num(bill.items.reduce((sum, item) => sum + item.qty, 0))}</b></div>
      <dl>{[
        [label('Total Amount','کل رقم'), bill.subtotal],
        ...(bill.discountAmount ? [[label('Discount','رعایت'), bill.discountAmount] as const] : []),
        [label('Invoice Value','انوائس کی رقم'), bill.total],
        [label('Received','وصول شدہ'), received],
        [label('Invoice Balance','انوائس بقایا'), balance],
        [label('Prev Balance','پچھلا بقایا'), previous],
        [label('Current Balance','موجودہ بقایا'), balance + previous],
      ].map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{num(Number(value))}</dd></div>)}</dl>
    </div>
    <p>{label('Remarks','ریمارکس')}: {details?.remarks}</p>
    {settings.reminderPhones && (
      <div className="invoice-reminder">
        <span className="reminder-title">{label('Contact Number', 'رابطہ نمبر')}:</span>
        {settings.reminderPhones.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean).map((p, i) => <div key={i}>{p}</div>)}
      </div>
    )}
    <div className="invoice-pair"><span>{label('Prepared By','تیار کنندہ')}: Japan Mobiles</span><span>{label('Modified By','ترمیم کنندہ')}:</span></div>
    <footer>
      {settings.footer || label('THANK YOU','شکریہ')}
      <small className="invoice-credit" lang="en" dir="ltr">Designed by cemzlah.com</small>
    </footer>
  </article>
}
