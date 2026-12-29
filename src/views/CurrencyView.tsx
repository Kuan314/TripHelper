import { useState } from 'react'
import { useApp } from '../store'
import { CURRENCIES, money } from '../utils'

export default function Currency() {
  const { trip, save, toHome, fmtHome, rates, manual, setManual, refreshRates, rateError, home } = useApp()
  const [cur, setCur] = useState(trip!.currencies[0] ?? home)
  const [input, setInput] = useState('1000')
  const [taxFree, setTaxFree] = useState(false)
  const amount = Number(input) || 0
  const net = taxFree ? amount * 0.9 : amount
  const key = `${home}:${cur}`
  const rate = manual[key] ?? rates.values[cur]
  const press = (k: string) => setInput((v) =>
    k === '⌫' ? v.slice(0, -1) : k === '.' ? (v.includes('.') ? v : `${v || '0'}.`) : v === '0' ? k : (v + k).slice(0, 12))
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
        <p className="text-3xl font-bold">{input || '0'} {cur}</p>
        <p className="text-2xl">{fmtHome(toHome(amount, cur))}</p>
        {taxFree && <p className="font-semibold text-emerald-600">Tax-Free (-10%): {fmtHome(toHome(net, cur))}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {[100, 500, 1000, 3000, 10000].map((n) => <button key={n} className="chip" onClick={() => setInput(String(n))}>{n.toLocaleString()}</button>)}
        <button className={`chip ${taxFree ? 'btn-primary' : ''}`} aria-pressed={taxFree} onClick={() => setTaxFree(!taxFree)}>Tax-Free -10%</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => <button key={k} className="btn py-4 text-xl active:scale-95" onClick={() => press(k)}>{k}</button>)}
      </div>
      <div className="card grid gap-2">
        <p>{rate ? `1 ${home} = ${rate.toFixed(4)} ${cur}${manual[key] ? ' (your rate)' : ''}` : 'No rate yet'}</p>
        <p className="muted">{rates.fetchedAt ? `Fetched ${new Date(rates.fetchedAt).toLocaleString()}` : 'Never fetched'} · <a className="underline" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">Rates by ExchangeRate-API</a></p>
        {rateError && <p className="text-sm text-red-600">{rateError}</p>}
        <label className="muted">Money-changer rate ({cur} per 1 {home})
          <input key={key} className="field" type="number" step="any" min="0" defaultValue={manual[key] ?? ''} onChange={(e) => {
            const next = { ...manual }
            if (+e.target.value > 0) next[key] = +e.target.value
            else delete next[key]
            setManual(next)
          }} />
        </label>
        <button className="btn" onClick={refreshRates}>Refresh rates</button>
        <p className="muted">Example: {money(net, cur)} → {fmtHome(toHome(net, cur))}</p>
      </div>
    </div>
  )
}
