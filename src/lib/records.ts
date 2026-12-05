import type { Bill, LedgerEntry, PurchaseRecord, ShopRecord } from '../types'
import { normalizePhone } from './contacts'

export const isRecordBill = (b: Bill) => b.payMethod === 'ledger' || b.payMethod === 'purchase'
export const isSaleBill = (b: Bill) => !isRecordBill(b)

export function recordOf(b: Bill): ShopRecord | undefined {
  return b.record ?? b.items[0]?.record
}

export function ledgerEntries(bills: Bill[]): { bill: Bill; entry: LedgerEntry }[] {
  const out: { bill: Bill; entry: LedgerEntry }[] = []
  for (const b of bills) {
    const r = recordOf(b)
    if (r?.type === 'ledger') out.push({ bill: b, entry: r.ledger })
  }
  return out
}

export function purchaseRecords(bills: Bill[]): { bill: Bill; purchase: PurchaseRecord }[] {
  const out: { bill: Bill; purchase: PurchaseRecord }[] = []
  for (const b of bills) {
    const r = recordOf(b)
    if (r?.type === 'purchase') out.push({ bill: b, purchase: r.purchase })
  }
  return out
}

export interface CustomerInfo {
  id: string
  name: string
  phone?: string
  balance: number // + = customer owes shop, − = shop owes customer / advance
  lastAt: string
}

// Customers are derived from ledger entries — every entry carries the customer
// snapshot (id/name/phone) so the directory survives across devices via sync.
export function customersFromBills(bills: Bill[]): CustomerInfo[] {
  const map = new Map<string, CustomerInfo>()
  for (const { entry } of ledgerEntries(bills)) {
    if (!entry.customerId) continue
    const cur = map.get(entry.customerId)
    const delta = entry.entryKind === 'credit' ? entry.amount : entry.entryKind === 'payment' ? -entry.amount : 0
    if (cur) {
      cur.balance = Math.round((cur.balance + delta) * 100) / 100
      if (entry.customerName && entry.customerName !== cur.name) cur.name = entry.customerName
      if (!cur.phone && entry.phone) cur.phone = entry.phone
      if (entry.at > cur.lastAt) cur.lastAt = entry.at
    } else {
      map.set(entry.customerId, {
        id: entry.customerId,
        name: entry.customerName,
        phone: entry.phone,
        balance: delta,
        lastAt: entry.at,
      })
    }
  }
  return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt))
}

// Find an existing customer without creating one (phone match first, then name).
export function findCustomerInfo(bills: Bill[], name: string, phone?: string): CustomerInfo | undefined {
  const norm = normalizePhone(phone ?? '')
  const list = customersFromBills(bills)
  return (
    (norm && list.find((c) => normalizePhone(c.phone ?? '') === norm)) ||
    list.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase())
  )
}

export function balanceFor(bills: Bill[], customerId: string): number {
  let bal = 0
  for (const { entry } of ledgerEntries(bills)) {
    if (entry.customerId !== customerId) continue
    if (entry.entryKind === 'credit') bal += entry.amount
    else if (entry.entryKind === 'payment') bal -= entry.amount
  }
  return Math.round(bal * 100) / 100
}

export function entriesFor(bills: Bill[], customerId: string) {
  return ledgerEntries(bills)
    .filter(({ entry }) => entry.customerId === customerId)
    .sort((a, b) => b.entry.at.localeCompare(a.entry.at))
}

// Latest purchase record per item key (name+barcode) — "product details".
export function latestPurchases(bills: Bill[]) {
  const map = new Map<string, { purchase: PurchaseRecord; bill: Bill }>()
  for (const { bill, purchase } of purchaseRecords(bills)) {
    const key = (purchase.barcode || purchase.name).toLowerCase()
    const cur = map.get(key)
    if (!cur || purchase.at > cur.purchase.at) map.set(key, { purchase, bill })
  }
  return [...map.values()].sort((a, b) => b.purchase.at.localeCompare(a.purchase.at))
}

// + balance = customer owes the shop; − balance = shop owes the customer.
export function balanceLabel(balance: number) {
  if (balance > 0) return 'Balance due to shop'
  if (balance < 0) return 'Advance — shop owes customer'
  return 'No balance due'
}

export { normalizePhone }
