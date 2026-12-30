import { describe, expect, it } from 'vitest'
import type { Data } from '../types'
import {
  canEditRole, combineData, dropTrips, fromRecordDocs, inviteLink, newInviteToken, parseInvite,
  pickTrips, toRecordDocs, withoutInvite,
} from './model'

const data: Data = {
  version: 1,
  trips: [
    { id: 'a', updatedAt: 1, name: 'A', start: '2027-01-01', end: '2027-01-02', home: 'MYR', currencies: ['JPY'], budget: 0, dailyCap: 0, shoppingBudget: 0 },
    { id: 'b', updatedAt: 1, name: 'B', start: '2027-01-01', end: '2027-01-02', home: 'MYR', currencies: ['JPY'], budget: 0, dailyCap: 0, shoppingBudget: 0 },
  ],
  travellers: [{ id: 'p1', tripId: 'a', updatedAt: 1, name: 'Me' }, { id: 'p2', tripId: 'b', updatedAt: 1, name: 'You' }],
  days: [], stops: [{ id: 's1', tripId: 'a', updatedAt: 2, deletedAt: 3, dayId: 'd', order: 0, time: '', title: 'Gone', place: '', bookingId: '' }],
  buys: [], expenses: [], bookings: [], packing: [],
}

describe('trip splitting', () => {
  it('picks and drops whole trips including tombstones', () => {
    const a = pickTrips(data, new Set(['a']))
    expect(a.trips.map((t) => t.id)).toEqual(['a'])
    expect(a.travellers.map((t) => t.id)).toEqual(['p1'])
    expect(a.stops).toHaveLength(1)
    const rest = dropTrips(data, new Set(['a']))
    expect(rest.trips.map((t) => t.id)).toEqual(['b'])
    expect(rest.stops).toHaveLength(0)
  })
  it('combines local and cloud trips, cloud winning on the same id', () => {
    const cloud = pickTrips(data, new Set(['a']))
    cloud.trips[0] = { ...cloud.trips[0], name: 'A cloud' }
    const all = combineData(data, cloud)
    expect(all.trips.map((t) => t.name).sort()).toEqual(['A cloud', 'B'])
    expect(all.travellers).toHaveLength(2)
  })
})

describe('record documents', () => {
  it('round-trips records through Firestore documents', () => {
    const a = pickTrips(data, new Set(['a']))
    const docs = toRecordDocs(a)
    expect(docs.map((d) => d.key).sort()).toEqual(['stops__s1', 'travellers__p1', 'trips__a'])
    const back = fromRecordDocs('a', docs.map((d) => ({ key: d.key, data: d.doc })))
    expect(back).toEqual(a)
  })
  it('ignores documents for other trips or bad keys', () => {
    const back = fromRecordDocs('b', [
      { key: 'trips__a', data: { coll: 'trips', tripId: 'a', rec: data.trips[0] } },
      { key: 'junk', data: {} },
      { key: 'trips__b', data: { coll: 'trips', tripId: 'b', rec: data.trips[1] } },
    ])
    expect(back.trips.map((t) => t.id)).toEqual(['b'])
  })
  it('drops undefined fields', () => {
    const docs = toRecordDocs({ ...data, trips: [{ ...data.trips[0], homeMarket: undefined }] })
    expect('homeMarket' in docs.find((d) => d.key === 'trips__a')!.doc.rec).toBe(false)
  })
})

describe('invite links', () => {
  it('builds a link under the GitHub Pages base path', () => {
    expect(inviteLink('https://kuan314.github.io/TripHelper/', { tripId: 'abc-123', token: 'TokenTokenToken1234' }))
      .toBe('https://kuan314.github.io/TripHelper/?invite=abc-123.TokenTokenToken1234')
  })
  it('parses query and hash invites and rejects junk', () => {
    expect(parseInvite('https://kuan314.github.io/TripHelper/?invite=abc-123.TokenTokenToken1234')).toEqual({ tripId: 'abc-123', token: 'TokenTokenToken1234' })
    expect(parseInvite('https://kuan314.github.io/TripHelper/#invite=abc.TokenTokenToken1234')).toEqual({ tripId: 'abc', token: 'TokenTokenToken1234' })
    expect(parseInvite('https://kuan314.github.io/TripHelper/?invite=abc')).toBeUndefined()
    expect(parseInvite('https://kuan314.github.io/TripHelper/?invite=abc.short')).toBeUndefined()
    expect(parseInvite('https://kuan314.github.io/TripHelper/?invite=a/b.TokenTokenToken1234')).toBeUndefined()
    expect(parseInvite('https://kuan314.github.io/TripHelper/')).toBeUndefined()
  })
  it('removes the invite from the URL', () => {
    expect(withoutInvite('https://kuan314.github.io/TripHelper/?invite=abc.TokenTokenToken1234')).toBe('/TripHelper/')
  })
  it('creates unguessable URL-safe tokens', () => {
    const t = new Set(Array.from({ length: 50 }, () => newInviteToken()))
    expect(t.size).toBe(50)
    for (const x of t) expect(x).toMatch(/^[A-Za-z0-9]{22}$/)
  })
})

describe('roles', () => {
  it('only owner and editor can edit', () => {
    expect(canEditRole('owner')).toBe(true)
    expect(canEditRole('editor')).toBe(true)
    expect(canEditRole('viewer')).toBe(false)
    expect(canEditRole(undefined)).toBe(false)
  })
})
