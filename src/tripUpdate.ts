// "Update this trip from AI": apply a complete schema v2 trip file to an EXISTING trip.
//
// Items in the AI result are matched to existing records so their ids are kept (booking screenshots
// stay attached, and cloud sync stays per record). The result is a list of record writes plus a
// human-readable diff for the preview.
import { COLLS, type Base, type Coll, type Data } from './types'
import { exportTripFile, tripFileToRecords, type RateLookup } from './tripFile'
import type { TripFile } from './tripFileSchema'

export interface UpdateOptions {
  /** Remove days, stops, bookings, buy items, packing items and travellers missing from the AI result. */
  removeMissing: boolean
  /** Remove expenses missing from the AI result (separate, off by default). */
  removeExpenses: boolean
}

export type Area = 'details' | 'days' | 'bookings' | 'buys' | 'expenses' | 'packing' | 'travellers'
export const AREA_LABEL: Record<Area, string> = {
  details: 'Trip details', days: 'Days and stops', bookings: 'Bookings', buys: 'Buy list',
  expenses: 'Expenses', packing: 'Packing', travellers: 'Travellers',
}
export const AREAS: Area[] = ['details', 'days', 'bookings', 'buys', 'expenses', 'packing', 'travellers']

export interface Change { kind: 'added' | 'changed' | 'removed' | 'kept'; text: string }
export interface AreaDiff { area: Area; label: string; changes: Change[] }

export interface UpdatePlan {
  tripId: string
  /** Records to write (new, changed, or tombstoned). */
  writes: { coll: Coll; rec: Base }[]
  areas: AreaDiff[]
  counts: { added: number; changed: number; removed: number; kept: number }
  /** Bookings that will be removed (their screenshots can be deleted). */
  removedBookingIds: string[]
}

type Rec = Base & Record<string, unknown> & { tripId?: string }
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const alive = <T extends Base>(l: T[]) => l.filter((x) => !x.deletedAt)

/** Find an unused existing record matching any of the keys, trying keys in order of strictness. */
function matcher<T extends Rec>(existing: T[]) {
  const used = new Set<string>()
  return (keys: ((x: T) => string)[], values: string[]): T | undefined => {
    for (let k = 0; k < keys.length; k++) {
      const hit = existing.find((x) => !used.has(x.id) && keys[k](x) === values[k])
      if (hit) { used.add(hit.id); return hit }
    }
    return undefined
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Compare fields that the trip file controls; ignore sync stamps and ids. */
function differs(old: Rec, next: Rec, fields: string[]): boolean {
  return fields.some((f) => !same(old[f], next[f]))
}

export function planTripUpdate(
  data: Data,
  tripId: string,
  file: TripFile,
  opts: UpdateOptions,
  toHome?: RateLookup,
  now = Date.now(),
): UpdatePlan {
  const writes: { coll: Coll; rec: Base }[] = []
  const areas = new Map<Area, Change[]>(AREAS.map((a) => [a, []]))
  const add = (a: Area, kind: Change['kind'], text: string) => areas.get(a)!.push({ kind, text })
  const removedBookingIds: string[] = []

  const trip = data.trips.find((t) => t.id === tripId)
  if (!trip) throw new Error('Trip not found')
  const mine = <K extends Exclude<Coll, 'trips'>>(c: K) => alive(data[c] as unknown as Rec[]).filter((x) => x.tripId === tripId) as unknown as Data[K]

  // Fresh records for the AI result, then remap ids to matched existing records.
  const fresh = tripFileToRecords(file, toHome, now).data
  const idMap = new Map<string, string>() // fresh id -> final id
  const stamp = <T extends Base>(r: T, old?: Base): T => ({ ...r, updatedAt: now, ...(old ? {} : {}) })

  /* Trip details */
  const ft = fresh.trips[0]
  const nextTrip = { ...trip, name: ft.name, start: ft.start, end: ft.end, home: ft.home, currencies: ft.currencies, budget: ft.budget, dailyCap: ft.dailyCap, shoppingBudget: ft.shoppingBudget, ...(ft.homeMarket ? { homeMarket: ft.homeMarket } : trip.homeMarket ? { homeMarket: trip.homeMarket } : {}), updatedAt: now }
  const detailFields: [keyof typeof trip, string][] = [['name', 'Name'], ['start', 'Start date'], ['end', 'End date'], ['home', 'Home currency'], ['currencies', 'Currencies'], ['budget', 'Budget'], ['dailyCap', 'Daily cap'], ['shoppingBudget', 'Shopping budget'], ['homeMarket', 'Home market']]
  let detailsChanged = false
  for (const [k, label] of detailFields) {
    if (!same(trip[k], nextTrip[k])) {
      detailsChanged = true
      const fmt = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''))
      add('details', 'changed', `${label}: ${fmt(trip[k]) || '—'} → ${fmt(nextTrip[k]) || '—'}`)
    }
  }
  if (detailsChanged) writes.push({ coll: 'trips', rec: nextTrip })

  /* Travellers (by name) */
  const oldPeople = mine('travellers') as unknown as Rec[]
  const matchPerson = matcher(oldPeople)
  const personMap = new Map<string, string>()
  for (const p of fresh.travellers as unknown as Rec[]) {
    const old = matchPerson([(x) => norm(x.name)], [norm(p.name)])
    const id = old?.id ?? p.id
    personMap.set(p.id, id)
    if (!old) { writes.push({ coll: 'travellers', rec: { ...p, tripId } as unknown as Base }); add('travellers', 'added', String(p.name)) }
    else if (old.name !== p.name) { writes.push({ coll: 'travellers', rec: { ...old, name: p.name, updatedAt: now } as unknown as Base }); add('travellers', 'changed', `${old.name} → ${p.name}`) }
  }
  for (const p of oldPeople) {
    if ([...personMap.values()].includes(p.id)) continue
    if (opts.removeMissing) { writes.push({ coll: 'travellers', rec: { ...p, deletedAt: now, updatedAt: now } as unknown as Base }); add('travellers', 'removed', String(p.name)) }
    else add('travellers', 'kept', String(p.name))
  }
  const personId = (freshId: string) => personMap.get(freshId) ?? ''

  /* Bookings (by title) */
  const oldBookings = mine('bookings') as unknown as Rec[]
  const matchBooking = matcher(oldBookings)
  const bookingMap = new Map<string, string>()
  for (const b of fresh.bookings as unknown as Rec[]) {
    const old = matchBooking([(x) => norm(x.title)], [norm(b.title)])
    const id = old?.id ?? b.id
    bookingMap.set(b.id, id)
    if (!old) { writes.push({ coll: 'bookings', rec: { ...b, tripId } as unknown as Base }); add('bookings', 'added', String(b.title)) }
    else if (differs(old, b, ['title', 'code', 'note'])) {
      writes.push({ coll: 'bookings', rec: { ...old, title: b.title, code: b.code, note: b.note, updatedAt: now } as unknown as Base })
      add('bookings', 'changed', String(b.title))
    }
  }
  for (const b of oldBookings) {
    if ([...bookingMap.values()].includes(b.id)) continue
    if (opts.removeMissing) { writes.push({ coll: 'bookings', rec: { ...b, deletedAt: now, updatedAt: now } as unknown as Base }); removedBookingIds.push(b.id); add('bookings', 'removed', String(b.title)) }
    else add('bookings', 'kept', String(b.title))
  }

  /* Days (by date) */
  const oldDays = mine('days') as unknown as Rec[]
  const matchDay = matcher(oldDays)
  const dayMap = new Map<string, string>() // fresh day id -> final
  const finalDayDate = new Map<string, string>()
  for (const d of fresh.days as unknown as Rec[]) {
    const old = matchDay([(x) => String(x.date)], [String(d.date)])
    const id = old?.id ?? d.id
    dayMap.set(d.id, id)
    finalDayDate.set(id, String(d.date))
    if (!old) { writes.push({ coll: 'days', rec: { ...d, tripId } as unknown as Base }); add('days', 'added', `Day ${d.date}${d.title ? ` · ${d.title}` : ''}`) }
    else if (differs(old, d, ['title', 'transit', 'weather', 'rainPlan'])) {
      writes.push({ coll: 'days', rec: { ...old, title: d.title, transit: d.transit, weather: d.weather, rainPlan: d.rainPlan, updatedAt: now } as unknown as Base })
      add('days', 'changed', `Day ${d.date}${d.title ? ` · ${d.title}` : ''}`)
    }
  }
  const removedDayIds = new Set<string>()
  for (const d of oldDays) {
    if ([...dayMap.values()].includes(d.id)) continue
    if (opts.removeMissing) { writes.push({ coll: 'days', rec: { ...d, deletedAt: now, updatedAt: now } as unknown as Base }); removedDayIds.add(d.id); add('days', 'removed', `Day ${d.date}${d.title ? ` · ${d.title}` : ''}`) }
    else add('days', 'kept', `Day ${d.date}${d.title ? ` · ${d.title}` : ''}`)
  }
  const oldDayDate = new Map(oldDays.map((d) => [d.id, String(d.date)]))

  /* Stops: title+time on the same day, then title on the same day, then title+time anywhere, then title anywhere */
  const oldStops = (mine('stops') as unknown as Rec[]).filter((s) => oldDayDate.has(String(s.dayId)))
  const usedStops = new Set<string>()
  const stopMatched = new Set<string>()
  const findStop = (title: string, time: string, date: string) => {
    const free = oldStops.filter((s) => !usedStops.has(s.id))
    const t = norm(title)
    const tries: ((s: Rec) => boolean)[] = [
      (s) => norm(s.title) === t && String(s.time ?? '') === time && oldDayDate.get(String(s.dayId)) === date,
      (s) => norm(s.title) === t && oldDayDate.get(String(s.dayId)) === date,
      (s) => norm(s.title) === t && !!time && String(s.time ?? '') === time,
      (s) => norm(s.title) === t,
    ]
    for (const f of tries) {
      const hit = free.find(f)
      if (hit) { usedStops.add(hit.id); return hit }
    }
    return undefined
  }
  const freshDayDate = new Map((fresh.days as unknown as Rec[]).map((d) => [d.id, String(d.date)]))
  for (const s of fresh.stops as unknown as Rec[]) {
    const date = freshDayDate.get(String(s.dayId)) ?? ''
    const old = findStop(String(s.title), String(s.time ?? ''), date)
    const dayId = dayMap.get(String(s.dayId)) ?? String(s.dayId)
    const bookingId = s.bookingId ? bookingMap.get(String(s.bookingId)) ?? '' : ''
    const label = `${s.time ? `${s.time} ` : ''}${s.title} (${date})`
    if (!old) {
      writes.push({ coll: 'stops', rec: { ...s, tripId, dayId, bookingId } as unknown as Base })
      add('days', 'added', label)
      continue
    }
    stopMatched.add(old.id)
    const next = { ...old, dayId, order: s.order, time: s.time, title: s.title, place: s.place, bookingId }
    if (differs(old, next as Rec, ['dayId', 'order', 'time', 'title', 'place', 'bookingId'])) {
      writes.push({ coll: 'stops', rec: { ...next, updatedAt: now } as unknown as Base })
      const moved = old.dayId !== dayId ? `, moved from ${oldDayDate.get(String(old.dayId))}` : ''
      const timeChanged = String(old.time ?? '') !== String(s.time ?? '') ? `, was ${old.time || 'no time'}` : ''
      add('days', 'changed', label + moved + timeChanged)
    }
  }
  for (const s of oldStops) {
    if (stopMatched.has(s.id)) continue
    const date = oldDayDate.get(String(s.dayId)) ?? ''
    const label = `${s.time ? `${s.time} ` : ''}${s.title} (${date})`
    // Stops on a day that is kept (not removed) follow the same rule.
    if (opts.removeMissing) { writes.push({ coll: 'stops', rec: { ...s, deletedAt: now, updatedAt: now } as unknown as Base }); add('days', 'removed', label) }
    else add('days', 'kept', label)
  }

  /* Buy list (by name) */
  const oldBuys = mine('buys') as unknown as Rec[]
  const matchBuy = matcher(oldBuys)
  const buyKept = new Set<string>()
  const priceKeys = ['homePrice', 'homeMarket', 'otherHomePrice', 'usualPrice', 'usualCurrency']
  for (const b of fresh.buys as unknown as Rec[]) {
    const old = matchBuy([(x) => norm(x.name)], [norm(b.name)])
    if (!old) { writes.push({ coll: 'buys', rec: { ...b, tripId } as unknown as Base }); add('buys', 'added', String(b.name)); continue }
    buyKept.add(old.id)
    const next: Rec = { ...old, name: b.name, price: b.price, currency: b.currency, qty: b.qty, store: b.store, url: b.url, taxFree: b.taxFree, bought: b.bought, needsReceipt: b.needsReceipt, hasReceipt: b.hasReceipt }
    for (const k of priceKeys) { if (k in b) next[k] = b[k] }
    if (differs(old, next, ['name', 'price', 'currency', 'qty', 'store', 'url', 'taxFree', 'bought', 'needsReceipt', 'hasReceipt', ...priceKeys])) {
      writes.push({ coll: 'buys', rec: { ...next, updatedAt: now } as unknown as Base })
      add('buys', 'changed', String(b.name))
    }
  }
  for (const b of oldBuys) {
    if (buyKept.has(b.id)) continue
    if (opts.removeMissing) { writes.push({ coll: 'buys', rec: { ...b, deletedAt: now, updatedAt: now } as unknown as Base }); add('buys', 'removed', String(b.name)) }
    else add('buys', 'kept', String(b.name))
  }

  /* Expenses (by title + date, then title) */
  const oldExp = mine('expenses') as unknown as Rec[]
  const matchExp = matcher(oldExp)
  const expKept = new Set<string>()
  for (const e of fresh.expenses as unknown as Rec[]) {
    const old = matchExp([(x) => `${norm(x.title)}|${x.date}`, (x) => norm(x.title)], [`${norm(e.title)}|${e.date}`, norm(e.title)])
    const paidBy = personId(String(e.paidBy))
    const shares = Object.fromEntries(Object.entries((e.shares ?? {}) as Record<string, number>).map(([id, v]) => [personId(id) || id, v]))
    if (!old) { writes.push({ coll: 'expenses', rec: { ...e, tripId, paidBy, shares } as unknown as Base }); add('expenses', 'added', `${e.title} (${e.date})`); continue }
    expKept.add(old.id)
    const next = { ...old, title: e.title, date: e.date, amount: e.amount, currency: e.currency, homeAmount: e.homeAmount, paidBy, shares }
    if (differs(old, next as Rec, ['title', 'date', 'amount', 'currency', 'homeAmount', 'paidBy', 'shares'])) {
      writes.push({ coll: 'expenses', rec: { ...next, updatedAt: now } as unknown as Base })
      add('expenses', 'changed', `${e.title} (${e.date})`)
    }
  }
  for (const e of oldExp) {
    if (expKept.has(e.id)) continue
    if (opts.removeExpenses) { writes.push({ coll: 'expenses', rec: { ...e, deletedAt: now, updatedAt: now } as unknown as Base }); add('expenses', 'removed', `${e.title} (${e.date})`) }
    else add('expenses', 'kept', `${e.title} (${e.date})`)
  }

  /* Packing (by name, then name + category) */
  const oldPack = mine('packing') as unknown as Rec[]
  const matchPack = matcher(oldPack)
  const packKept = new Set<string>()
  for (const p of fresh.packing as unknown as Rec[]) {
    const old = matchPack([(x) => norm(x.name)], [norm(p.name)])
    if (!old) { writes.push({ coll: 'packing', rec: { ...p, tripId } as unknown as Base }); add('packing', 'added', String(p.name)); continue }
    packKept.add(old.id)
    const next = { ...old, category: p.category, name: p.name, packed: p.packed }
    if (differs(old, next as Rec, ['category', 'name', 'packed'])) {
      writes.push({ coll: 'packing', rec: { ...next, updatedAt: now } as unknown as Base })
      add('packing', 'changed', String(p.name))
    }
  }
  for (const p of oldPack) {
    if (packKept.has(p.id)) continue
    if (opts.removeMissing) { writes.push({ coll: 'packing', rec: { ...p, deletedAt: now, updatedAt: now } as unknown as Base }); add('packing', 'removed', String(p.name)) }
    else add('packing', 'kept', String(p.name))
  }

  void idMap; void stamp; void finalDayDate; void removedDayIds
  const list = AREAS.map((a) => ({ area: a, label: AREA_LABEL[a], changes: areas.get(a)! }))
  const counts = { added: 0, changed: 0, removed: 0, kept: 0 }
  for (const a of list) for (const c of a.changes) counts[c.kind]++
  return { tripId, writes, areas: list, counts, removedBookingIds }
}

/** Apply writes to a copy of the data. */
export function applyWrites(data: Data, writes: { coll: Coll; rec: Base }[]): Data {
  const out = { ...data }
  for (const c of COLLS) {
    const list = [...(data[c] as Base[])]
    for (const w of writes.filter((x) => x.coll === c)) {
      const i = list.findIndex((x) => x.id === w.rec.id)
      if (i < 0) list.push(w.rec)
      else list[i] = w.rec
    }
    ;(out as unknown as Record<string, unknown>)[c] = list
  }
  return out
}

/** All records of one trip, including tombstones (for the undo snapshot). */
export function tripRecords(data: Data, tripId: string): { coll: Coll; rec: Base }[] {
  const out: { coll: Coll; rec: Base }[] = []
  for (const c of COLLS) for (const r of data[c] as Base[]) {
    const owner = c === 'trips' ? r.id : (r as Base & { tripId?: string }).tripId
    if (owner === tripId) out.push({ coll: c, rec: r })
  }
  return out
}

/**
 * Writes that turn the trip back into the snapshot: snapshot records are restored, and records
 * created after the snapshot are tombstoned.
 */
export function restoreWrites(current: Data, tripId: string, snapshot: { coll: Coll; rec: Base }[], now = Date.now()): { coll: Coll; rec: Base }[] {
  const writes = snapshot.map(({ coll, rec }) => ({ coll, rec: { ...rec, updatedAt: now } }))
  const snapIds = new Set(snapshot.map((s) => `${s.coll}|${s.rec.id}`))
  for (const { coll, rec } of tripRecords(current, tripId)) {
    if (!snapIds.has(`${coll}|${rec.id}`) && !rec.deletedAt) writes.push({ coll, rec: { ...rec, deletedAt: now, updatedAt: now } })
  }
  return writes
}

export { exportTripFile }
