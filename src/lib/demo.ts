import type { Bill, Product } from '../types'

// Al-Barkat General Store — kirana essentials
const PRODUCTS: Omit<Product, 'id' | 'active'>[] = [
  { name: '📱 iPhone 15', barcode: '7701001', price: 385000, cost: 365000, unit: 'piece' },
  { name: '📱 Samsung A55', barcode: '7701002', price: 145000, cost: 132000, unit: 'piece' },
  { name: '📱 Xiaomi Redmi Note 13', barcode: '7701003', price: 62000, cost: 56000, unit: 'piece' },
  { name: '📱 Infinix Note 40', barcode: '7701004', price: 48000, cost: 43000, unit: 'piece' },
  { name: '📱 Tecno Spark 20', barcode: '7701005', price: 35000, cost: 31000, unit: 'piece' },
  { name: '📱 Itel S23', barcode: '7701006', price: 28000, cost: 24500, unit: 'piece' },
  { name: '🔌 Charger 20W', barcode: '7701007', price: 1800, cost: 1300, unit: 'piece' },
  { name: '🔌 Charger 33W Fast', barcode: '7701008', price: 2800, cost: 2100, unit: 'piece' },
  { name: '🔌 Type-C Cable 1m', barcode: '7701009', price: 500, cost: 320, unit: 'piece' },
  { name: '🔌 Type-C Cable 2m', barcode: '7701010', price: 700, cost: 450, unit: 'piece' },
  { name: '🎧 Earbuds Wireless', barcode: '7701011', price: 2500, cost: 1800, unit: 'piece' },
  { name: '🎧 Earbuds TWS Pro', barcode: '7701012', price: 4500, cost: 3400, unit: 'piece' },
  { name: '📱 Phone Case iPhone', barcode: '7701013', price: 1200, cost: 700, unit: 'piece' },
  { name: '📱 Phone Case Samsung', barcode: '7701014', price: 1100, cost: 650, unit: 'piece' },
  { name: '🛡️ Tempered Glass', barcode: '7701015', price: 400, cost: 200, unit: 'piece' },
  { name: '🔋 Power Bank 10000mAh', barcode: '7701016', price: 5500, cost: 4200, unit: 'piece' },
  { name: '🔋 Power Bank 20000mAh', barcode: '7701017', price: 8500, cost: 6600, unit: 'piece' },
  { name: '⌚ Smart Watch', barcode: '7701018', price: 6500, cost: 5000, unit: 'piece' },
  { name: '⌚ Smart Band', barcode: '7701019', price: 1800, cost: 1200, unit: 'piece' },
  { name: '📱 Memory Card 64GB', barcode: '7701020', price: 2200, cost: 1700, unit: 'piece' },
  { name: '💾 Flash Drive 32GB', barcode: '7701021', price: 1200, cost: 850, unit: 'piece' },
  { name: '🔊 Bluetooth Speaker', barcode: '7701022', price: 3500, cost: 2600, unit: 'piece' },
  { name: '📱 Selfie Stick', barcode: '7701023', price: 1500, cost: 1000, unit: 'piece' },
  { name: '📱 Mobile Holder Car', barcode: '7701024', price: 1200, cost: 800, unit: 'piece' },
  { name: '🔌 Car Charger', barcode: '7701025', price: 1500, cost: 1000, unit: 'piece' },
  { name: '🖥️ Screen Guard Privacy', barcode: '7701026', price: 600, cost: 350, unit: 'piece' },
  { name: '📱 Back Cover Wallet', barcode: '7701027', price: 1800, cost: 1200, unit: 'piece' },
  { name: '🔌 USB Hub 4-Port', barcode: '7701028', price: 2500, cost: 1900, unit: 'piece' },
  { name: '💻 Laptop Stand', barcode: '7701029', price: 2800, cost: 2000, unit: 'piece' },
  { name: '⌨️ Wireless Keyboard', barcode: '7701030', price: 3200, cost: 2400, unit: 'piece' },
  { name: '🖱️ Wireless Mouse', barcode: '7701031', price: 2200, cost: 1600, unit: 'piece' },
  { name: '📱 Tablet 10"', barcode: '7701032', price: 45000, cost: 40000, unit: 'piece' },
  { name: '📱 Smartwatch Ultra', barcode: '7701033', price: 12000, cost: 9500, unit: 'piece' },
  { name: '🔌 Wireless Charger', barcode: '7701034', price: 2200, cost: 1500, unit: 'piece' },
  { name: '🎤 Clip-on Mic', barcode: '7701035', price: 3000, cost: 2200, unit: 'piece' },
  { name: '🎧 Headphones Wired', barcode: '7701036', price: 1200, cost: 800, unit: 'piece' },
  { name: '📱 Screen Protector 9H', barcode: '7701037', price: 500, cost: 280, unit: 'piece' },
  { name: '🔌 Adapter EU UK', barcode: '7701038', price: 800, cost: 500, unit: 'piece' },
  { name: '🧹 Phone Cleaning Kit', barcode: '7701039', price: 700, cost: 400, unit: 'piece' },
  { name: '📱 Mobile Ring Holder', barcode: '7701040', price: 600, cost: 350, unit: 'piece' },
  { name: '🔋 Battery Health Check', barcode: '7701041', price: 0, cost: 0, unit: 'piece' },
]

const uid = () => Math.random().toString(36).slice(2, 10)
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]

export function demoProducts(): (Product & { id: string })[] {
  return PRODUCTS.map((p, i) => ({ ...p, id: `demo-p${i + 1}`, active: true }))
}

export function demoBills(products: Product[], count = 280): Bill[] {
  const bills: Bill[] = []
  for (let i = 0; i < count; i++) {
    const daysAgo = Math.floor(Math.pow(Math.random(), 1.4) * 30)
    const date = new Date(Date.now() - daysAgo * 86400000 - Math.random() * 3600000)
    const nItems = 1 + Math.floor(Math.random() * 5)
    const used = new Set<string>()
    const items: Bill['items'] = []
    let subtotal = 0
    for (let j = 0; j < nItems; j++) {
      const p = pick(products)
      if (used.has(p.name)) continue
      used.add(p.name)
      let qty = 1
      let amount: number
      if (p.unit === 'kg') { qty = Math.round((0.5 + Math.random() * 4) * 100) / 100; amount = Math.round(qty * p.price * 100) / 100 }
      else if (p.unit === 'g') { qty = Math.round((200 + Math.random() * 2000) / 50) * 50; amount = Math.round((qty / 1000) * p.price * 100) / 100 }
      else { amount = p.price; qty = 1 }
      items.push({ name: p.name, qty, unit: p.unit, price: p.price, cost: p.cost, amount })
      subtotal += amount
    }
    if (!items.length) continue
    subtotal = Math.round(subtotal * 100) / 100
    const hasDiscount = Math.random() < 0.35
    const discountType: Bill['discountType'] = hasDiscount ? (Math.random() < 0.5 ? 'pct' : 'flat') : 'none'
    const discountValue = discountType === 'pct' ? pick([5, 10, 15]) : discountType === 'flat' ? pick([20, 50, 100]) : 0
    const discountAmount = discountType === 'pct' ? Math.round(subtotal * discountValue) / 100 : Math.min(discountValue, subtotal)
    const total = Math.round((subtotal - discountAmount) * 100) / 100
    const r = Math.random()
    const payMethod: Bill['payMethod'] = r < 0.55 ? 'cash' : r < 0.9 ? 'qr' : 'credit'
    bills.push({
      id: uid(), no: 0, date: date.toISOString(), items, subtotal,
      discountType, discountValue, discountAmount, total, payMethod,
      customer: payMethod === 'credit' ? pick(['Ahmed Raza', 'Bilal Khan', 'Usman Tariq', 'Hassan Ali', '']) : undefined,
    })
  }
  bills.sort((a, b) => a.date.localeCompare(b.date))
  bills.forEach((b, i) => (b.no = i + 1))
  return bills.reverse()
}
