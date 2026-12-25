import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { idbStorage } from './lib/idb'
import { hashPin } from './lib/auth'
import { getDevice } from './lib/device'
import { normalizePhone } from './lib/contacts'
import { purchaseRecords } from './lib/records'
import type { BarcodeLogEntry, Bill, CartLine, CustomerProfile, ExpenseKind, LedgerEntry, Product, ProductDetails, PurchaseRecord, Settings, ShopUser, Unit } from './types'

const uid = () => Math.random().toString(36).slice(2, 10)
const safeNum = (v: number, fallback = 0) => (Number.isFinite(v) ? v : fallback)

export type SyncStatus = 'disabled' | 'idle' | 'syncing' | 'synced' | 'error' | 'paused'

interface ShopSnapshot {
  products: Product[]
  bills: Bill[]
  billSeq: number
  settings: Settings
}

interface State {
  products: Product[]
  cart: CartLine[]
  bills: Bill[]
  barcodeLog: BarcodeLogEntry[]
  settings: Settings
  billSeq: number
  demoMode: boolean
  preDemo: ShopSnapshot | null
  users: ShopUser[]
  sessionUserId: string | null
  lastUserId: string | null // remembered for auto-resume on next launch
  // ephemeral cloud sync state (excluded from IndexedDB persist)
  syncStatus: SyncStatus
  syncError: string | null
  lastSyncedAt: string | null
  // actions
  addProduct: (p: Omit<Product, 'id' | 'active'> & { id?: string }) => Product
  updateProduct: (id: string, patch: Partial<Product>) => void
  deleteProduct: (id: string) => void
  findByBarcode: (code: string) => Product | undefined
  addToCart: (p: Product, qty?: number) => void
  addCustomToCart: (name: string, unit: Unit, price: number, qty?: number, code?: string, discount?: number) => void
  setQty: (key: string, qty: number) => void
  setLineDiscount: (key: string, discount: number) => void
  updateCartLine: (key: string, patch: Partial<Pick<CartLine, 'name' | 'price' | 'qty' | 'discount' | 'unit'>>) => void
  removeLine: (key: string) => void
  clearCart: () => void
  checkout: (payMethod: Bill['payMethod'], discountType: Bill['discountType'], discountValue: number, customer?: string, invoice?: Bill['invoice'], draft?: CartLine[], customerRef?: { id: string; phone?: string }, options?: { postLedger?: boolean; billNo?: number; totalOverride?: number }) => Bill
  /** Rewrite an existing sale invoice and re-sync its linked ledger credit. */
  updateSaleBill: (billId: string, input: {
    items: CartLine[]
    customer?: string
    customerId?: string
    customerPhone?: string
    invoice?: Bill['invoice']
    payMethod: Bill['payMethod']
    discountType: Bill['discountType']
    discountValue: number
    totalOverride?: number
  }) => Bill
  /** Delete a saved sale invoice and its linked ledger credit row. */
  deleteSaleBill: (billId: string) => void
  addLedgerEntry: (input: { customerId: string; customerName: string; phone?: string; kind: 'credit' | 'payment'; amount: number; note?: string; at?: string }) => void
  updateLedgerEntry: (billId: string, patch: { entryKind?: 'credit' | 'payment'; amount?: number; note?: string; at?: string; customerName?: string; phone?: string }) => void
  deleteLedgerEntry: (billId: string) => void
  ensureCustomer: (name: string, phone?: string) => { id: string; name: string; phone?: string }
  saveCustomerProfile: (customerId: string, patch: Partial<CustomerProfile>) => void
  /** Remove a customer and all their ledger entries (credit, payments, notes, profile). */
  deleteCustomer: (customerId: string) => void
  addPurchaseRecord: (input: Omit<PurchaseRecord, 'deviceId' | 'deviceName' | 'at'>) => Bill
  deletePurchaseRecord: (billId: string) => void
  cleanupPurchaseProducts: () => void
  addExpenseEntry: (input: { kind: ExpenseKind; amount: number; note?: string; at?: string }) => void
  deleteExpenseEntry: (billId: string) => void
  logBarcodes: (entries: Omit<BarcodeLogEntry, 'id' | 'at'>[]) => void
  deleteBarcodeLog: (id: string) => void
  updateSettings: (patch: Partial<Settings>) => void
  importAll: (data: { products: Product[]; bills: Bill[]; barcodeLog?: BarcodeLogEntry[]; settings?: Partial<Settings>; billSeq?: number }) => void
  createUser: (name: string, pin: string, role?: ShopUser['role']) => Promise<ShopUser>
  deleteUser: (userId: string) => void
  login: (userId: string, pin: string) => Promise<boolean>
  logout: () => void
  resumeSession: () => void
  resetAll: () => void
  setSyncState: (patch: { syncStatus?: SyncStatus; syncError?: string | null; lastSyncedAt?: string | null }) => void
  clearSyncError: () => void
}

export const defaultSettings: Settings = {
  shopId: '',
  cloudAccount: '',
  productDetails: {},
  shopName: 'Japan Mobiles & Accessories',
  shopLogo: '',
  receiptTransport: '',
  labelTransport: '',
  phone: '',
  address: 'Sarafa Bazar Near HBL Bank Katchehry Road Mandi Bahauddin',
  footer: 'Thank you! / شکریہ',
  labelSize: 'medium',
  labelShowPrice: true,
  receiptShowLogo: true,
  upiId: '',
  jazzcashAccount: '',
  easypaisaAccount: '',
  bankIban: '3074301000006093',
  bankTitle: 'Japan Mobile & Accessories',
  bankName: 'Faysal Bank',
  reminderPhones: 'Rana Ali Raza 0323-9708048, Rana Abdullah 0324-6251948',
  paymentLinkTemplate: '',
  qrImage: '',
  currency: 'PKR',
  language: 'en',
}

// Extra product/label fields kept in synced settings (products table only holds
// the basic columns). This keeps dealer, purchase date, warranty and template
// details available on every device sharing the account.
export function productDetailsOf(p: Product): ProductDetails {
  return {
    ...(p.letterCode ? { letterCode: p.letterCode } : {}),
    ...(p.warranty ? { warranty: p.warranty } : {}),
    ...(p.warrantyEnd ? { warrantyEnd: p.warrantyEnd } : {}),
    ...(p.labelSettings ? { labelSettings: p.labelSettings } : {}),
    ...(p.dealer ? { dealer: p.dealer } : {}),
    ...(p.purchaseDate ? { purchaseDate: p.purchaseDate } : {}),
    ...(p.purchaseRate !== undefined ? { purchaseRate: p.purchaseRate } : {}),
    ...(p.extraLines?.length ? { extraLines: p.extraLines } : {}),
  }
}

export function applyProductDetails(products: Product[], details?: Record<string, ProductDetails>): Product[] {
  if (!details) return products
  return products.map((p) => {
    const d = details[p.id]
    if (!d) return p
    return { ...p, ...d }
  })
}

// per-line discount in rupees, never negative
const lineDiscount = (l: object) => Math.max(0, Number((l as { discount?: unknown }).discount) || 0)

// 'g' unit: price is per kg, qty is in grams → amount = qty/1000 × price
// 'rupees' unit: qty IS the rupee amount → amount = qty
// Optional per-line discount is subtracted from the gross, floored at 0.
export const calcAmount = (l: { qty: number; price: number; unit: Unit; discount?: number }) => {
  const qty = safeNum(l.qty)
  const price = safeNum(l.price)
  const gross = l.unit === 'g' ? (qty / 1000) * price : l.unit === 'rupees' ? qty : qty * price
  const amount = gross - lineDiscount(l)
  return Math.max(0, Math.round(amount * 100) / 100)
}

export const lineAmount = calcAmount

// Missing (or undefined) keys take the default; saved values always win.
// Existing installs stored bankIban/bankTitle/bankName/reminderPhones as ''
// before those defaults existed — treat blank as unset so the shop defaults fill in.
const FILL_IF_BLANK: (keyof Settings)[] = ['bankName', 'bankIban', 'bankTitle', 'reminderPhones', 'address']

export function withSettingsDefaults(saved?: Partial<Settings> | null): Settings {
  const out: Settings = { ...defaultSettings }
  if (saved) {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) continue
      if (v === '' && (FILL_IF_BLANK as string[]).includes(k)) continue
      ;(out as unknown as Record<string, unknown>)[k] = v
    }
  }
  // The shop printer uses 50 × 30 mm labels. Migrate installs still saved on
  // the old 38 × 25 mm ("small") size when they load.
  if (out.labelSize === 'small') out.labelSize = 'medium'
  return out
}

export function invoiceTotals(lines: CartLine[], discountType: Bill['discountType'], rawDiscountValue: number) {
  const subtotal = Math.round(lines.reduce((a, l) => a + calcAmount(l), 0) * 100) / 100
  let discountValue = Math.max(0, safeNum(rawDiscountValue))
  if (discountType === 'pct') discountValue = Math.min(100, discountValue)
  if (discountType === 'none') discountValue = 0

  let discountAmount = 0
  if (discountType === 'pct') discountAmount = (subtotal * discountValue) / 100
  if (discountType === 'flat') discountAmount = discountValue
  discountAmount = Math.min(Math.round(discountAmount * 100) / 100, subtotal)
  const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100)
  return { subtotal, discountValue, discountAmount, total }
}

// Record rows (ledger/purchase) are Bills in disguise — see types.ts ShopRecord.
// They are excluded from receipts UI and bill numbering, but sync via the bills table.
const isRecordBill = (b: Bill) => b.payMethod === 'ledger' || b.payMethod === 'purchase' || b.payMethod === 'expense'

function recordBill(payMethod: 'ledger' | 'purchase' | 'expense', record: Bill['record'], total: number, name: string, at: string): Bill {
  return {
    id: uid(),
    no: 0, // records don't consume invoice numbers
    date: at,
    record: record ?? undefined,
    items: [{ name, qty: 1, unit: 'piece', price: 0, amount: total, record: record ?? undefined }],
    subtotal: total,
    discountType: 'none',
    discountValue: 0,
    discountAmount: 0,
    total,
    payMethod,
    customer: name,
  }
}

function ledgerEntryRecord(e: Omit<LedgerEntry, 'deviceId' | 'deviceName' | 'at'>, at: string): Bill['record'] {
  const device = getDevice()
  const entry: LedgerEntry = { ...e, deviceId: device.id, deviceName: device.name || `Device ${device.id.slice(0, 4).toUpperCase()}`, at }
  return { type: 'ledger', ledger: entry }
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      products: [],
      cart: [],
      bills: [],
      barcodeLog: [],
      billSeq: 1,
      demoMode: !import.meta.env.VITE_SUPABASE_URL,
      preDemo: null,
      users: [],
      sessionUserId: null,
      lastUserId: null,
      settings: defaultSettings,
      syncStatus: 'idle',
      syncError: null,
      lastSyncedAt: null,

      addProduct: (p) => {
        const product: Product = {
          ...p,
          id: p.id ?? uid(),
          name: p.name.trim(),
          barcode: (p.barcode ?? '').trim(),
          price: Math.max(0, safeNum(p.price)),
          active: true,
        }
        set((s) => ({
          products: [...s.products, product],
          settings: {
            ...s.settings,
            productDetails: { ...(s.settings.productDetails ?? {}), [product.id]: productDetailsOf(product) },
          },
        }))
        return product
      },

      updateProduct: (id, patch) =>
        set((s) => {
          let changed: Product | null = null
          const products = s.products.map((p) => {
            if (p.id !== id) return p
            const next = { ...p, ...patch }
            if (patch.name !== undefined) next.name = patch.name.trim()
            if (patch.barcode !== undefined) next.barcode = patch.barcode.trim()
            if (patch.price !== undefined) next.price = Math.max(0, safeNum(patch.price))
            changed = next
            return next
          })
          if (!changed) return s
          return {
            products,
            settings: {
              ...s.settings,
              productDetails: { ...(s.settings.productDetails ?? {}), [id]: productDetailsOf(changed) },
            },
          }
        }),

      deleteProduct: (id) =>
        set((s) => {
          const product = s.products.find((p) => p.id === id)
          const productDetails = { ...(s.settings.productDetails ?? {}) }
          delete productDetails[id]
          const barcodeLog = product
            ? s.barcodeLog.filter((entry) =>
                product.barcode
                  ? entry.barcode !== product.barcode
                  : !(entry.name === product.name && !entry.barcode),
              )
            : s.barcodeLog
          return {
            products: s.products.filter((p) => p.id !== id),
            barcodeLog,
            settings: { ...s.settings, productDetails },
          }
        }),

      findByBarcode: (code) => {
        const trimmed = code.trim()
        if (!trimmed) return undefined
        return get().products.find((p) => p.barcode === trimmed && p.active)
      },

      addToCart: (p, qty = 1) =>
        set((s) => {
          const addQty = Math.max(0.01, safeNum(qty, 1))
          const existing = s.cart.find((l) => l.productId === p.id)
          if (existing) {
            return {
              cart: s.cart.map((l) =>
                l.key === existing.key ? { ...l, qty: Math.round((l.qty + addQty) * 100) / 100 } : l,
              ),
            }
          }
          return {
            cart: [
              ...s.cart,
              {
                key: uid(),
                productId: p.id,
                name: p.name,
                unit: p.unit,
                qty: addQty,
                price: p.price,
              },
            ],
          }
        }),

      addCustomToCart: (name, unit, price, qty = 1, code, discount = 0) =>
        set((s) => ({
          cart: [
            ...s.cart,
            {
              key: uid(),
              name: name.trim(),
              code,
              unit,
              qty: Math.max(0.01, safeNum(qty, 1)),
              price: Math.max(0, safeNum(price)),
              ...(discount > 0 ? { discount: Math.max(0, Math.round(discount * 100) / 100) } : {}),
            },
          ],
        })),

      setQty: (key, qty) =>
        set((s) => ({
          cart:
            !Number.isFinite(qty) || qty <= 0
              ? s.cart.filter((l) => l.key !== key)
              : s.cart.map((l) => (l.key === key ? { ...l, qty } : l)),
        })),

      setLineDiscount: (key, discount) =>
        set((s) => ({
          cart: s.cart.map((l) =>
            l.key === key ? { ...l, discount: Math.max(0, Math.round((Number.isFinite(discount) ? discount : 0) * 100) / 100) } : l,
          ),
        })),

      updateCartLine: (key, patch) =>
        set((s) => ({
          cart: s.cart.map((l) => {
            if (l.key !== key) return l
            const next = { ...l, ...patch }
            if (patch.name !== undefined) next.name = patch.name
            if (patch.price !== undefined) next.price = Math.max(0, safeNum(patch.price))
            if (patch.qty !== undefined) next.qty = Math.max(0.01, safeNum(patch.qty, l.qty))
            if (patch.discount !== undefined) next.discount = Math.max(0, safeNum(patch.discount))
            return next
          }),
        })),

      removeLine: (key) => set((s) => ({ cart: s.cart.filter((l) => l.key !== key) })),

      clearCart: () => set({ cart: [] }),

      checkout: (payMethod, discountType, rawDiscountValue, customer, invoice, draft, customerRef, options) => {
        const trimmedCustomer = customer?.trim() || undefined
        if (payMethod === 'credit' && !trimmedCustomer) {
          throw new Error('Credit sales need a customer name.')
        }
        // Credit sales always get a ledger customer, even if the caller didn't resolve one.
        if (payMethod === 'credit' && trimmedCustomer && !customerRef?.id) {
          const c = get().ensureCustomer(trimmedCustomer)
          customerRef = { id: c.id, phone: c.phone }
        }
        const s = get() // read after ensureCustomer so its row isn't dropped
        const lines = draft ?? s.cart
        const { subtotal, discountValue, discountAmount: computedDiscount, total: computedTotal } = invoiceTotals(lines, discountType, rawDiscountValue)
        // Optional manual total: keep subtotal − discount = total consistent.
        let total = computedTotal
        let discountAmount = computedDiscount
        const override = options?.totalOverride
        if (override !== undefined && Number.isFinite(override)) {
          total = Math.max(0, Math.round(override * 100) / 100)
          discountAmount = Math.max(0, Math.round((subtotal - total) * 100) / 100)
        }
        const at = new Date().toISOString()
        // An explicit invoice number (when >= 1) wins; otherwise continue the auto sequence.
        const requestedNo = options?.billNo
        const billNo = requestedNo !== undefined && Number.isFinite(requestedNo) && requestedNo >= 1
          ? Math.floor(requestedNo)
          : Math.max(1, Math.floor(safeNum(s.billSeq, 1)))

        const bill: Bill = {
          id: uid(),
          no: billNo,
          date: at,
          invoice,
          customerId: customerRef?.id,
          customerPhone: customerRef?.phone,
          items: lines.map((l) => ({
            code: l.code,
            name: l.name,
            qty: l.qty,
            unit: l.unit,
            price: l.price,
            amount: calcAmount(l),
            discount: lineDiscount(l),
          } as Bill['items'][number] & { discount: number })),
          subtotal,
          discountType,
          discountValue,
          discountAmount,
          total,
          payMethod,
          customer: trimmedCustomer,
        }
        // Credit sale → customer ledger entry for the unpaid balance
        const received = invoice?.received ?? (payMethod === 'credit' ? 0 : total)
        const owed = Math.max(0, Math.round((total - received) * 100) / 100)
        let ledgerRow: Bill | null = null
        // Copies/reprints of an existing bill must not post a second ledger credit.
        if (payMethod === 'credit' && customerRef?.id && owed > 0 && options?.postLedger !== false) {
          ledgerRow = recordBill('ledger', ledgerEntryRecord({
            entryKind: 'credit',
            customerId: customerRef.id,
            customerName: trimmedCustomer || customerRef.id,
            phone: customerRef.phone,
            amount: owed,
            note: `Bill #${bill.no}`,
            billNo: bill.no,
            billId: bill.id,
          }, at), owed, trimmedCustomer || 'Customer', at)
        }
        // Continue auto numbering from the highest invoice number in use, including
        // one the user typed manually (e.g. next was 10, saved 100 → next is 101).
        const highestNo = s.bills.reduce(
          (max, b) => (isRecordBill(b) ? max : Math.max(max, Number(b.no) || 0)),
          bill.no,
        )
        set({
          bills: ledgerRow ? [bill, ledgerRow, ...s.bills] : [bill, ...s.bills],
          billSeq: Math.floor(highestNo) + 1,
          cart: draft ? s.cart : [],
        })
        return bill
      },

      updateSaleBill: (billId, input) => {
        const s = get()
        const existing = s.bills.find((b) => b.id === billId)
        if (!existing) throw new Error('Invoice not found')
        const trimmedCustomer = input.customer?.trim() || undefined
        if (input.payMethod === 'credit' && !trimmedCustomer) {
          throw new Error('Credit sales need a customer name.')
        }
        const { subtotal, discountValue, discountAmount: computedDiscount, total: computedTotal } = invoiceTotals(
          input.items,
          input.discountType,
          input.discountValue,
        )
        let total = computedTotal
        let discountAmount = computedDiscount
        if (input.totalOverride !== undefined && Number.isFinite(input.totalOverride)) {
          total = Math.max(0, Math.round(input.totalOverride * 100) / 100)
          discountAmount = Math.max(0, Math.round((subtotal - total) * 100) / 100)
        }
        const received = input.invoice?.received ?? (input.payMethod === 'credit' ? 0 : total)
        const owed = Math.max(0, Math.round((total - received) * 100) / 100)

        let customerRef: { id: string; phone?: string } | undefined = input.customerId
          ? { id: input.customerId, phone: input.customerPhone }
          : undefined
        if (trimmedCustomer && input.payMethod === 'credit' && !customerRef) {
          const c = get().ensureCustomer(trimmedCustomer, input.customerPhone)
          customerRef = { id: c.id, phone: c.phone }
        }

        const updated: Bill = {
          ...existing,
          invoice: input.invoice,
          customerId: customerRef?.id,
          customerPhone: customerRef?.phone,
          customer: trimmedCustomer,
          items: input.items.map((l) => ({
            code: l.code,
            name: l.name,
            qty: l.qty,
            unit: l.unit,
            price: l.price,
            amount: calcAmount(l),
            discount: lineDiscount(l),
          } as Bill['items'][number] & { discount: number })),
          subtotal,
          discountType: input.discountType,
          discountValue,
          discountAmount,
          total,
          payMethod: input.payMethod,
        }

        // Replace the invoice in place and drop its old linked ledger credit row.
        const at = new Date().toISOString()
        const nextBills: Bill[] = []
        for (const b of s.bills) {
          if (b.id === billId) { nextBills.push(updated); continue }
          const rec = b.record ?? b.items[0]?.record
          if (rec?.type === 'ledger' && rec.ledger.entryKind === 'credit' &&
            (rec.ledger.billId ? rec.ledger.billId === existing.id : rec.ledger.billNo === existing.no)) {
            continue
          }
          nextBills.push(b)
        }

        if (input.payMethod === 'credit' && customerRef?.id && owed > 0) {
          const ledgerRow = recordBill('ledger', ledgerEntryRecord({
            entryKind: 'credit',
            customerId: customerRef.id,
            customerName: trimmedCustomer || customerRef.id,
            phone: customerRef.phone,
            amount: owed,
            note: `Bill #${existing.no}`,
            billNo: existing.no,
            billId: existing.id,
          }, at), owed, trimmedCustomer || 'Customer', at)
          nextBills.unshift(ledgerRow)
        }

        set({ bills: nextBills })
        return updated
      },

      deleteSaleBill: (billId) => {
        const s = get()
        const existing = s.bills.find((b) => b.id === billId)
        if (!existing) return
        const nextBills: Bill[] = []
        for (const b of s.bills) {
          if (b.id === billId) continue
          const rec = b.record ?? b.items[0]?.record
          // Drop the credit ledger row this invoice posted when it was saved.
          if (rec?.type === 'ledger' && rec.ledger.entryKind === 'credit' &&
            (rec.ledger.billId ? rec.ledger.billId === existing.id : rec.ledger.billNo === existing.no)) {
            continue
          }
          nextBills.push(b)
        }
        set({ bills: nextBills })
      },

      addLedgerEntry: ({ customerId, customerName, phone, kind, amount, note, at: atInput }) => {
        const at = atInput ?? new Date().toISOString()
        const amt = Math.max(0, Math.round(safeNum(amount) * 100) / 100)
        if (!customerId || amt <= 0) return
        const row = recordBill('ledger', ledgerEntryRecord({
          entryKind: kind,
          customerId,
          customerName,
          phone,
          amount: amt,
          note: note?.trim() || undefined,
        }, at), amt, customerName || 'Customer', at)
        set((s) => ({ bills: [row, ...s.bills] }))
      },

      updateLedgerEntry: (billId, patch) => {
        const s = get()
        const existing = s.bills.find((b) => b.id === billId)
        const rec = existing ? (existing.record ?? existing.items[0]?.record) : undefined
        if (!existing || rec?.type !== 'ledger') return
        const old = rec.ledger
        if (old.entryKind === 'note') return
        const entryKind = patch.entryKind ?? old.entryKind
        const amount = Math.max(0, Math.round(safeNum(patch.amount ?? old.amount) * 100) / 100)
        const at = patch.at ?? old.at
        const ledger: LedgerEntry = {
          ...old,
          entryKind,
          amount,
          at,
          note: patch.note !== undefined ? (patch.note.trim() || undefined) : old.note,
          customerName: patch.customerName ?? old.customerName,
          phone: patch.phone !== undefined ? (patch.phone.trim() || undefined) : old.phone,
        }
        const nextRecord: Bill['record'] = { type: 'ledger', ledger }
        const updated: Bill = {
          ...existing,
          date: at,
          record: nextRecord,
          customer: ledger.customerName,
          total: amount,
          subtotal: amount,
          items: existing.items.map((item, i) =>
            i === 0
              ? { ...item, name: ledger.customerName, amount, price: 0, qty: 1, record: nextRecord, customerId: ledger.customerId, customerPhone: ledger.phone }
              : item,
          ),
        }
        set({ bills: s.bills.map((b) => (b.id === billId ? updated : b)) })
      },

      deleteLedgerEntry: (billId) =>
        set((s) => ({ bills: s.bills.filter((b) => b.id !== billId) })),

      ensureCustomer: (name, phone) => {
        const trimmed = name.trim()
        if (!trimmed) return { id: '', name: '', phone }
        const norm = normalizePhone(phone ?? '')
        const entries = get().bills
          .map((b) => b.record?.type === 'ledger' ? b.record.ledger : null)
          .filter((e): e is LedgerEntry => !!e && !!e.customerId)
        // match by phone first (most reliable across devices), then exact name
        const found =
          (norm && entries.find((e) => normalizePhone(e.phone ?? '') === norm)) ||
          entries.find((e) => e.customerName.trim().toLowerCase() === trimmed.toLowerCase())
        if (found) return { id: found.customerId, name: found.customerName, phone: found.phone ?? phone }
        const id = uid()
        const at = new Date().toISOString()
        const row = recordBill('ledger', ledgerEntryRecord({
          entryKind: 'note',
          customerId: id,
          customerName: trimmed,
          phone: phone?.trim() || undefined,
          amount: 0,
          note: 'Customer added',
        }, at), 0, trimmed, at)
        set((s) => ({ bills: [row, ...s.bills] }))
        return { id, name: trimmed, phone: phone?.trim() || undefined }
      },

      saveCustomerProfile: (customerId, patch) => {
        if (!customerId) return
        const s = get()
        const at = new Date().toISOString()
        const device = getDevice()
        const existingRow = s.bills.find((b) => {
          const rec = b.record ?? b.items[0]?.record
          return rec?.type === 'customer' && rec.customer.customerId === customerId
        })
        const existingRecord = existingRow ? (existingRow.record ?? existingRow.items[0]?.record) : undefined
        const existingProfile =
          existingRecord?.type === 'customer' ? existingRecord.customer : undefined
        const previousName = existingProfile?.name ||
          s.bills.map((b) => b.record?.type === 'ledger' ? b.record.ledger : null)
            .find((e) => e?.customerId === customerId)?.customerName || ''
        const profile: CustomerProfile = {
          ...(existingProfile ?? { customerId, name: previousName || 'Customer' }),
          ...patch,
          customerId,
          name: (patch.name ?? existingProfile?.name ?? previousName ?? 'Customer').trim() || 'Customer',
          deviceId: device.id,
          deviceName: device.name || `Device ${device.id.slice(0, 4).toUpperCase()}`,
          at: existingProfile?.at ?? at,
          updatedAt: at,
        }
        let nextBills = [...s.bills]
        if (existingRow) {
          nextBills = nextBills.map((b) => {
            if (b.id !== existingRow.id) return b
            const record: Bill['record'] = { type: 'customer', customer: profile }
            return {
              ...b,
              date: at,
              record,
              customer: profile.name,
              items: b.items.map((item, i) => (i === 0 ? { ...item, name: profile.name, record } : item)),
            }
          })
        } else {
          const row = recordBill('ledger', { type: 'customer', customer: profile }, 0, profile.name, at)
          nextBills = [row, ...nextBills]
        }
        // Keep ledger entries' customer snapshot in sync when the name/phone changed.
        nextBills = nextBills.map((b) => {
          const rec = b.record ?? b.items[0]?.record
          if (rec?.type !== 'ledger' || rec.ledger.customerId !== customerId) return b
          if (rec.ledger.customerName === profile.name && (rec.ledger.phone ?? '') === (profile.phone ?? '')) return b
          const ledger = { ...rec.ledger, customerName: profile.name, phone: profile.phone || rec.ledger.phone }
          const record: Bill['record'] = { type: 'ledger', ledger }
          return {
            ...b,
            customer: profile.name,
            record,
            items: b.items.map((item, i) => (i === 0 ? { ...item, name: profile.name, record, customerPhone: ledger.phone } : item)),
          }
        })
        set({ bills: nextBills })
      },

      deleteCustomer: (customerId) =>
        set((s) => ({
          bills: s.bills.filter((b) => {
            const record = b.record ?? b.items[0]?.record
            if (record?.type === 'ledger') return record.ledger.customerId !== customerId
            if (record?.type === 'customer') return record.customer.customerId !== customerId
            return true
          }),
        })),

      addPurchaseRecord: (input) => {
        const at = new Date().toISOString()
        const device = getDevice()
        let receiptNo = 1
        for (const b of get().bills) {
          const rec = b.record ?? b.items[0]?.record
          if (rec?.type === 'purchase') receiptNo = Math.max(receiptNo, (rec.purchase.receiptNo ?? 0) + 1)
        }
        const purchase: PurchaseRecord = {
          ...input,
          name: input.name.trim(),
          barcode: input.barcode.trim(),
          receiptNo,
          deviceId: device.id,
          deviceName: device.name || `Device ${device.id.slice(0, 4).toUpperCase()}`,
          at,
        }
        const qty = Math.max(1, safeNum(input.purchaseQty ?? 1, 1))
        const total = Math.round(((input.purchasePrice ?? input.price) || 0) * qty * 100) / 100
        // Purchases live in the Purchased Items feed (bills), not in the saved
        // barcode products list, so the Create Barcode page stays label-only.
        const row = recordBill('purchase', { type: 'purchase', purchase }, total, purchase.name, at)
        set((s) => ({ bills: [row, ...s.bills] }))
        return row
      },

      cleanupPurchaseProducts: () => {
        const s = get()
        const purchases = purchaseRecords(s.bills)
        if (!purchases.length) return
        const keys = new Set<string>()
        for (const { purchase } of purchases) {
          if (purchase.barcode) keys.add('b:' + purchase.barcode.trim().toLowerCase())
          if (purchase.name) keys.add('n:' + purchase.name.trim().toLowerCase())
        }
        const details = s.settings.productDetails ?? {}
        const isPurchaseDerived = (p: Product) => {
          const extra = details[p.id]
          const hasPurchaseInfo = Boolean(
            p.purchaseDate || p.dealer || p.purchaseRate !== undefined ||
            extra?.purchaseDate || extra?.dealer || extra?.purchaseRate !== undefined,
          )
          if (!hasPurchaseInfo) return false
          return keys.has('b:' + (p.barcode ?? '').trim().toLowerCase()) || keys.has('n:' + p.name.trim().toLowerCase())
        }
        const removedIds = s.products.filter(isPurchaseDerived).map((p) => p.id)
        if (!removedIds.length) return
        const removed = new Set(removedIds)
        const productDetails = { ...details }
        for (const id of removedIds) delete productDetails[id]
        const barcodeLog = s.barcodeLog.filter((entry) => {
          const barcodeKey = 'b:' + (entry.barcode ?? '').trim().toLowerCase()
          const nameKey = 'n:' + entry.name.trim().toLowerCase()
          return !(keys.has(barcodeKey) || keys.has(nameKey))
        })
        set({
          products: s.products.filter((p) => !removed.has(p.id)),
          barcodeLog,
          settings: { ...s.settings, productDetails },
        })
      },

      deletePurchaseRecord: (billId) =>
        set((s) => ({ bills: s.bills.filter((b) => b.id !== billId) })),

      addExpenseEntry: ({ kind, amount, note, at: atInput }) => {
        const at = atInput ?? new Date().toISOString()
        const amt = Math.max(0, Math.round(safeNum(amount) * 100) / 100)
        if (amt <= 0) return
        const device = getDevice()
        const expense = {
          kind,
          amount: amt,
          note: note?.trim() || undefined,
          deviceId: device.id,
          deviceName: device.name || `Device ${device.id.slice(0, 4).toUpperCase()}`,
          at,
        }
        const label = note?.trim() || (kind === 'shop' ? 'Shop expense' : kind === 'personal' ? 'Personal expense' : 'Purchase')
        const row = recordBill('expense', { type: 'expense', expense }, amt, label, at)
        set((s) => ({ bills: [row, ...s.bills] }))
      },

      deleteExpenseEntry: (billId) =>
        set((s) => ({ bills: s.bills.filter((b) => b.id !== billId) })),

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      logBarcodes: (entries) =>
        set((s) => {
          if (entries.length === 0) return s
          const at = new Date().toISOString()
          const logged: BarcodeLogEntry[] = entries.map((e) => ({
            ...e,
            id: uid(),
            at,
          }))
          // keep the log bounded — newest first, cap at 500 records
          return { barcodeLog: [...logged.reverse(), ...s.barcodeLog].slice(0, 500) }
        }),

      deleteBarcodeLog: (id) =>
        set((s) => ({ barcodeLog: s.barcodeLog.filter((entry) => entry.id !== id) })),

      importAll: (data) =>
        set((s) => {
          const mergedSettings: Settings = {
            ...withSettingsDefaults(data.settings),
            shopId: data.settings?.shopId || s.settings.shopId,
          }
          const saleBills = data.bills.filter((b) => !isRecordBill(b))
          const maxNo = saleBills.reduce((m, b) => Math.max(m, Number(b.no) || 0), 0)
          const nextSeq = Math.max(Number(data.billSeq) || 1, maxNo + 1)
          return {
            products: data.products,
            bills: data.bills,
            barcodeLog: data.barcodeLog ?? s.barcodeLog,
            settings: mergedSettings,
            billSeq: nextSeq,
            cart: [],
            demoMode: false,
            preDemo: null,
          }
        }),

      createUser: async (name, pin, role = 'staff') => {
        const user: ShopUser = {
          id: uid(),
          name: name.trim(),
          pinHash: await hashPin(pin),
          role,
          createdAt: new Date().toISOString(),
        }
        set((s) => ({ users: [...s.users, user] }))
        return user
      },

      deleteUser: (userId) =>
        set((s) => {
          if (userId === s.sessionUserId) return s
          return {
            users: s.users.filter((u) => u.id !== userId),
            lastUserId: s.lastUserId === userId ? null : s.lastUserId,
          }
        }),

      login: async (userId, pin) => {
        const u = get().users.find((x) => x.id === userId)
        if (!u) return false
        const hash = await hashPin(pin)
        // legacy plaintext PIN → upgrade to hash on successful login
        const ok = u.pinHash ? u.pinHash === hash : u.pin === pin
        if (!ok) return false
        if (!u.pinHash) {
          set((s) => ({ users: s.users.map((x) => (x.id === u.id ? { ...x, pinHash: hash, pin: undefined } : x)) }))
        }
        set({ sessionUserId: userId, lastUserId: userId })
        return true
      },

      resumeSession: () => {
        const { lastUserId, users, sessionUserId } = get()
        if (sessionUserId || !lastUserId) return
        if (users.some((u) => u.id === lastUserId)) set({ sessionUserId: lastUserId })
      },

      logout: () => set({ sessionUserId: null, lastUserId: null }),

      resetAll: () =>
        set({
          products: [],
          cart: [],
          bills: [],
          barcodeLog: [],
          billSeq: 1,
          demoMode: false,
          preDemo: null,
          users: [],
          sessionUserId: null,
          lastUserId: null,
          settings: defaultSettings,
        }),

      setSyncState: (patch) => set(patch),

      clearSyncError: () =>
        set((s) => ({
          syncError: null,
          syncStatus: s.syncStatus === 'error' ? 'idle' : s.syncStatus,
        })),
    }),
    {
      name: 'hisabok-store',
      storage: createJSONStorage(() => idbStorage),
      // Fill new defaultSettings keys (reminderPhones, bank fields, …) for existing
      // installs without overwriting anything the user already saved.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        return { ...current, ...p, settings: withSettingsDefaults(p.settings) }
      },
      partialize: (state) => ({
        products: state.products,
        cart: state.cart,
        bills: state.bills,
        barcodeLog: state.barcodeLog,
        settings: state.settings,
        billSeq: state.billSeq,
        demoMode: state.demoMode,
        preDemo: state.preDemo,
        users: state.users,
        sessionUserId: state.sessionUserId,
        lastUserId: state.lastUserId,
      }),
    },
  ),
)
