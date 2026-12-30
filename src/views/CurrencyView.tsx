import { useState } from 'react'
import { useApp } from '../store'
import { CURRENCIES, money } from '../utils'
import { displayExpression, evaluate, formatCalc, hasBinaryOperator, pressCalc, type CalcState } from '../calculator'

const KEYS = [
  '1', '2', '3', '÷',
  '4', '5', '6', '×',
  '7', '8', '9', '−',
  '.', '0', '⌫', '+',
]
const LABELS: Record<string, string> = {
  C: 'Clear', '+': 'Add', '−': 'Subtract', '×': 'Multiply', '÷': 'Divide', '=': 'Equals', '⌫': 'Delete last character', '.': 'Decimal point',
}

export default function Currency() {
  const { trip, save, toHome, fmtHome, rates, refreshRates, rateError, home } = useApp()
  const [cur, setCur] = useState(trip!.currencies[0] ?? home)
  const [calc, setCalc] = useState<CalcState>({ input: '1000' })
  const [taxFree, setTaxFree] = useState(false)
  const input = calc.input
  const result = evaluate(input)
  const amount = result.ok ? result.value : 0
  const net = taxFree ? amount * 0.9 : amount
  const rate = rates.values[cur]
  const press = (k: string) => setCalc((c) => pressCalc(c, k))
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        {trip!.currencies.map((c) => <button key={c} className={`chip ${c === cur ? 'btn-primary' : ''}`} onClick={() => setCur(c)}>{c}</button>)}
        <select aria-label="Add currency" className="chip bg-transparent" value="" onChange={(e) => { save('trips', { id: trip!.id, currencies: [...trip!.currencies, e.target.value] }); setCur(e.target.value) }}>
          <option value="">+ Currency</option>
          {CURRENCIES.filter((c) => c !== home && !trip!.currencies.includes(c)).map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="card text-center">
        <div aria-live="polite" aria-atomic="true" className="break-words [overflow-wrap:anywhere]">
          {calc.previous !== undefined && <p className="muted">{displayExpression(calc.previous)} =</p>}
          <p className={`${input.length > 18 ? 'text-2xl' : 'text-3xl'} font-bold`}>{displayExpression(input) || '0'} {cur}</p>
          {result.ok && hasBinaryOperator(input) && <p className="muted">= {formatCalc(amount)} {cur}</p>}
          {result.ok
            ? <p className="text-2xl">{fmtHome(toHome(amount, cur))}</p>
            : <p role="alert" className="text-lg font-semibold text-red-600 dark:text-red-400">{result.error}</p>}
          {taxFree && result.ok && <p className="font-semibold text-emerald-600">Tax-Free (-10%): {fmtHome(toHome(net, cur))}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {[100, 500, 1000, 3000, 10000].map((n) => <button key={n} className="chip" onClick={() => setCalc({ input: String(n) })}>{n.toLocaleString()}</button>)}
        <button className={`chip ${taxFree ? 'btn-primary' : ''}`} aria-pressed={taxFree} onClick={() => setTaxFree(!taxFree)}>Tax-Free -10%</button>
      </div>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Calculator keypad">
        {KEYS.map((k) => (
          <button key={k} type="button" aria-label={LABELS[k] ?? k}
            className={`btn min-h-14 px-1 py-4 text-xl active:scale-95 ${['+', '−', '×', '÷'].includes(k) ? 'bg-stone-100 font-semibold text-rose-700 dark:bg-stone-800 dark:text-rose-400' : ''}`}
            onClick={() => press(k)}>{k}</button>
        ))}
        <button type="button" aria-label={LABELS.C} className="btn col-span-2 min-h-14 px-1 py-4 text-xl active:scale-95" onClick={() => press('C')}>C</button>
        <button type="button" aria-label={LABELS['=']} className="btn btn-primary col-span-2 min-h-14 px-1 py-4 text-xl active:scale-95" onClick={() => press('=')}>=</button>
      </div>
      <div className="card grid gap-2">
        <p>{rate ? `1 ${home} = ${rate.toFixed(4)} ${cur}` : 'No rate yet'}</p>
        <p className="muted">{rates.fetchedAt ? `Fetched ${new Date(rates.fetchedAt).toLocaleString()}` : 'Never fetched'} · <a className="underline" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates by ExchangeRate-API</a></p>
        {rateError && <p className="text-sm text-red-600">{rateError}</p>}
        <button className="btn" onClick={refreshRates}>Refresh rates</button>
        {result.ok && <p className="muted">Example: {money(net, cur)} → {fmtHome(toHome(net, cur))}</p>}
      </div>
    </div>
  )
}
