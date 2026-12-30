import { COLLS, type Base, type Coll, type Data } from './types'

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * Bring stored or imported app data up to the current internal shape.
 * Version 1 is the flat, id-linked database the app has always saved in localStorage and exported
 * as a backup. Older saves may miss fields added later or contain damaged records, so fill in
 * defaults and drop records that can't be used, instead of throwing away every trip.
 * Throws only when the input isn't TripHelper data at all.
 */
export function migrateData(input: unknown): Data {
  if (!isObj(input)) throw new Error('Not a TripHelper file')
  const x = input
  if (!(x.version === 1 || x.version === undefined) || !Array.isArray(x.trips)) throw new Error('Not a TripHelper file')
  const out = { version: 1 } as Data
  for (const c of COLLS) {
    const list = Array.isArray(x[c]) ? (x[c] as unknown[]) : []
    const records = list.filter((r): r is Record<string, unknown> => isObj(r) && typeof r.id === 'string' && r.id !== '')
      .map((r) => ({ ...r, updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : 1 }))
    ;(out as unknown as Record<Coll, unknown[]>)[c] = records
  }
  const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)
  const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(+v) ? +v : fallback)

  out.trips = out.trips.map((t) => ({
    ...t,
    name: str(t.name, 'Untitled trip'),
    start: str(t.start),
    end: str(t.end, str(t.start)),
    home: str(t.home, 'MYR'),
    currencies: Array.isArray(t.currencies) ? t.currencies.filter((c) => typeof c === 'string') : [],
    budget: num(t.budget),
    dailyCap: num(t.dailyCap),
    shoppingBudget: num(t.shoppingBudget),
  }))
  const tripIds = new Set(out.trips.map((t) => t.id))
  const scoped = <T extends { tripId: string }>(list: T[]) => list.filter((r) => typeof r.tripId === 'string' && tripIds.has(r.tripId))

  out.travellers = scoped(out.travellers).map((p) => ({ ...p, name: str(p.name, 'Traveller') }))
  out.days = scoped(out.days).map((d) => ({ ...d, date: str(d.date), title: str(d.title), transit: str(d.transit), weather: str(d.weather), rainPlan: str(d.rainPlan) }))
  const dayIds = new Set(out.days.map((d) => d.id))
  out.stops = scoped(out.stops).filter((s) => dayIds.has(s.dayId)).map((s) => ({
    ...s, order: num(s.order), time: str(s.time), title: str(s.title), place: str(s.place), bookingId: str(s.bookingId),
  }))
  out.buys = scoped(out.buys).map((b) => ({
    ...b, name: str(b.name), price: num(b.price), currency: str(b.currency, 'MYR'), qty: num(b.qty, 1), store: str(b.store), url: str(b.url),
    taxFree: !!b.taxFree, bought: !!b.bought, needsReceipt: !!b.needsReceipt, hasReceipt: !!b.hasReceipt, expenseId: str(b.expenseId),
  }))
  out.expenses = scoped(out.expenses).map((e) => ({
    ...e, title: str(e.title), date: str(e.date), amount: num(e.amount), currency: str(e.currency, 'MYR'), homeAmount: num(e.homeAmount),
    paidBy: str(e.paidBy),
    shares: isObj(e.shares) ? Object.fromEntries(Object.entries(e.shares).filter(([, v]) => typeof v === 'number')) as Record<string, number> : {},
  }))
  out.bookings = scoped(out.bookings).map((b) => ({ ...b, title: str(b.title), code: str(b.code), note: str(b.note), hasImage: !!b.hasImage }))
  out.packing = scoped(out.packing).map((p) => ({ ...p, category: str(p.category, 'Other'), name: str(p.name), packed: !!p.packed }))
  return out
}

export type { Base }
