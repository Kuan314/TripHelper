import { describe, expect, it } from 'vitest'
import { computeTripNow, directionsUrl, sortBookingsByDate } from './tripNow'
import type { Booking, Day, Stop, Trip } from './types'

const trip: Trip = {
  id: 't1', updatedAt: 1, name: 'Tokyo Trip', start: '2027-01-01', end: '2027-01-03',
  home: 'MYR', currencies: ['JPY'], budget: 5000, dailyCap: 1000, shoppingBudget: 1000,
}
const days: Day[] = [
  { id: 'd1', tripId: 't1', updatedAt: 1, date: '2027-01-01', title: 'Arrival', transit: '', weather: '', rainPlan: 'Mall' },
  { id: 'd2', tripId: 't1', updatedAt: 1, date: '2027-01-02', title: 'Shibuya', transit: '', weather: '', rainPlan: '' },
  { id: 'd3', tripId: 't1', updatedAt: 1, date: '2027-01-03', title: 'Departure', transit: '', weather: '', rainPlan: '' },
]
const bookings: Booking[] = [
  { id: 'b2', tripId: 't1', updatedAt: 1, title: 'Shibuya Sky', code: 'SKY-99', note: '', hasImage: false },
  { id: 'b1', tripId: 't1', updatedAt: 1, title: 'Flight', code: 'NH802', note: '', hasImage: true },
  { id: 'b3', tripId: 't1', updatedAt: 1, title: 'Unlinked Pass', code: 'JR-01', note: '', hasImage: false },
]
const stops: Stop[] = [
  { id: 's1', tripId: 't1', updatedAt: 1, dayId: 'd1', order: 0, time: '09:00', title: 'Land at Haneda', place: 'Haneda Airport', bookingId: 'b1' },
  { id: 's2', tripId: 't1', updatedAt: 1, dayId: 'd1', order: 1, time: '15:00', title: 'Check in', place: 'Asakusa', bookingId: '' },
  { id: 's3', tripId: 't1', updatedAt: 1, dayId: 'd2', order: 0, time: '10:00', title: 'Shibuya Sky', place: 'Shibuya', bookingId: 'b2' },
]

describe('computeTripNow', () => {
  it('handles before-trip state', () => {
    const r = computeTripNow(trip, days, stops, bookings, new Date('2026-12-30T10:00:00'))
    expect(r.phase).toBe('before')
    expect(r.next?.stop.id).toBe('s1')
    expect(r.next?.booking?.code).toBe('NH802')
    expect(r.next?.countdown).toContain('In 2 days')
  })

  it('handles during-trip state with countdown and rest of today', () => {
    const r = computeTripNow(trip, days, stops, bookings, new Date('2027-01-01T08:15:00'))
    expect(r.phase).toBe('during')
    expect(r.dayNumber).toBe(1)
    expect(r.betweenDays).toBe(false)
    expect(r.next?.stop.id).toBe('s1')
    expect(r.next?.countdown).toBe('In 45m')
    expect(r.restOfToday.map((s) => s.id)).toEqual(['s2'])
  })

  it('handles between-days state when today stops have passed', () => {
    const r = computeTripNow(trip, days, stops, bookings, new Date('2027-01-01T18:00:00'))
    expect(r.phase).toBe('during')
    expect(r.betweenDays).toBe(true)
    expect(r.next?.stop.id).toBe('s3')
    expect(r.next?.countdown).toBe('Tomorrow at 10:00')
    expect(r.restOfToday).toEqual([])
  })

  it('handles after-trip state', () => {
    const r = computeTripNow(trip, days, stops, bookings, new Date('2027-01-05T12:00:00'))
    expect(r.phase).toBe('after')
    expect(r.next).toBeUndefined()
  })
})

describe('directionsUrl & sortBookingsByDate', () => {
  it('builds a Google Maps directions URL', () => {
    expect(directionsUrl('Haneda Airport')).toBe('https://www.google.com/maps/dir/?api=1&destination=Haneda%20Airport')
  })

  it('sorts bookings by linked stop date, flags today, and puts undated last', () => {
    const sorted = sortBookingsByDate(bookings, days, stops, '2027-01-02')
    expect(sorted.map((x) => x.booking.id)).toEqual(['b1', 'b2', 'b3'])
    expect(sorted[0].isToday).toBe(false)
    expect(sorted[1].isToday).toBe(true)
    expect(sorted[2].date).toBeUndefined()
  })
})
