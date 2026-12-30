import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { displayExpression, evaluate, formatCalc, pressCalc, type CalcState } from './calculator'
import { migrateData } from './migrate'
import { seed } from './seed'
import { parseTripText, tripFileToRecords } from './tripFile'
import { convert } from './utils'

const value = (s: string) => {
  const r = evaluate(s)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
const keys = (s: string[], start: CalcState = { input: '' }) => s.reduce(pressCalc, start)
const type = (s: string, start?: CalcState) => keys([...s], start)

describe('FX calculator evaluation', () => {
  it('uses standard operator precedence', () => {
    expect(value('1200 + 850 × 2')).toBe(2900)
    expect(value('100 − 20 ÷ 4')).toBe(95)
    expect(value('2 × 3 + 4 × 5')).toBe(26)
  })

  it('evaluates operators of equal precedence from left to right', () => {
    expect(value('20 − 5 − 3')).toBe(12)
    expect(value('20 − 5 + 3')).toBe(18)
    expect(value('100 ÷ 5 ÷ 2')).toBe(10)
    expect(value('100 ÷ 5 × 2')).toBe(40)
  })

  it('supports ASCII operators, decimals and negative results', () => {
    expect(value('10 + 2.5 * 4 / 2 - 1')).toBe(14)
    expect(value('0.1 + 0.2')).toBe(0.3)
    expect(value('.5 + 1.')).toBe(1.5)
    expect(value('5 − 8')).toBe(-3)
    expect(value('−3 × 2')).toBe(-6)
    expect(value('−3 − 2')).toBe(-5)
  })

  it('handles empty input and unfinished expressions', () => {
    expect(value('')).toBe(0)
    expect(value('0')).toBe(0)
    expect(evaluate('1200+')).toEqual({ ok: true, value: 1200, incomplete: true })
    expect(evaluate('1200+', false)).toMatchObject({ ok: false })
  })

  it('reports division by zero, overflow and invalid input', () => {
    for (const s of ['5 ÷ 0', '5 ÷ 0.0', '0 ÷ 0', '2 + 5 ÷ 0 +']) {
      expect(evaluate(s)).toEqual({ ok: false, error: 'Cannot divide by zero' })
    }
    expect(evaluate('999999999999 × 999999999999')).toEqual({ ok: false, error: 'Result is too large' })
    for (const s of ['1..2', '1××2', 'abc', '1 + alert(1)', '−', '.']) {
      expect(evaluate(s)).toMatchObject({ ok: false })
    }
  })

  it('formats very small and large results without exponent notation', () => {
    expect(formatCalc(0.00000012)).toBe('0.00000012')
    expect(formatCalc(-0.00000012)).toBe('-0.00000012')
    expect(formatCalc(123456789012000)).toBe('123456789012000')
    expect(formatCalc(1 / 3)).toBe('0.333333333333')
    expect(displayExpression('−3×2+1')).toBe('−3 × 2 + 1')
  })
})

describe('FX calculator keypad', () => {
  it('clears, deletes and replaces consecutive operators', () => {
    expect(type('12+⌫').input).toBe('12')
    expect(type('12+×3').input).toBe('12×3')
    expect(type('12+3C')).toEqual({ input: '' })
    expect(type('+').input).toBe('')
    expect(type('05').input).toBe('5')
  })

  it('allows one decimal point per number', () => {
    expect(type('.5.5+1.2.3').input).toBe('0.55+1.23')
  })

  it('applies the length limit to each number, not the whole expression', () => {
    expect(type('1200+850×2').input).toBe('1200+850×2')
    expect(type('12345678901234').input).toBe('123456789012')
    expect(type('123456789012+345').input).toBe('123456789012+345')
  })

  it('finishes with equals, then starts fresh or continues from the result', () => {
    const done = type('1200+850×2=')
    expect(done).toEqual({ input: '2900', previous: '1200+850×2' })
    expect(type('=', done)).toEqual(done)
    expect(type('7', done)).toEqual({ input: '7' })
    expect(type('.5', done)).toEqual({ input: '0.5' })
    expect(type('÷100=', done).input).toBe('29')
    expect(type('⌫', done)).toEqual({ input: '290' })
    expect(type('C', done)).toEqual({ input: '' })
  })

  it('continues from negative and very small results', () => {
    const negative = type('2−5=')
    expect(negative.input).toBe('−3')
    expect(type('×2=', negative).input).toBe('−6')
    expect(type('⌫', negative).input).toBe('')
    const small = type('1÷1000000÷10=')
    expect(small.input).toBe('0.0000001')
    expect(value(small.input)).toBe(0.0000001)
  })

  it('keeps the expression when equals cannot be completed', () => {
    expect(type('8÷0=')).toEqual({ input: '8÷0' })
    expect(type('8+=' )).toEqual({ input: '8+' })
    expect(value(type('8÷0=⌫2=').input)).toBe(4)
  })
})

describe('data from versions with money-changer rates', () => {
  it('still loads old saved trips and imports old trip files', () => {
    const old = JSON.parse(JSON.stringify(seed()))
    old.manual = { 'MYR:JPY': 35 }
    old.trips[0].moneyChangerRate = 35
    const migrated = migrateData(old)
    expect(migrated.stops).toEqual(seed().stops)
    expect(migrated.trips[0].name).toBe(seed().trips[0].name)

    const legacy = parseTripText(JSON.stringify(old))
    expect(legacy.ok).toBe(true)

    const file = JSON.parse(readFileSync(new URL('../public/sample-trip.json', import.meta.url), 'utf8'))
    file.trip.moneyChangerRate = 35
    file.manual = { 'MYR:JPY': 35 }
    const imported = parseTripText(JSON.stringify(file))
    if (!imported.ok) throw new Error(JSON.stringify(imported.errors))
    const { data, tripId } = tripFileToRecords(imported.trips[0].file)
    expect(data.trips.some((t) => t.id === tripId)).toBe(true)
  })

  it('converts using fetched exchange rates', () => {
    expect(convert(3500, 'JPY', 'MYR', { base: 'MYR', values: { MYR: 1, JPY: 35 }, fetchedAt: 1 })).toBe(100)
    expect(convert(1, 'JPY', 'MYR', { base: 'MYR', values: {}, fetchedAt: 0 })).toBeNaN()
  })
})
