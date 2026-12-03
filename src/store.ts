import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { idbStorage } from './lib/idb'
import { hashPin } from './lib/auth'
import type { Bill, CartLine, Product, Settings, ShopUser, Unit } from './types'
import { demoBills, demoProducts } from './lib/demo'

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
  addCustomToCart: (name: string, unit: Unit, price: number, cost: number, qty?: number) => void
  setQty: (key: string, qty: number) => void
  removeLine: (key: string) => void
  clearCart: () => void
  checkout: (payMethod: Bill['payMethod'], discountType: Bill['discountType'], discountValue: number, customer?: string) => Bill
  updateSettings: (patch: Partial<Settings>) => void
  importAll: (data: { products: Product[]; bills: Bill[]; settings?: Partial<Settings>; billSeq?: number }) => void
  loadDemo: () => void
  clearDemo: () => void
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
  shopName: 'My Shop',
  shopLogo: '',
  receiptTransport: '',
  labelTransport: '',
  phone: '',
  address: '',
  footer: 'Thank you! / شکریہ',
  upiId: '',
  jazzcashAccount: '',
  easypaisaAccount: '',
  bankIban: '',
  bankTitle: '',
  paymentLinkTemplate: '',
  qrImage: '',
  currency: 'PKR',
  language: 'en',
}

// 'g' unit: price is per kg, qty is in grams → amount = qty/1000 × price
// 'rupees' unit: qty IS the rupee amount → amount = qty
export const calcAmount = (l: { qty: number; price: number; unit: Unit }) => {
  const qty = safeNum(l.qty)
  const price = safeNum(l.price)
  const raw = l.unit === 'g' ? (qty / 1000) * price : l.unit === 'rupees' ? qty : qty * price
  return Math.round(raw * 100) / 100
}

export const lineAmount = calcAmount

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      products: [
        { id: 'p1', name: 'Type-C Cable 1m', barcode: '8801001', price: 500, cost: 320, unit: 'piece', active: true },
        { id: 'p2', name: 'Fast Charger 20W', barcode: '8801002', price: 1800, cost: 1300, unit: 'piece', active: true },
        { id: 'p3', name: 'Tempered Glass', barcode: '8801003', price: 400, cost: 200, unit: 'piece', active: true },
        { id: 'p4', name: 'Phone Case', barcode: '8801004', price: 1200, cost: 700, unit: 'piece', active: true },
        { id: 'p5', name: 'TWS Earbuds', barcode: '8801005', price: 2500, cost: 1800, unit: 'piece', active: true },
        { id: 'p6', name: 'Power Bank 10000mAh', barcode: '8801006', price: 5500, cost: 4200, unit: 'piece', active: true },
        { id: 'p7', name: 'Smart Watch', barcode: '8801007', price: 6500, cost: 5000, unit: 'piece', active: true },
        { id: 'p8', name: 'Memory Card 64GB', barcode: '8801008', price: 2200, cost: 1700, unit: 'piece', active: true },
      ],
      cart: [],
      bills: [],
      billSeq: 1,
      demoMode: false,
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
          cost: Math.max(0, safeNum(p.cost)),
          active: true,
        }
        set((s) => ({ products: [...s.products, product] }))
        return product
      },

      updateProduct: (id, patch) =>
        set((s) => ({
          products: s.products.map((p) => {
            if (p.id !== id) return p
            const next = { ...p, ...patch }
            if (patch.name !== undefined) next.name = patch.name.trim()
            if (patch.barcode !== undefined) next.barcode = patch.barcode.trim()
            if (patch.price !== undefined) next.price = Math.max(0, safeNum(patch.price))
            if (patch.cost !== undefined) next.cost = Math.max(0, safeNum(patch.cost))
            return next
          }),
        })),

      deleteProduct: (id) =>
        set((s) => ({ products: s.products.filter((p) => p.id !== id) })),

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
                cost: p.cost,
              },
            ],
          }
        }),

      addCustomToCart: (name, unit, price, cost, qty = 1) =>
        set((s) => ({
          cart: [
            ...s.cart,
            {
              key: uid(),
              name: name.trim(),
              unit,
              qty: Math.max(0.01, safeNum(qty, 1)),
              price: Math.max(0, safeNum(price)),
              cost: Math.max(0, safeNum(cost)),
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

      removeLine: (key) => set((s) => ({ cart: s.cart.filter((l) => l.key !== key) })),

      clearCart: () => set({ cart: [] }),

      checkout: (payMethod, discountType, rawDiscountValue, customer) => {
        const s = get()
        const subtotal = Math.round(s.cart.reduce((a, l) => a + calcAmount(l), 0) * 100) / 100
        let discountValue = Math.max(0, safeNum(rawDiscountValue))
        if (discountType === 'pct') discountValue = Math.min(100, discountValue)
        if (discountType === 'none') discountValue = 0

        let discountAmount = 0
        if (discountType === 'pct') discountAmount = (subtotal * discountValue) / 100
        if (discountType === 'flat') discountAmount = discountValue
        discountAmount = Math.min(Math.round(discountAmount * 100) / 100, subtotal)
        const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100)
        const trimmedCustomer = customer?.trim() || undefined

        const bill: Bill = {
          id: uid(),
          no: Math.max(1, Math.floor(safeNum(s.billSeq, 1))),
          date: new Date().toISOString(),
          items: s.cart.map((l) => ({
            name: l.name,
            qty: l.qty,
            unit: l.unit,
            price: l.price,
            cost: l.cost,
            amount: calcAmount(l),
          })),
          subtotal,
          discountType,
          discountValue,
          discountAmount,
          total,
          payMethod,
          customer: trimmedCustomer,
        }
        set({ bills: [bill, ...s.bills], billSeq: bill.no + 1, cart: [] })
        return bill
      },

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      importAll: (data) =>
        set((s) => {
          const mergedSettings: Settings = {
            ...defaultSettings,
            ...(data.settings ?? {}),
            shopId: data.settings?.shopId || s.settings.shopId,
          }
          const maxNo = data.bills.reduce((m, b) => Math.max(m, Number(b.no) || 0), 0)
          const nextSeq = Math.max(Number(data.billSeq) || 1, maxNo + 1)
          return {
            products: data.products,
            bills: data.bills,
            settings: mergedSettings,
            billSeq: nextSeq,
            cart: [],
            demoMode: false,
            preDemo: null,
          }
        }),

      loadDemo: () => {
        const s = get()
        const preDemo: ShopSnapshot = s.demoMode && s.preDemo
          ? s.preDemo
          : {
              products: s.products,
              bills: s.bills,
              billSeq: s.billSeq,
              settings: s.settings,
            }
        const products = demoProducts()
        const bills = demoBills(products)
        set({
          preDemo,
          products,
          bills,
          cart: [],
          billSeq: bills.length + 1,
          demoMode: true,
          settings: {
            ...defaultSettings,
            shopId: s.settings.shopId,
            language: s.settings.language,
            shopName: 'Al-Barkat General Store',
            phone: '0300-1234567',
            address: 'Main Bazaar, Lahore',
            footer: 'Shukriya! Visit again',
          },
        })
      },

      clearDemo: () => {
        const s = get()
        if (s.preDemo) {
          set({
            products: s.preDemo.products,
            bills: s.preDemo.bills,
            billSeq: s.preDemo.billSeq,
            settings: s.preDemo.settings,
            cart: [],
            demoMode: false,
            preDemo: null,
          })
        } else {
          set({ demoMode: false })
        }
      },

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
      partialize: (state) => ({
        products: state.products,
        cart: state.cart,
        bills: state.bills,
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
