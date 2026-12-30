import { describe, expect, it } from 'vitest'
import { seed } from './seed'
import { exportTripFile } from './tripFile'
import { applyWrites, planTripUpdate, restoreWrites, tripRecords } from './tripUpdate'
import { updatePrompt } from './aiPrompt'
import type { TripFile } from './tripFileSchema'

const data = seed()
const tripId = data.trips.find((t) => !t.deletedAt)!.id
const base = () => structuredClone(exportTripFile(data, tripId)!)
const all = { removeMissing: true, removeExpenses: false }

describe('planTripUpdate', () => {
  it('reports no changes when the AI returns the same trip', () => {
    const p = planTripUpdate(data, tripId, base(), all)
    expect(p.writes).toEqual([])
    expect(p.counts).toEqual({ added: 0, changed: 0, removed: 0, kept: 0 })
  })

  it('changes a stop time and keeps its id', () => {
    const f = base()
    const stop = f.trip.days[0].stops[0]
    const before = data.stops.find((s) => s.tripId === tripId && s.title === stop.title)!
    stop.time = '10:30'
    const p = planTripUpdate(data, tripId, f, all)
    const w = p.writes.filter((x) => x.coll === 'stops')
    expect(w).toHaveLength(1)
    expect(w[0].rec.id).toBe(before.id)
    expect((w[0].rec as { time: string }).time).toBe('10:30')
    expect(p.counts.changed).toBe(1)
  })

  it('adds a new stop and a new booking', () => {
    const f = base()
    f.trip.days[1].stops.push({ time: '19:00', title: 'Dinner at Ichiran', place: 'Ichiran' })
    f.trip.bookings.push({ title: 'Dinner booking', code: 'D1', note: '' })
    const p = planTripUpdate(data, tripId, f, all)
    expect(p.counts.added).toBe(2)
    const next = applyWrites(data, p.writes)
    expect(next.stops.some((s) => s.title === 'Dinner at Ichiran' && s.tripId === tripId)).toBe(true)
  })

  it('keeps booking ids (and screenshots) when a booking is edited', () => {
    const f = base()
    const b = f.trip.bookings[0]
    const old = data.bookings.find((x) => x.tripId === tripId && x.title === b.title)!
    b.note = 'Changed note'
    const p = planTripUpdate(data, tripId, f, all)
    const w = p.writes.find((x) => x.coll === 'bookings')!
    expect(w.rec.id).toBe(old.id)
  })

  it('matches a stop moved to another day and keeps its id', () => {
    const f = base()
    const s = f.trip.days[0].stops.pop()!
    f.trip.days[1].stops.push(s)
    const old = data.stops.find((x) => x.tripId === tripId && x.title === s.title && x.time === s.time)!
    const p = planTripUpdate(data, tripId, f, all)
    const moved = p.writes.find((x) => x.coll === 'stops' && x.rec.id === old.id)
    expect(moved).toBeDefined()
    expect(p.counts.added).toBe(0)
    expect(p.counts.removed).toBe(0)
  })

  it('removes missing items only when asked, and never expenses by default', () => {
    const f: TripFile = base()
    const removedStop = f.trip.days[0].stops.pop()!
    f.trip.expenses = []
    const expenseCount = data.expenses.filter((e) => e.tripId === tripId && !e.deletedAt).length

    const keep = planTripUpdate(data, tripId, f, { removeMissing: false, removeExpenses: false })
    expect(keep.writes.filter((w) => (w.rec as { deletedAt?: number }).deletedAt)).toHaveLength(0)
    expect(keep.counts.kept).toBe(1 + expenseCount)

    const rm = planTripUpdate(data, tripId, f, { removeMissing: true, removeExpenses: false })
    const tomb = rm.writes.filter((w) => (w.rec as { deletedAt?: number }).deletedAt)
    expect(tomb.map((w) => w.coll)).toEqual(['stops'])
    expect((tomb[0].rec as { title: string }).title).toBe(removedStop.title)
    expect(rm.counts.kept).toBe(expenseCount)

    const rmExp = planTripUpdate(data, tripId, f, { removeMissing: true, removeExpenses: true })
    expect(rmExp.writes.filter((w) => w.coll === 'expenses' && (w.rec as { deletedAt?: number }).deletedAt)).toHaveLength(expenseCount)
  })

  it('updates trip details', () => {
    const f = base()
    f.trip.name = 'New name'
    f.trip.budget = 1234
    const p = planTripUpdate(data, tripId, f, all)
    const t = p.writes.find((w) => w.coll === 'trips')!.rec as { id: string; name: string; budget: number }
    expect(t.id).toBe(tripId)
    expect(t.name).toBe('New name')
    expect(p.areas.find((a) => a.area === 'details')!.changes).toHaveLength(2)
  })

  it('restores the snapshot and tombstones records added later', () => {
    const snap = tripRecords(data, tripId)
    const f = base()
    f.trip.days[1].stops.push({ time: '19:00', title: 'Dinner at Ichiran', place: '' })
    f.trip.bookings.shift()
    const after = applyWrites(data, planTripUpdate(data, tripId, f, all).writes)
    const restored = applyWrites(after, restoreWrites(after, tripId, snap))
    const live = <T extends { tripId?: string; deletedAt?: number }>(l: T[]) => l.filter((x) => x.tripId === tripId && !x.deletedAt)
    expect(live(restored.stops).map((s) => s.id).sort()).toEqual(live(data.stops).map((s) => s.id).sort())
    expect(live(restored.bookings).map((s) => s.id).sort()).toEqual(live(data.bookings).map((s) => s.id).sort())
  })
})

describe('updatePrompt', () => {
  it('includes the instructions and the current trip JSON', () => {
    const json = JSON.stringify(base(), null, 2)
    const p = updatePrompt(json)
    expect(p).toContain('COMPLETE updated trip')
    expect(p).toContain('MY CHANGES')
    expect(p).toContain(json)
  })
})
