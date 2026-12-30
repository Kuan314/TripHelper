export interface Base { id: string; updatedAt: number; deletedAt?: number }
export type HomeMarket = 'MY' | 'SG'
export interface BuyPrices {
  homePrice?: number // price for one item in the home market
  homeMarket?: HomeMarket // MY = MYR, SG = SGD
  otherHomePrice?: number // saved price for one item in the other home market (MY or SG)
  usualPrice?: number // usual price for one item in the destination
  usualCurrency?: string // destination currency of usualPrice
}
export interface Trip extends Base {
  homeMarket?: HomeMarket
  name: string; start: string; end: string; home: string; currencies: string[]
  budget: number; dailyCap: number; shoppingBudget: number
}
interface Scoped extends Base { tripId: string }
export interface Traveller extends Scoped { name: string }
export interface Day extends Scoped { date: string; title: string; transit: string; weather: string; rainPlan: string }
export interface Stop extends Scoped { dayId: string; order: number; time: string; title: string; place: string; bookingId: string }
export interface BuyItem extends Scoped, BuyPrices {
  name: string; price: number; currency: string; qty: number; store: string; url: string
  taxFree: boolean; bought: boolean; needsReceipt: boolean; hasReceipt: boolean; expenseId: string
}
export interface ReceiptItem { name: string; original: string; qty: number; price: number | null }
export interface ExpenseReceipt { items: ReceiptItem[]; tax?: number; hasImage: boolean }
export interface Expense extends Scoped {
  title: string; date: string; amount: number; currency: string; homeAmount: number
  paidBy: string; shares: Record<string, number> // traveller id -> home currency
  note?: string; receipt?: ExpenseReceipt
}
export interface Booking extends Scoped { title: string; code: string; note: string; hasImage: boolean }
export interface PackItem extends Scoped { category: string; name: string; packed: boolean }
export interface Data {
  version: 1
  trips: Trip[]; travellers: Traveller[]; days: Day[]; stops: Stop[]
  buys: BuyItem[]; expenses: Expense[]; bookings: Booking[]; packing: PackItem[]
}
export type Coll = Exclude<keyof Data, 'version'>
export const COLLS: Coll[] = ['trips', 'travellers', 'days', 'stops', 'buys', 'expenses', 'bookings', 'packing']
export interface Rates { base: string; values: Record<string, number>; fetchedAt: number }
