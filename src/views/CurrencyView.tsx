import { useState } from 'react'
import { RefreshIcon } from '../icons'
import { useApp } from '../store'
import { PageHeader } from '../ui'
import { CURRENCIES } from '../utils'
import { displayExpression, evaluate, formatCalc, hasBinaryOperator, pressCalc, type CalcState } from '../calculator'
import { currencyFlag, currencyList, formatAmount, fxConvert, switchInput } from '../fx'

const KEYS = [
  '1', '2', '3', '÷',
  '4', '5', '6', '×',
  '7', '8', '9', '−',
  '.', '0', '⌫', '+',
]
const LABELS: Record<string, string> = {
  C: 'Clear', '+': 'Add', '−': 'Subtract', '×': 'Multiply', '÷': 'Divide', '=': 'Equals', '⌫': 'Delete last character', '.': 'Decimal point',
}

export default function Currency({ embedded = false }: { embedded?: boolean }) {
  const { trip, save, rates, readOnly, refreshRates, rateError, home } = useApp()
  const list = currencyList(home, trip!.currencies)
  const [cur, setCur] = useState(trip!.currencies[0] ?? home)
  const [calc, setCalc] = useState<CalcState>({ input: '1000' })
  const [refreshing, setRefreshing] = useState(false)
  const active = list.includes(cur) ? cur : home
  const input = calc.input
  const result = evaluate(input)
  const amount = result.ok ? result.value : 0
  const press = (k: string) => setCalc((c) => pressCalc(c, k))
  const available = CURRENCIES.filter((c) => !list.includes(c))

  function select(c: string) {
    if (c === active) return
    const next = switchInput(calc, active, c, home, rates)
    if (!next) return
    setCur(c)
    setCalc(next)
  }

  function removeCurrency(c: string) {
    if (c === home) return
    if (c === active) {
      setCalc(switchInput(calc, active, home, home, rates) ?? { input: '' })
      setCur(home)
    }
    save('trips', { id: trip!.id, currencies: trip!.currencies.filter((x) => x !== c) })
  }

  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try { await refreshRates() } finally { setRefreshing(false) }
  }

  const hasRates = rates.base === home && rates.fetchedAt > 0
  const updated = hasRates ? new Date(rates.fetchedAt) : null
  const status = rateError ? (hasRates ? 'Saved rates' : 'No rates')
    : updated ? updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''

  return (
    <div className="grid gap-3">
      {!embedded && (
        <PageHeader
          title="Currency"
          action={
            <div className="flex items-center gap-2">
              {status && <span className="text-xs text-stone-500 dark:text-stone-400" title={rateError || updated?.toLocaleString()} aria-live="polite">{status}</span>}
              <button
                type="button"
                className="btn"
                aria-label="Refresh rates"
                title={rateError || (updated ? 'Rates updated ' + updated.toLocaleString() : 'Refresh rates')}
                disabled={refreshing}
                onClick={refresh}
              >
                <RefreshIcon className={refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
                Refresh
              </button>
            </div>
          }
        />
      )}

      <div className="card divide-y divide-stone-200 !p-0 dark:divide-stone-800" aria-label="Currencies" aria-live="polite">
        {list.map((c) => {
          const selected = c === active
          const value = fxConvert(amount, active, c, home, rates)
          const canSelect = selected || switchInput(calc, active, c, home, rates) !== null
          return (
            <div key={c} className={'flex items-center first:rounded-t-2xl last:rounded-b-2xl ' + (selected ? 'bg-rose-50 ring-2 ring-inset ring-rose-600 dark:bg-rose-950/40 dark:ring-rose-500' : '')}>
              <button
                type="button"
                aria-pressed={selected}
                aria-label={'Enter amount in ' + c}
                disabled={!canSelect}
                className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left disabled:opacity-60"
                onClick={() => select(c)}
              >
                <span aria-hidden="true" className="shrink-0 text-2xl leading-none">{currencyFlag(c)}</span>
                <span className="shrink-0 font-semibold">{c}</span>
                <span className="min-w-0 flex-1 text-right [overflow-wrap:anywhere]">
                  {selected ? (
                    <>
                      <span className={'block font-bold ' + (input.length > 12 ? 'text-lg' : 'text-2xl')}>{displayExpression(input) || '0'}</span>
                      {result.ok && hasBinaryOperator(input) && <span className="muted block">= {formatCalc(amount).replace('-', '−')}</span>}
                    </>
                  ) : (
                    <span className={'block ' + (formatAmount(value, c).length > 12 ? 'text-lg' : 'text-2xl')}>{result.ok ? formatAmount(value, c) : '—'}</span>
                  )}
                </span>
              </button>
              {c !== home && !readOnly ? (
                <button
                  type="button"
                  aria-label={'Remove ' + c}
                  className="mr-1 flex h-10 w-9 shrink-0 items-center justify-center rounded-lg text-lg text-stone-400 hover:text-rose-600"
                  onClick={() => removeCurrency(c)}
                >
                  ×
                </button>
              ) : (
                <span aria-hidden="true" className="mr-1 w-9 shrink-0" />
              )}
            </div>
          )
        })}
      </div>
      {!result.ok && <p role="alert" className="text-center text-sm font-semibold text-red-600 dark:text-red-400">{result.error}</p>}

      {available.length > 0 && !readOnly && (
        <select
          aria-label="Add currency"
          className="field"
          value=""
          onChange={(e) => {
            const c = e.target.value
            if (c && !list.includes(c)) save('trips', { id: trip!.id, currencies: [...trip!.currencies, c] })
          }}
        >
          <option value="">+ Add currency</option>
          {available.map((c) => <option key={c} value={c}>{currencyFlag(c)} {c}</option>)}
        </select>
      )}

      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Calculator keypad">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={LABELS[k] ?? k}
            className={'btn min-h-12 px-1 py-2 text-xl active:scale-95 ' + (['+', '−', '×', '÷'].includes(k) ? 'bg-stone-100 font-semibold text-rose-700 dark:bg-stone-800 dark:text-rose-400' : '')}
            onClick={() => press(k)}
          >
            {k}
          </button>
        ))}
        <button type="button" aria-label={LABELS.C} className="btn col-span-2 min-h-12 px-1 py-2 text-xl active:scale-95" onClick={() => press('C')}>C</button>
        <button type="button" aria-label={LABELS['=']} className="btn btn-primary col-span-2 min-h-12 px-1 py-2 text-xl active:scale-95" onClick={() => press('=')}>=</button>
      </div>
    </div>
  )
}
