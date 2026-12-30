import { describe, expect, it } from 'vitest'
import { parseAmount, parseReceipt, receiptPrompt, TOTAL_ERROR, type Receipt } from './receipt'
import { friendlyAiError } from './cloud/aiLogic'

const trip = { start: '2027-01-01', end: '2027-01-05', home: 'MYR', currencies: ['MYR', 'JPY', 'THB'] }
const now = '2027-01-03'
const sample = {
  merchant: 'Ichiran Shibuya',
  date: '2027-01-02',
  total: 2180,
  currency: 'JPY',
  tax: 198,
  lineItems: [
    { name: 'Ramen', original: 'ラーメン', qty: 2, price: 1960 },
    { name: 'Green tea', original: 'お茶', qty: 1, price: 220 },
  ],
}
function parse(v: unknown): Receipt {
  const r = parseReceipt(typeof v === 'string' ? v : JSON.stringify(v), trip, now)
  if (!r.ok) throw new Error(r.error)
  return r.receipt
}
const variant = (changes: Record<string, unknown>) => parse({ ...sample, ...changes })

describe('receipt parsing', () => {
  it('reads a complete receipt and summarizes its items', () => {
    expect(parse(sample)).toEqual({
      merchant: 'Ichiran Shibuya', date: '2027-01-02', dateNote: '',
      total: 2180, totalError: '', currency: 'JPY', currencyNote: '', tax: 198,
      items: sample.lineItems, note: '2× Ramen, Green tea',
    })
  })

  it('builds a prompt with the requested fields and the local currency', () => {
    const p = receiptPrompt(trip)
    for (const field of ['merchant', 'date', 'total', 'currency', 'tax', 'lineItems', 'original', 'qty', 'price']) {
      expect(p).toContain('"' + field + '"')
    }
    expect(p).toContain('local currency: JPY')
    expect(p).toContain('final total paid')
  })

  it('accepts fenced JSON and text surrounding the object', () => {
    const fence = String.fromCharCode(96).repeat(3)
    expect(parse(fence + 'json\n' + JSON.stringify(sample) + '\n' + fence).total).toBe(2180)
    expect(parse('Here is your receipt: ' + JSON.stringify(sample)).merchant).toBe(sample.merchant)
  })

  it.each(['', 'not json', '{"merchant": "Shop",', '[]', 'null', '42', '"receipt"', '{}', '{"error":"failed"}',
    '[{"merchant":"Shop","total":10}]', '{"merchant":null,"date":null,"total":null,"lineItems":null}'])(
    'rejects malformed or unrelated response %j', (raw) => {
      const r = parseReceipt(raw, trip, now)
      expect(r.ok).toBe(false)
    })

  it('keeps optional fields optional and ignores invalid line items', () => {
    const r = parse({ merchant: 'Taxi', total: 20, currency: 'THB' })
    expect(r.items).toEqual([])
    expect(r.note).toBe('')
    expect('tax' in r).toBe(false)
    const s = variant({ tax: -2, lineItems: [null, 3, {}, { name: 'Water', qty: 0, price: 'unknown' }, { original: 'パン', price: 100 }] })
    expect(s.tax).toBeUndefined()
    expect(s.items).toEqual([
      { name: 'Water', original: 'Water', qty: 1, price: null },
      { name: 'パン', original: 'パン', qty: 1, price: 100 },
    ])
    expect(variant({ lineItems: 'none' }).items).toEqual([])
  })

  it('shortens the summary for long receipts', () => {
    const items = Array.from({ length: 7 }, (_, i) => ({ name: 'Item ' + (i + 1), qty: 1, price: 1 }))
    expect(variant({ lineItems: items }).note).toBe('Item 1, Item 2, Item 3, Item 4 +3 more')
    expect(variant({ lineItems: [{ name: 'A'.repeat(150), qty: 2, price: 1 }] }).note.length).toBeLessThanOrEqual(120)
  })
})

describe('receipt currency', () => {
  it.each([
    ['thb', 'THB'], [' MYR ', 'MYR'], ['RM', 'MYR'], ['€', 'EUR'], ['£', 'GBP'],
    ['¥', 'JPY'], ['円', 'JPY'], ['฿', 'THB'], ['NT$', 'TWD'], ['S$', 'SGD'],
    ['Japanese yen (JPY)', 'JPY'], ['VND', 'VND'],
  ])('normalizes %s to %s', (input, expected) => {
    const r = variant({ currency: input })
    expect(r.currency).toBe(expected)
    expect(r.currencyNote).toBe('')
  })

  it.each([null, undefined, '', 'unknown', 'XYZ', '12', 123, {}, '__proto__'])('falls back to the local currency for %j', (currency) => {
    const r = variant({ currency })
    expect(r.currency).toBe('JPY')
    expect(r.currencyNote).toContain('JPY')
  })

  it('resolves ambiguous symbols using the trip and falls back to home currency when needed', () => {
    const read = (currency: string, t: typeof trip) => {
      const r = parseReceipt(JSON.stringify({ ...sample, currency }), t, now)
      return r.ok ? r.receipt.currency : ''
    }
    expect(read('¥', { ...trip, currencies: ['CNY'] })).toBe('CNY')
    expect(read('$', { ...trip, currencies: ['SGD'] })).toBe('SGD')
    expect(read('', { ...trip, currencies: ['MYR'] })).toBe('MYR')
    expect(read('', { ...trip, currencies: [] })).toBe('MYR')
  })
})

describe('receipt dates', () => {
  it.each(['2027-01-01', '2027-01-05'])('accepts the trip boundary %s', (date) => {
    expect(variant({ date })).toMatchObject({ date, dateNote: '' })
  })

  it('accepts a date with a time', () => {
    expect(variant({ date: '2027-01-04T19:30:00' }).date).toBe('2027-01-04')
  })

  it.each([null, '', 'yesterday', '2027-02-30', '2026-12-31', '2027-01-06', 123])('defaults %j to today with a note', (date) => {
    const r = variant({ date })
    expect(r.date).toBe(now)
    expect(r.dateNote).toContain('today')
  })

  it('rejects invalid calendar dates and accepts leap days', () => {
    const t = { ...trip, start: '2028-02-01', end: '2028-03-01' }
    const r = parseReceipt(JSON.stringify({ ...sample, date: '2028-02-29' }), t, now)
    expect(r.ok && r.receipt.date).toBe('2028-02-29')
    expect(variant({ date: '2027-02-29' }).dateNote).toContain('Could not read')
  })
})

describe('receipt totals', () => {
  it.each([0, -10, '-5', null, '', 'unreadable', '12 or 15', false, [], [100, 200], 'NaN'])(
    'asks the user to type an invalid total %j and keeps other fields', (total) => {
      const r = variant({ total })
      expect(r.total).toBeNull()
      expect(r.totalError).toBe(TOTAL_ERROR)
      expect(r.merchant).toBe(sample.merchant)
      expect(r.date).toBe(sample.date)
      expect(r.currency).toBe('JPY')
      expect(r.items).toHaveLength(2)
    })

  it.each([
    ['¥2,180', 'JPY', 2180], ['RM 12.50', 'MYR', 12.5], ['12,50 €', 'EUR', 12.5],
    ['1.234,56', 'EUR', 1234.56], ['$1,234.56', 'USD', 1234.56], ['2180円', 'JPY', 2180],
    ['Rp 25.000', 'IDR', 25000], ['1 200', 'THB', 1200], ['１２３', 'JPY', 123], ['0.99', 'USD', 0.99],
  ])('reads printed amount %s', (input, currency, expected) => {
    expect(parseAmount(input, currency)).toBe(expected)
  })

  it.each(['1,2,3', '12.3.4', '.50', 'Infinity', '1e9'])('rejects unreadable amount %s', (input) => {
    expect(parseAmount(input)).toBeNull()
  })

  it('chooses the final amount paid from labelled totals', () => {
    const totals = [
      { label: 'subtotal', amount: 2000 },
      { label: 'final amount paid', amount: 1900 },
      { label: 'total', amount: 2200 },
      { label: 'cash tendered', amount: 5000 },
      { label: 'change', amount: 3100 },
    ]
    expect(variant({ total: totals }).total).toBe(1900)
    expect(parse({ merchant: 'Shop', currency: 'JPY', totals }).total).toBe(1900)
    expect(variant({ total: { subtotal: 100, total: 110, grandTotal: 105, change: 95 } }).total).toBe(105)
    expect(variant({ total: 2200, totals: { amountPaid: 1900, subtotal: 2000 } }).total).toBe(1900)
  })

  it('does not use a subtotal, change or tendered cash as the total', () => {
    const r = parse({ merchant: 'Shop', totals: [{ label: 'Subtotal', amount: 10 }, { label: 'Change', amount: 5 }] })
    expect(r.total).toBeNull()
    expect(r.totalError).toBe(TOTAL_ERROR)
  })
})

describe('receipt AI errors', () => {
  it('reuses offline and free limit messages', () => {
    expect(friendlyAiError(new Error('offline'), false)).toContain('offline')
    expect(friendlyAiError(new Error('429'), true)).toBe('Free AI limit reached, try again later.')
  })
})
