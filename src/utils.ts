import type { Rates } from './types'

export const uid = () => crypto.randomUUID()
export const CURRENCIES = ['MYR', 'JPY', 'USD', 'SGD', 'EUR', 'GBP', 'CNY', 'KRW', 'THB', 'TWD', 'AUD', 'HKD', 'IDR']

/** Unambiguous currency display used everywhere: MYR as RM, others as "CODE amount". */
export function money(n: number, cur: string): string {
  if (!Number.isFinite(n)) return 'no rate yet'
  if (cur === 'MYR') {
    return new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR', currencyDisplay: 'symbol' }).format(n)
  }
  const digits = new Intl.NumberFormat('en-MY', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits ?? 2
  return cur + ' ' + new Intl.NumberFormat('en-MY', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)
}

const parse = (iso: string) => new Date(iso + 'T00:00:00')
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const today = () => isoDate(new Date())
export const fmtDate = (iso: string) => parse(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export function fmtRange(a: string, b: string) {
  const x = parse(a), y = parse(b)
  const end = x.getMonth() === y.getMonth() && x.getFullYear() === y.getFullYear() ? String(y.getDate()) : fmtDate(b)
  return `${fmtDate(a)} – ${end}, ${y.getFullYear()}`
}
export function datesBetween(a: string, b: string) {
  const out: string[] = []
  for (const d = parse(a); d <= parse(b) && out.length < 60; d.setDate(d.getDate() + 1)) out.push(isoDate(d))
  return out
}
export const daysUntil = (iso: string) => Math.round((parse(iso).getTime() - parse(today()).getTime()) / 86400000)

/** Convert using rates quoted as "units per 1 base". Returns NaN when a rate is unknown. */
export function convert(amount: number, from: string, to: string, rates: Rates) {
  const per = (c: string) => (c === rates.base ? 1 : (rates.values[c] ?? NaN))
  return (amount / per(from)) * per(to)
}
export const mapsUrl = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`
export const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : undefined)

/** Greedy settle-up: repeatedly match the largest debtor with the largest creditor. */
export function settle(balances: Record<string, number>) {
  const list = Object.entries(balances).map(([id, v]) => ({ id, v: Math.round(v * 100) }))
  const out: { from: string; to: string; amount: number }[] = []
  for (;;) {
    list.sort((a, b) => a.v - b.v)
    const low = list[0], high = list[list.length - 1]
    if (!low || low.v >= 0 || high.v <= 0) return out
    const amt = Math.min(-low.v, high.v)
    out.push({ from: low.id, to: high.id, amount: amt / 100 })
    low.v += amt
    high.v -= amt
  }
}
