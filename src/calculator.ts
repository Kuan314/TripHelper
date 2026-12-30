export interface CalcState {
  input: string
  /** The expression that produced the current result, shown until the next key press. */
  previous?: string
  /** The input came from switching currencies: typing a digit starts a new amount. */
  fresh?: boolean
}

export type CalcResult =
  | { ok: true; value: number; incomplete: boolean }
  | { ok: false; error: string }

const isOperator = (k: string) => ['+', '-', '−', '×', '÷', '*', '/'].includes(k)

/** Plain decimal text (never exponent notation), rounded to remove floating-point noise. */
export function formatCalc(value: number): string {
  const n = Number(value.toPrecision(12))
  if (n === 0) return '0'
  const s = String(n).toLowerCase()
  if (!s.includes('e')) return s
  const [mantissa, exponent] = s.split('e')
  const negative = mantissa.startsWith('-')
  const m = negative ? mantissa.slice(1) : mantissa
  const digits = m.replace('.', '')
  const point = 1 + Number(exponent)
  let out: string
  if (point <= 0) out = '0.' + '0'.repeat(-point) + digits
  else if (point >= digits.length) out = digits + '0'.repeat(point - digits.length)
  else out = digits.slice(0, point) + '.' + digits.slice(point)
  return (negative ? '-' : '') + out
}

/**
 * Evaluate + − × ÷ with standard precedence (× and ÷ before + and −), left to right.
 * While typing, a trailing operator may be ignored so the live conversion stays visible.
 */
export function evaluate(expression: string, allowTrailingOperator = true): CalcResult {
  let s = expression.replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/')
  if (!s) return { ok: true, value: 0, incomplete: false }

  let incomplete = false
  if (allowTrailingOperator && /[\d.][+-\/*]$/.test(s)) {
    s = s.slice(0, -1)
    incomplete = true
  }

  let i = 0
  const fail = (message = 'Invalid expression'): never => { throw new Error(message) }
  const checked = (n: number): number => {
    if (!Number.isFinite(n) || Math.abs(n) >= 1e15) return fail('Result is too large')
    return n
  }

  function factor(): number {
    if (s[i] === '-') { i++; return -factor() }
    if (s[i] === '+') { i++; return factor() }
    const m = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(s.slice(i))
    if (!m) return fail()
    i += m[0].length
    return checked(Number(m[0]))
  }

  function term(): number {
    let n = factor()
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i++]
      const right = factor()
      if (op === '/' && right === 0) return fail('Cannot divide by zero')
      n = checked(op === '*' ? n * right : n / right)
    }
    return n
  }

  function sum(): number {
    let n = term()
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i++]
      const right = term()
      n = checked(op === '+' ? n + right : n - right)
    }
    return n
  }

  try {
    if (s.length > 200) return fail('Expression is too long')
    const n = sum()
    if (i !== s.length) return fail()
    return { ok: true, value: Number(n.toPrecision(12)) || 0, incomplete }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Invalid expression' }
  }
}

export const hasBinaryOperator = (input: string) => /[\d.][+−×÷]/.test(input)

export const displayExpression = (input: string) => input.replace(/([\d.])([+−×÷])/g, '$1 $2 ')

export function pressCalc(state: CalcState, key: string): CalcState {
  if (key === 'C') return { input: '' }

  if (key === '=') {
    if (state.previous !== undefined || !hasBinaryOperator(state.input)) return state
    const r = evaluate(state.input, false)
    if (!r.ok) return state
    return { input: formatCalc(r.value).replace('-', '−'), previous: state.input }
  }

  let v = state.input
  if (state.previous !== undefined || state.fresh) {
    // A digit or decimal starts a new calculation; an operator continues from the result.
    if (/^[0-9.]$/.test(key)) v = ''
  }
  let next = v

  if (key === '⌫') {
    next = v.slice(0, -1)
    if (next === '−') next = ''
  } else if (isOperator(key)) {
    if (!v || v === '−') return state
    const op = ({ '*': '×', '/': '÷', '-': '−' } as Record<string, string>)[key] ?? key
    if (isOperator(v[v.length - 1])) next = v.slice(0, -1) + op
    else if (v.length < 100) next = v + op
  } else if (/^[0-9]$/.test(key) || key === '.') {
    const parts = v.split(/([+−×÷])/)
    const current = parts[parts.length - 1]
    const before = v.slice(0, v.length - current.length)
    if (key === '.') {
      if (!current.includes('.') && current.length < 12 && v.length < 100) next = before + (current || '0') + '.'
    } else if (current === '0') {
      next = before + key
    } else if (current.length < 12 && v.length < 100) {
      next = v + key
    }
  } else {
    return state
  }

  // An ignored key should not change anything, except starting a new calculation after equals.
  if (next === state.input && state.previous === undefined) return state
  return { input: next }
}
