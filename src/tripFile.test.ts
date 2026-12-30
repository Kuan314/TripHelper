import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AI_PROMPT } from './aiPrompt'
import { migrateData } from './migrate'
import { seed } from './seed'
import { appendRecords, exportTripFile, normalizeDate, normalizeTime, parseTripText, tripFileToRecords } from './tripFile'

const sampleText = readFileSync(new URL('../public/sample-trip.json', import.meta.url), 'utf8')

function ok(text: string) {
  const r = parseTripText(text)
  if (!r.ok) throw new Error(JSON.stringify(r.errors))
  return r.trips
}

describe('sample trip', () => {
  it('public/sample-trip.json is the sample Tokyo trip in the new format', () => {
    const [p] = ok(sampleText)
    expect(p.file).toEqual(exportTripFile(seed(), 'tokyo-demo'))
    expect(p.warnings).toEqual([])
  })

  it('round-trips: export -> import -> export gives the same file', () => {
    const [p] = ok(sampleText)
    const { data, tripId } = tripFileToRecords(p.file)
    expect(exportTripFile(data, tripId)).toEqual(p.file)
  })

  it('the prompt asks for JSON only and names the schema version', () => {
    expect(AI_PROMPT).toContain('JSON only')
    expect(AI_PROMPT).toContain('"schemaVersion": 2')
    expect(AI_PROMPT).toContain('YYYY-MM-DD')
    expect(AI_PROMPT).toContain('HH:MM')
  })
})

describe('forgiving parsing', () => {
  it('strips markdown fences and surrounding prose', () => {
    const fence = '```'
    const wrapped = 'Sure! Here is your trip:\n\n' + fence + 'json\n' + sampleText + '\n' + fence + '\nLet me know if you need changes.'
    expect(ok(wrapped)[0].file.trip.name).toBe('Tokyo 5-Day Escape')
    const prose = 'Here you go: ' + sampleText + ' Enjoy!'
    expect(ok(prose)[0].file.trip.days).toHaveLength(5)
  })

  it('accepts trailing commas and comments', () => {
    const messy = '{ // trip\n "schemaVersion": 2, "trip": { "name": "X", "startDate": "2027-03-01", "endDate": "2027-03-02", }, }'
    expect(ok(messy)[0].file.trip.endDate).toBe('2027-03-02')
  })

  it('normalises loose dates and times with warnings', () => {
    expect(normalizeDate('2027/1/2')).toBe('2027-01-02')
    expect(normalizeDate('1 Jan 2027')).toBe('2027-01-01')
    expect(normalizeDate('2027-02-30')).toBeUndefined()
    expect(normalizeTime('9:00')).toBe('09:00')
    expect(normalizeTime('5:30 PM')).toBe('17:30')
    expect(normalizeTime('12:15 am')).toBe('00:15')
    expect(normalizeTime('25:00')).toBeUndefined()
    const [p] = ok(JSON.stringify({ schemaVersion: 2, trip: { name: 'X', startDate: '2027-03-01', endDate: '2027-03-01', homeCurrency: 'myr',
      days: [{ date: '2027-03-01', stops: [{ time: '9am', title: 'Breakfast' }] }] } }))
    expect(p.file.trip.homeCurrency).toBe('MYR')
    expect(p.file.trip.days[0].stops[0].time).toBe('09:00')
    expect(p.warnings.length).toBeGreaterThan(0)
  })

  it('fills in missing days and defaults', () => {
    const [p] = ok(JSON.stringify({ trip: { name: 'X', startDate: '2027-03-01', endDate: '2027-03-03', days: [{ date: '2027-03-02', title: 'Mid' }] } }))
    expect(p.file.trip.days.map((d) => d.date)).toEqual(['2027-03-01', '2027-03-02', '2027-03-03'])
    expect(p.file.trip.travellers).toEqual(['Me'])
    expect(p.file.trip.homeCurrency).toBe('MYR')
  })

  it('reads an old flat backup and converts each trip', () => {
    const trips = ok(JSON.stringify(seed()))
    expect(trips).toHaveLength(1)
    expect(trips[0].source).toBe('legacy-backup')
    expect(trips[0].file).toEqual(exportTripFile(seed(), 'tokyo-demo'))
  })
})

describe('validation errors', () => {
  const bad = (trip: object) => {
    const r = parseTripText(JSON.stringify({ schemaVersion: 2, trip }))
    expect(r.ok).toBe(false)
    return r.ok ? [] : r.errors
  }

  it('reports invalid JSON clearly', () => {
    const r = parseTripText('not json at all')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0].message).toMatch(/valid JSON/)
  })

  it('points at missing and invalid fields', () => {
    const errors = bad({ startDate: '01/02/2027', endDate: '2027-01-01', homeCurrency: 'Yen',
      days: [{ date: '2027-01-01', stops: [{ time: 'noon', title: '' }] }] })
    const paths = errors.map((e) => e.path)
    expect(paths).toContain('trip.name')
    expect(paths).toContain('trip.startDate')
    expect(paths).toContain('trip.homeCurrency')
    expect(paths).toContain('trip.days[0].stops[0].time')
    expect(paths).toContain('trip.days[0].stops[0].title')
  })

  it('rejects end before start, days outside the trip and newer schema versions', () => {
    expect(bad({ name: 'X', startDate: '2027-01-05', endDate: '2027-01-01' }).some((e) => /before start/.test(e.message))).toBe(true)
    expect(bad({ name: 'X', startDate: '2027-01-01', endDate: '2027-01-02', days: [{ date: '2027-01-09' }] }).some((e) => /outside/.test(e.message))).toBe(true)
    const r = parseTripText(JSON.stringify({ schemaVersion: 99, trip: { name: 'X', startDate: '2027-01-01', endDate: '2027-01-01' } }))
    expect(r.ok).toBe(false)
  })
})

describe('importing as a new trip', () => {
  it('never reuses ids, even when the same trip is imported twice', () => {
    const [p] = ok(sampleText)
    const a = tripFileToRecords(p.file)
    const b = tripFileToRecords(p.file)
    expect(a.tripId).not.toBe(b.tripId)
    expect(a.tripId).not.toBe('tokyo-demo')
    const all = appendRecords(appendRecords(seed(), a.data), b.data)
    expect(all.trips.map((t) => t.id)).toEqual(['tokyo-demo', a.tripId, b.tripId])
    const ids = [...all.days, ...all.stops, ...all.bookings].map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
    // Original demo trip untouched
    expect(exportTripFile(all, 'tokyo-demo')).toEqual(exportTripFile(seed(), 'tokyo-demo'))
    // Links inside the new trip point at the new trip's own records
    const dayIds = new Set(all.days.filter((d) => d.tripId === a.tripId).map((d) => d.id))
    const stops = all.stops.filter((s) => s.tripId === a.tripId)
    expect(stops.every((s) => dayIds.has(s.dayId))).toBe(true)
    const bookingIds = new Set(all.bookings.filter((x) => x.tripId === a.tripId).map((x) => x.id))
    expect(stops.filter((s) => s.bookingId).every((s) => bookingIds.has(s.bookingId))).toBe(true)
  })

  it('maps expenses to travellers by name and estimates home amounts', () => {
    const [p] = ok(JSON.stringify({ schemaVersion: 2, trip: { name: 'X', startDate: '2027-01-01', endDate: '2027-01-01', homeCurrency: 'MYR',
      travellers: ['Kuan', 'Alex'],
      expenses: [
        { title: 'Lunch', date: '2027-01-01', amount: 3000, currency: 'JPY', paidBy: 'alex' },
        { title: 'Taxi', date: '2027-01-01', amount: 20, currency: 'MYR', paidBy: 'Kuan', shares: { Kuan: 20 } },
      ] } }))
    const { data } = tripFileToRecords(p.file, (n, from, to) => (from === 'JPY' && to === 'MYR' ? n * 0.03 : NaN))
    const alex = data.travellers.find((t) => t.name === 'Alex')!
    expect(data.expenses[0].paidBy).toBe(alex.id)
    expect(data.expenses[0].homeAmount).toBe(90)
    expect(Object.keys(data.expenses[0].shares)).toHaveLength(2)
    expect(data.expenses[1].shares).toEqual({ [data.travellers[0].id]: 20 })
  })
})

describe('migration of saved data', () => {
  it('loads the old version 1 storage unchanged in content', () => {
    const old = JSON.parse(JSON.stringify(seed()))
    expect(migrateData(old)).toEqual(seed())
  })

  it('repairs missing fields and drops unusable records instead of losing everything', () => {
    const old = JSON.parse(JSON.stringify(seed()))
    delete old.packing
    delete old.trips[0].currencies
    delete old.stops[0].updatedAt
    old.days.push({ id: 'orphan', tripId: 'gone', date: '2027-01-01' })
    old.stops.push(null)
    const m = migrateData(old)
    expect(m.packing).toEqual([])
    expect(m.trips[0].currencies).toEqual([])
    expect(m.stops).toHaveLength(seed().stops.length)
    expect(m.days.some((d) => d.id === 'orphan')).toBe(false)
  })

  it('rejects things that are not TripHelper data', () => {
    expect(() => migrateData({ hello: 'world' })).toThrow()
    expect(() => migrateData([1, 2])).toThrow()
  })
})
