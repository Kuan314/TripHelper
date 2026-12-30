import type { Rates } from './types'
import { evaluate, formatCalc, type CalcState } from './calculator'
import { convert } from './utils'

const COUNTRIES: Record<string, string> = {
  MYR: 'MY', JPY: 'JP', USD: 'US', SGD: 'SG', EUR: 'EU', GBP: 'GB', CNY: 'CN', KRW: 'KR', THB: 'TH', TWD: 'TW',
  AUD: 'AU', HKD: 'HK', IDR: 'ID', VND: 'VN', PHP: 'PH', INR: 'IN', NZD: 'NZ', CAD: 'CA', CHF: 'CH', AED: 'AE',
  SAR: 'SA', TRY: 'TR', BND: 'BN', LAK: 'LA', KHR: 'KH', MOP: 'MO', ZAR: 'ZA', QAR: 'QA',
}

export function currencyFlag(c: string): string {
  const country = COUNTRIES[c]
  return country ? String.fromCodePoint(...[...country].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '🌐'
}

export const currencyList = (home: string, currencies: string[]) => [...new Set([home, ...currencies])]

export function fxConvert(amount: number, from: string, to: string, home: string, rates: Rates): number {
  if (from === to) return amount
  if (rates.base !== home) return NaN
  return convert(amount, from, to, rates)
}

function fractionDigits(c: string) {
  try { return new Intl.NumberFormat('en-MY', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits ?? 2 }
  catch { return 2 }
}

/** Rounded amount for a converted currency, keeping small non-zero amounts visible. */
export function roundedAmount(n: number, c: string): number {
  if (!Number.isFinite(n) || n === 0) return n
  const d = fractionDigits(c)
  const rounded = Number(n.toFixed(d))
  return rounded === 0 ? Number(n.toPrecision(2)) : rounded
}

export function formatAmount(n: number, c: string): string {
  if (!Number.isFinite(n)) return '—'
  const v = roundedAmount(n, c)
  return new Intl.NumberFormat('en-MY', { maximumFractionDigits: v === Number(n.toFixed(fractionDigits(c))) ? fractionDigits(c) : 12 }).format(v)
}

/** Move the keypad input to another currency. Returns null when the current amount can't be converted. */
export function switchInput(calc: CalcState, from: string, to: string, home: string, rates: Rates): CalcState | null {
  if (from === to) return calc
  if (!calc.input) return { input: '' }
  const r = evaluate(calc.input)
  if (!r.ok) return { input: '' }
  const v = fxConvert(r.value, from, to, home, rates)
  if (!Number.isFinite(v)) return null
  return { input: formatCalc(roundedAmount(v, to)).replace('-', '−'), fresh: true }
}
