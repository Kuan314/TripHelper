import { describe, expect, it } from 'vitest'
import { pressCalc } from './calculator'
import { comparePrices, homePriceFor, priceText, tripHomeMarket } from './buyPrices'
import { money } from './utils'
import { currencyFlag, currencyList, fxConvert, switchInput } from './fx'
import { migrateData } from './migrate'
import { seed } from './seed'
import { exportTripFile, parseTripText, tripFileToRecords } from './tripFile'
import type { BuyItem, Rates } from './types'

const rates: Rates = { base: 'MYR', values: { SGD: 0.3, JPY: 35, USD: 0.22 }, fetchedAt: 1 }

function tripText(trip: object) {
  return JSON.stringify({ schemaVersion: 2, trip: { name: 'Japan', startDate: '2027-01-01', endDate: '2027-01-01', homeCurrency: 'MYR', currencies: ['JPY', 'USD'], ...trip } })
}
function parse(text: string) {
  const r = parseTripText(text)
  if (!r.ok) throw new Error(JSON.stringify(r.errors))
  return r.trips[0].file
}

describe('shared FX calculator', () => {
  it('lists home currency first and every added currency once', () => {
    expect(currencyList('MYR', ['JPY', 'SGD', 'JPY', 'MYR'])).toEqual(['MYR', 'JPY', 'SGD'])
    expect(currencyFlag('MYR')).toBe('🇲🇾')
    expect(currencyFlag('SGD')).toBe('🇸🇬')
  })

  it('converts between any two currencies', () => {
    expect(fxConvert(100, 'MYR', 'JPY', 'MYR', rates)).toBeCloseTo(3500)
    expect(fxConvert(3500, 'JPY', 'SGD', 'MYR', rates)).toBeCloseTo(30)
    expect(fxConvert(5, 'EUR', 'EUR', 'MYR', rates)).toBe(5)
    expect(fxConvert(5, 'EUR', 'MYR', 'MYR', rates)).toBeNaN()
  })

  it('moves an evaluated expression to another currency and starts a new amount when typing', () => {
    const next = switchInput({ input: '1000+2000×2' }, 'JPY', 'MYR', 'MYR', rates)!
    expect(next.input).toBe('142.86')
    expect(pressCalc(next, '7').input).toBe('7')
    expect(pressCalc(next, '+').input).toBe('142.86+')
    expect(pressCalc(next, 'C')).toEqual({ input: '' })
    expect(switchInput({ input: '' }, 'JPY', 'MYR', 'MYR', rates)).toEqual({ input: '' })
    expect(switchInput({ input: '10' }, 'JPY', 'EUR', 'MYR', rates)).toBeNull()
  })
})

describe('buy list comparison prices', () => {
  it('imports and exports Malaysia, Singapore and destination prices', () => {
    const file = parse(tripText({
      homeMarket: 'SG',
      buyList: [
        { name: 'A', price: 900, currency: 'JPY', homePrice: 12, usualPrice: 1000 },
        { name: 'B', price: 10, currency: 'USD', homePrice: 50, homeMarket: 'MY', usualPrice: 11, usualCurrency: 'USD' },
      ],
    }))
    expect(file.trip.homeMarket).toBe('SG')
    expect(file.trip.buyList[0]).toMatchObject({ price: 900, homePrice: 12, homeMarket: 'SG', usualPrice: 1000, usualCurrency: 'JPY' })
    expect(file.trip.buyList[1]).toMatchObject({ price: 10, homePrice: 50, homeMarket: 'MY', usualPrice: 11, usualCurrency: 'USD' })
    const { data, tripId } = tripFileToRecords(file)
    const restored = migrateData(JSON.parse(JSON.stringify(data)))
    expect(exportTripFile(restored, tripId)).toEqual(file)
    const legacy = parse(JSON.stringify(restored))
    expect(legacy.trip.buyList).toEqual(file.trip.buyList)
  })

  it('defaults the home market from the trip home currency and accepts loose market names', () => {
    const my = parse(tripText({ buyList: [{ name: 'A', homePrice: 20 }] }))
    expect(my.trip.buyList[0].homeMarket).toBe('MY')
    const sg = parse(tripText({ homeCurrency: 'SGD', buyList: [{ name: 'A', homePrice: 20 }, { name: 'B', homePrice: 30, homeMarket: 'Malaysia' }] }))
    expect(sg.trip.buyList.map((b) => b.homeMarket)).toEqual(['SG', 'MY'])
  })

  it('keeps old trips and items without comparison prices unchanged', () => {
    const file = parse(tripText({ buyList: [{ name: 'Old', price: 500, currency: 'JPY' }] }))
    const b = file.trip.buyList[0]
    expect(b.price).toBe(500)
    for (const k of ['homePrice', 'homeMarket', 'usualPrice', 'usualCurrency']) expect(b).not.toHaveProperty(k)
    const { data } = tripFileToRecords(file)
    expect(migrateData(data)).toEqual(data)
  })

  it('rejects negative comparison prices and unknown home markets', () => {
    const r = parseTripText(tripText({ homeMarket: 'XX', buyList: [{ name: 'A', homePrice: -1, usualPrice: 'abc', homeMarket: 'FR' }] }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.map((e) => e.path)).toEqual(expect.arrayContaining([
      'trip.homeMarket', 'trip.buyList[0].homePrice', 'trip.buyList[0].usualPrice', 'trip.buyList[0].homeMarket',
    ]))
  })

  it('drops damaged optional comparison values from saved data but keeps the item', () => {
    const d = JSON.parse(JSON.stringify(seed()))
    Object.assign(d.buys[0], { homePrice: '45', homeMarket: 'XX', usualPrice: -4 })
    const b = migrateData(d).buys[0]
    expect(b.name).toBe('Sunscreen')
    expect(b.homePrice).toBe(45)
    expect(b.homeMarket).toBeUndefined()
    expect(b.usualPrice).toBeUndefined()
  })

  it('compares actual, home and usual prices per item in the home currency', () => {
    const d = seed()
    const trip = d.trips[0]
    const toHome = (n: number, c: string) => fxConvert(n, c, trip.home, trip.home, rates)
    const item: BuyItem = { ...d.buys[0], price: 3500, currency: 'JPY', qty: 3, homePrice: 150, homeMarket: 'MY', usualPrice: 4200, usualCurrency: 'JPY' }
    const p = comparePrices(item, trip, 'MY', toHome)
    expect(p.vsHome?.text).toBe('Save ' + priceText(50, 'MYR') + ' (33%) vs Malaysia')
    expect(p.vsUsual?.text).toBe(priceText(20, 'MYR') + ' (17%) below usual trip price')

    const sg = comparePrices({ ...item, homePrice: 24, homeMarket: 'SG' }, trip, 'SG', toHome)
    expect(sg.home).toBeCloseTo(80)
    expect(sg.vsHome?.kind).toBe('bad')
    expect(sg.vsHome?.text).toContain('than SG')

    const noActual = comparePrices({ ...item, price: 0 }, trip, 'MY', toHome)
    expect(noActual.vsHome?.text).toContain('(20%)')
    expect(noActual.vsUsual).toBeUndefined()

    const none = comparePrices({ ...item, homePrice: 0, usualPrice: undefined }, trip, 'MY', toHome)
    expect(none.vsHome).toBeUndefined()
    expect(none.vsUsual).toBeUndefined()

    const missingRate = comparePrices(item, trip, 'MY', () => NaN)
    expect(missingRate.vsHome).toBeUndefined()
  })

  it('chooses the trip market setting before deriving it', () => {
    const d = seed()
    expect(tripHomeMarket({ ...d.trips[0], home: 'SGD' })).toBe('SG')
    expect(tripHomeMarket({ ...d.trips[0], home: 'SGD', homeMarket: 'MY' })).toBe('MY')
  })

  it('keeps Malaysia and Singapore prices separately when switching markets', () => {
    const file = parse(tripText({
      buyList: [{ name: 'A', price: 3500, currency: 'JPY', homePrice: 30, homeMarket: 'SG', otherHomePrice: 120, usualPrice: 3500 }],
    }))
    expect(file.trip.homeMarket).toBe('SG')
    const { data, tripId } = tripFileToRecords(file)
    const restored = migrateData(JSON.parse(JSON.stringify(data)))
    expect(exportTripFile(restored, tripId)).toEqual(file)
    const item = restored.buys[0]
    expect(homePriceFor(item, 'SG')).toBe(30)
    expect(homePriceFor(item, 'MY')).toBe(120)
    const trip = restored.trips[0]
    const c = comparePrices(item, trip, 'MY', (n, from) => fxConvert(n, from, 'MYR', 'MYR', rates))
    expect(c.home).toBe(120)
    expect(c.vsHome?.text).toContain('vs Malaysia')
    expect(c.vsUsual?.kind).toBe('same')
  })
})

describe('unified currency formatting', () => {
  it('uses the same unambiguous format in money() and priceText()', () => {
    expect(money(2700, 'JPY')).toBe(priceText(2700, 'JPY'))
    expect(money(2700, 'JPY')).toBe('JPY 2,700')
    expect(money(12.5, 'SGD')).toBe('SGD 12.50')
    expect(money(50, 'MYR')).toBe(priceText(50, 'MYR'))
    expect(money(NaN, 'JPY')).toBe('no rate yet')
  })
})
