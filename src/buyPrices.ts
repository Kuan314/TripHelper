import type { BuyItem, HomeMarket, Trip } from './types'
import { money } from './utils'

export const MARKETS: Record<HomeMarket, { name: string; short: string; currency: string }> = {
  MY: { name: 'Malaysia', short: 'Malaysia', currency: 'MYR' },
  SG: { name: 'Singapore', short: 'SG', currency: 'SGD' },
}

export const isHomeMarket = (v: unknown): v is HomeMarket => v === 'MY' || v === 'SG'
export const defaultHomeMarket = (home: string): HomeMarket => (home === 'SGD' ? 'SG' : 'MY')

export function tripHomeMarket(trip: Trip): HomeMarket {
  return isHomeMarket(trip.homeMarket) ? trip.homeMarket : defaultHomeMarket(trip.home)
}

export const oppositeMarket = (m: HomeMarket): HomeMarket => (m === 'MY' ? 'SG' : 'MY')

export function homePriceFor(item: BuyItem, market: HomeMarket): number | undefined {
  return itemHomeMarket(item, market) === market ? item.homePrice : item.otherHomePrice
}

export function itemHomeMarket(item: BuyItem, tripMarket: HomeMarket): HomeMarket {
  return isHomeMarket(item.homeMarket) ? item.homeMarket : tripMarket
}

export function destinationCurrency(trip: Trip): string {
  return trip.currencies.find((c) => c !== trip.home) ?? trip.home
}

export const knownPrice = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0

/** Unambiguous price text: the app's narrow symbols otherwise show SGD, USD and others all as "$". */
export function priceText(n: number, c: string): string {
  if (!Number.isFinite(n)) return 'no rate yet'
  if (c === 'MYR') return money(n, c)
  const digits = new Intl.NumberFormat('en-MY', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits ?? 2
  return c + ' ' + new Intl.NumberFormat('en-MY', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)
}

export interface PriceComparison { text: string; kind: 'good' | 'bad' | 'same' }

function difference(reference: number, actual: number) {
  const diff = reference - actual
  const percent = Math.round((Math.abs(diff) / reference) * 100)
  return { diff, percent, same: Math.abs(diff) < 0.005 }
}

/** Per-item comparisons, all expressed in the trip's home currency. */
export function comparePrices(item: BuyItem, trip: Trip, tripMarket: HomeMarket, toHome: (n: number, from: string) => number) {
  const market = tripMarket
  const marketCurrency = MARKETS[market].currency
  const dest = item.usualCurrency ?? destinationCurrency(trip)
  const homeValue = homePriceFor(item, market)
  const home = knownPrice(homeValue) ? toHome(homeValue, marketCurrency) : NaN
  const usual = knownPrice(item.usualPrice) ? toHome(item.usualPrice, dest) : NaN
  const actual = knownPrice(item.price) ? toHome(item.price, item.currency) : NaN

  let vsHome: PriceComparison | undefined
  let vsUsual: PriceComparison | undefined
  const tripPrice = knownPrice(item.price) ? actual : usual
  if (Number.isFinite(home) && Number.isFinite(tripPrice)) {
    const d = difference(home, tripPrice)
    if (d.same) vsHome = { text: `Same price as ${MARKETS[market].short}`, kind: 'same' }
    else if (d.diff > 0) vsHome = { text: `Save ${priceText(d.diff, trip.home)} (${d.percent}%) vs ${MARKETS[market].short}`, kind: 'good' }
    else vsHome = { text: `Pricier by ${priceText(-d.diff, trip.home)} (${d.percent}%) than ${MARKETS[market].short}`, kind: 'bad' }
  }
  if (Number.isFinite(actual) && Number.isFinite(usual)) {
    const d = difference(usual, actual)
    if (d.same) vsUsual = { text: 'Same as usual trip price', kind: 'same' }
    else if (d.diff > 0) vsUsual = { text: `${priceText(d.diff, trip.home)} (${d.percent}%) below usual trip price`, kind: 'good' }
    else vsUsual = { text: `${priceText(-d.diff, trip.home)} (${d.percent}%) above usual trip price`, kind: 'bad' }
  }
  return { market, marketCurrency, dest, homeValue, home, usual, actual, vsHome, vsUsual }
}
