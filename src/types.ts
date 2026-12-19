export type Unit = 'piece' | 'kg' | 'g' | 'rupees'

export interface Product {
  id: string
  name: string
  barcode: string
  price: number // per unit
  unit: Unit
  active: boolean
  // Optional label fields so a saved barcode can be reprinted exactly.
  letterCode?: string
  warranty?: string
  warrantyEnd?: string
  labelSettings?: Pick<Settings, 'labelSize' | 'labelShowPrice' | 'tagTemplate'>
  // Purchase details — shown in item details only, never printed on the label.
  dealer?: string
  purchaseDate?: string // YYYY-MM-DD
  purchaseRate?: number // per unit, PKR
  // Custom lines for the no-barcode label templates (max 5 lines).
  extraLines?: string[]
}

export interface CartLine {
  code?: string
  key: string
  productId?: string
  name: string
  unit: Unit
  qty: number
  price: number
  // per-line discount in Rs. Optional; missing means 0 (old invoices still load).
  discount?: number
}

export type PayMethod = 'cash' | 'qr' | 'credit' | 'ledger' | 'purchase' | 'expense'

export type ExpenseKind = 'shop' | 'personal' | 'purchase'

export interface ExpenseRecord {
  kind: ExpenseKind
  amount: number
  note?: string
  category?: string
  deviceId: string
  deviceName: string
  at: string
}

export interface CustomerProfile {
  customerId: string
  name: string
  phone?: string
  cnic?: string
  address?: string
  creditLimit?: number
  installmentEnabled?: boolean
  installmentFrequency?: 'monthly' | 'weekly' | 'daily'
  installmentAmount?: number
  installmentRemaining?: number
  installmentStart?: string // YYYY-MM-DD
  salesman?: string
  deviceId?: string
  deviceName?: string
  at?: string
  updatedAt?: string
}

// Shop records (customer ledger entries & purchase/item records) are stored as
// Bill-shaped rows with payMethod 'ledger'/'purchase' so they ride the existing
// Supabase bills sync — no extra tables needed. The payload lives in items[0].record.
export interface LedgerEntry {
  entryKind: 'credit' | 'payment' | 'note' // credit = customer owes more, payment = customer paid, note = customer created
  customerId: string
  customerName: string
  phone?: string
  amount: number
  note?: string
  billNo?: number // sale bill this entry was generated from
  billId?: string // sale bill id (so editing the invoice can re-link its credit row)
  deviceId: string
  deviceName: string
  at: string // ISO timestamp
}

export interface PurchaseRecord {
  receiptNo?: number
  name: string
  price: number // selling price shown on the label
  barcode: string
  letterCode?: string
  warranty?: string
  warrantyStart?: string
  warrantyEnd?: string
  labelSettings?: Pick<Settings, 'labelSize' | 'labelShowPrice' | 'tagTemplate'>
  extraLines?: string[]
  dealer?: string
  purchaseDate?: string
  purchasePrice?: number
  purchaseQty?: number
  deviceId: string
  deviceName: string
  at: string
}

export type ShopRecord =
  | { type: 'ledger'; ledger: LedgerEntry }
  | { type: 'purchase'; purchase: PurchaseRecord }
  | { type: 'customer'; customer: CustomerProfile }
  | { type: 'expense'; expense: ExpenseRecord }

export interface BillItem {
  code?: string
  name: string
  qty: number
  unit: Unit
  price: number
  amount: number
  // per-line discount in Rs. Optional; missing means 0 (old invoices still load).
  discount?: number
  // embedded on items[0] only — survives the Supabase bills round-trip
  invoice?: InvoiceDetails
  record?: ShopRecord
  customerId?: string
  customerPhone?: string
}

export interface BarcodeLogEntry {
  warranty?: string
  warrantyStart?: string
  warrantyEnd?: string
  labelSettings?: Pick<Settings, 'labelSize' | 'labelShowPrice' | 'tagTemplate'>
  letterCode?: string
  dealer?: string
  purchaseDate?: string
  purchaseRate?: number
  extraLines?: string[]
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
  record?: ShopRecord // set when this row is a ledger/purchase record, not a sale
  customerId?: string
  customerPhone?: string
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

// Extra label/purchase fields that do not fit the basic products table columns.
// They ride inside the synced settings row so every device can reprint labels exactly.
export type ProductDetails = Pick<
  Product,
  'letterCode' | 'warranty' | 'warrantyEnd' | 'labelSettings' | 'dealer' | 'purchaseDate' | 'purchaseRate' | 'extraLines'
>

export interface Settings {
  shopId: string // unique tenant id — isolates this shop's cloud data
  cloudAccount?: string // username shared by every device signed into this shop
  productDetails?: Record<string, ProductDetails>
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
  bankName: string // e.g. Faysal Bank — shown on payment reminders
  reminderPhones: string // contact numbers printed on receipts for payment reminders
  paymentLinkTemplate: string // e.g. https://...?amount={amount}
  qrImage: string // dataURL of uploaded merchant QR (JazzCash/EasyPaisa/bank)
  currency: string
  language: 'en' | 'ur'
}
