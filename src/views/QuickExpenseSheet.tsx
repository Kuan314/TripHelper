import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { Sheet } from '../ui'
import { today } from '../utils'

const LAST_CUR_KEY = 'th.lastExpCur'
const LAST_PAYER_KEY = 'th.lastExpPayer'

export default function QuickExpenseSheet({ onClose }: { onClose: () => void }) {
  const { trip, of, save, toHome } = useApp()
  const amountRef = useRef<HTMLInputElement>(null)
  const people = of('travellers')
  const currencies = trip ? [...new Set([...trip.currencies, trip.home])] : ['MYR']
  const defaultCur = (() => {
    try {
      const saved = localStorage.getItem(LAST_CUR_KEY)
      if (saved && currencies.includes(saved)) return saved
    } catch { /* ignore */ }
    return trip?.currencies.find((c) => c !== trip.home) ?? trip?.home ?? 'MYR'
  })()
  const defaultPayer = (() => {
    try {
      const saved = localStorage.getItem(LAST_PAYER_KEY)
      if (saved && people.some((p) => p.id === saved)) return saved
    } catch { /* ignore */ }
    return people[0]?.id ?? ''
  })()

  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState(defaultCur)
  const [paidBy, setPaidBy] = useState(defaultPayer)
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    amountRef.current?.focus()
  }, [])

  if (!trip) return null

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const num = parseFloat(amount)
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter an amount greater than 0.')
      amountRef.current?.focus()
      return
    }
    const home = toHome(num, currency)
    if (!Number.isFinite(home)) {
      setError('No exchange rate yet. Refresh rates in Money → Currency first.')
      return
    }
    if (!people.length) {
      setError('Add a traveller in More → Trip details first.')
      return
    }
    const payer = paidBy || people[0].id
    const perPerson = home / people.length
    const shares = Object.fromEntries(people.map((p) => [p.id, perPerson]))
    save('expenses', {
      tripId: trip!.id,
      title: title.trim() || 'Expense',
      date: today(),
      amount: num,
      currency,
      homeAmount: home,
      paidBy: payer,
      shares,
    })
    try {
      localStorage.setItem(LAST_CUR_KEY, currency)
      localStorage.setItem(LAST_PAYER_KEY, payer)
    } catch { /* ignore */ }
    onClose()
  }

  return (
    <Sheet
      title="Quick expense"
      onClose={onClose}
      footer={
        <button type="submit" form="quick-expense-form" className="btn btn-primary w-full" disabled={!people.length}>
          Save expense
        </button>
      }
    >
      <form id="quick-expense-form" className="grid gap-3" onSubmit={submit}>
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 grid gap-1 text-sm font-medium">
            Amount
            <input
              ref={amountRef}
              className="field text-2xl font-bold"
              type="number"
              inputMode="decimal"
              step="any"
              min="0.01"
              placeholder="0"
              value={amount}
              onChange={(e) => { setAmount(e.target.value); setError('') }}
              required
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Currency
            <select
              className="field text-base font-semibold"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              aria-label="Currency"
            >
              {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>

        <label className="grid gap-1 text-sm font-medium">
          Note <span className="muted inline font-normal">(optional)</span>
          <input
            className="field"
            placeholder="e.g. Ramen, taxi, snacks"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        {people.length > 1 && (
          <div className="grid gap-1">
            <span className="text-sm font-medium">Paid by</span>
            <div className="flex flex-wrap gap-1.5">
              {people.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPaidBy(p.id)}
                  className={`chip ${paidBy === p.id ? 'chip-active' : ''}`}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <p className="muted text-xs">Split equally between all {people.length} travellers.</p>
          </div>
        )}

        {error && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>}
      </form>
    </Sheet>
  )
}
