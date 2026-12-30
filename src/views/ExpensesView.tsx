import { useState } from 'react'
import { useApp } from '../store'
import { Meter, onForm } from '../ui'
import { datesBetween, fmtDate, money, settle, today } from '../utils'

export default function Expenses() {
  const { trip, of, save, remove, toHome, fmtHome } = useApp()
  const [custom, setCustom] = useState(false)
  const people = of('travellers')
  const list = of('expenses').sort((a, b) => b.date.localeCompare(a.date))
  const total = list.reduce((n, e) => n + e.homeAmount, 0)
  const name = (id: string) => of('travellers').find((p) => p.id === id)?.name ?? '(removed)'
  const balances: Record<string, number> = {}
  for (const e of list) {
    balances[e.paidBy] = (balances[e.paidBy] ?? 0) + e.homeAmount
    for (const [id, v] of Object.entries(e.shares)) balances[id] = (balances[id] ?? 0) - v
  }
  const transfers = settle(balances)
  return (
    <div className="grid gap-3">
      <div className="card grid gap-2">
        <Meter label="Trip budget" value={total} max={trip!.budget} text={`${fmtHome(total)} / ${fmtHome(trip!.budget)}`} />
        {datesBetween(trip!.start, trip!.end).map((d) => {
          const v = list.filter((e) => e.date === d).reduce((n, e) => n + e.homeAmount, 0)
          return <Meter key={d} label={fmtDate(d)} value={v} max={trip!.dailyCap} text={fmtHome(v)} />
        })}
      </div>
      <div className="card">
        <p className="font-semibold">Who owes whom</p>
        {transfers.length ? transfers.map((t) => <p key={t.from + t.to}>{name(t.from)} → {name(t.to)} {fmtHome(t.amount)}</p>) : <p className="muted">All settled.</p>}
      </div>
      <form className="card grid gap-2" onSubmit={(e) => {
        const form = e.currentTarget
        onForm((v) => {
          const amount = +v.amount
          const home = toHome(amount, v.currency)
          if (!Number.isFinite(home)) return alert('No exchange rate yet. Refresh rates in FX first.')
          const inSplit = people.filter((p) => (custom ? +v[`share-${p.id}`] > 0 : v[`in-${p.id}`]))
          if (!inSplit.length) return alert('Pick who shares this.')
          const sum = custom ? inSplit.reduce((n, p) => n + +v[`share-${p.id}`], 0) : inSplit.length
          if (custom && Math.abs(sum - amount) > 0.01) return alert(`Shares add to ${sum}, not ${amount}.`)
          const shares = Object.fromEntries(inSplit.map((p) => [p.id, (home * (custom ? +v[`share-${p.id}`] : 1)) / sum]))
          save('expenses', { tripId: trip!.id, title: v.title, date: v.date, amount, currency: v.currency, homeAmount: home, paidBy: v.paidBy, shares })
          form.reset()
        })(e)
      }}>
        <p className="font-semibold">Add expense</p>
        <input className="field" name="title" placeholder="What" required />
        <div className="flex gap-2">
          <input className="field" type="number" step="any" min="0.01" name="amount" placeholder="Amount" required />
          <select className="field" name="currency" aria-label="Currency">{[...trip!.currencies, trip!.home].map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <input className="field" type="date" name="date" aria-label="Date" defaultValue={today()} required />
        <label>Paid by<select className="field" name="paidBy">{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="flex gap-2"><input type="checkbox" checked={custom} onChange={() => setCustom(!custom)} />Custom split</label>
        {people.map((p) => custom
          ? <label key={p.id}>{p.name}’s share<input className="field" type="number" step="any" min="0" name={`share-${p.id}`} /></label>
          : <label key={p.id} className="flex gap-2"><input type="checkbox" name={`in-${p.id}`} defaultChecked />{p.name}</label>)}
        <button className="btn btn-primary" disabled={!people.length}>Add</button>
      </form>
      {list.map((e) => (
        <div key={e.id} className="card flex items-center justify-between gap-2">
          <div><p className="font-semibold">{e.title}</p><p className="muted">{fmtDate(e.date)} · {money(e.amount, e.currency)} · {name(e.paidBy)} paid</p></div>
          <div className="text-right"><p>{fmtHome(e.homeAmount)}</p><button className="muted underline" onClick={() => confirm(`Delete “${e.title}”?`) && remove('expenses', e.id)}>Delete</button></div>
        </div>
      ))}
    </div>
  )
}
