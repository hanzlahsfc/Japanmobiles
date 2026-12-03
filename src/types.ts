export type Unit = 'piece' | 'kg' | 'g' | 'rupees'

export interface Product {
  id: string
  name: string
  barcode: string
  price: number // per unit
  unit: Unit
  active: boolean
}

export interface CartLine {
  code?: string
  key: string
  productId?: string
  name: string
  unit: Unit
  qty: number
  price: number
}

export type PayMethod = 'cash' | 'qr' | 'credit'

export interface BillItem {
  code?: string
  name: string
  qty: number
  unit: Unit
  price: number
  amount: number
}

export interface BarcodeLogEntry {
  warrantyStart?: string
  warrantyEnd?: string
  labelSettings?: Pick<Settings, 'labelSize' | 'labelShowPrice' | 'tagTemplate'>
  letterCode?: string
  id: string
  name: string
  barcode: string
  price: number
  unit: Unit
  qty: number
  at: string // ISO timestamp of generation/print
}

export interface InvoiceDetails {
  courier?: string
  remarks?: string
  received?: number
  previousBalance?: number
  preparedBy?: string
}

export interface Bill {
  invoice?: InvoiceDetails
  id: string
  no: number
  date: string // ISO
  items: BillItem[]
  subtotal: number
  discountType: 'none' | 'pct' | 'flat'
  discountValue: number
  discountAmount: number
  total: number
  payMethod: PayMethod
  customer?: string
}

export interface ShopUser {
  id: string
  name: string
  pinHash?: string // SHA-256; legacy `pin` plaintext migrated on login
  pin?: string
  role: 'owner' | 'staff'
  createdAt: string
}

export interface Settings {
  shopId: string // unique tenant id — isolates this shop's cloud data
  shopName: string
  shopLogo: string // dataURL logo shown on receipts
  receiptTransport: '' | 'usb' | 'bt' // which connected printer prints receipts
  labelOutput?: 'auto' | 'driver' | 'speedx-usb' | 'speedx-ble' | 'speedx-serial'
  labelTransport: '' | 'usb' | 'bt' // which connected printer prints tag labels
  phone: string
  address: string
  footer: string
  // saveable templates
  tagTemplate?: import('./lib/tag').TagTemplate
  labelSize: 'small' | 'medium'
  labelShowPrice: boolean
  receiptShowLogo: boolean
  // payment details
  upiId: string // e.g. merchant@bank ,  used for upi:// QR
  jazzcashAccount: string
  easypaisaAccount: string
  bankIban: string
  bankTitle: string
  paymentLinkTemplate: string // e.g. https://...?amount={amount}
  qrImage: string // dataURL of uploaded merchant QR (JazzCash/EasyPaisa/bank)
  currency: string
  language: 'en' | 'ur'
}
