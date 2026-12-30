import { useState } from 'react'
import { useApp } from '../store'
import type { BuyItem, HomeMarket } from '../types'
import BuyPrices, { MarketChoice } from './BuyPrices'
import { MARKETS, destinationCurrency, tripHomeMarket } from '../buyPrices'
import { Meter, onForm } from '../ui'
import { money, safeUrl, today, uid } from '../utils'

const FILTERS = ['All', 'To Buy', 'Bought', 'Tax-Free', 'Needs Receipt'] as const

export default function BuyList() {
  const { trip, of, save, remove, toHome, fmtHome } = useApp()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')
  const items = of('buys')
  // Japan's consumption tax is 10%; the estimate assumes the listed price includes it.
  const total = (i: BuyItem) => i.price * i.qty
  const saving = (i: BuyItem) => (i.taxFree ? total(i) - total(i) / 1.1 : 0)
  const sum = (list: BuyItem[], f: (i: BuyItem) => number) => list.reduce((n, i) => n + toHome(f(i), i.currency), 0)
  const spent = sum(items.filter((i) => i.bought), (i) => total(i) - saving(i))
  const market = tripHomeMarket(trip!)
  const destination = destinationCurrency(trip!)
  const destinations = [...new Set(trip!.currencies.filter((c) => c !== trip!.home))]

  function changeMarket(m: HomeMarket) {
    if (m === market) return
    // Keep every saved price attached to the currency in which it was entered.
    const changed = items.filter((i) => !i.homeMarket && (i.homePrice !== undefined || i.otherHomePrice !== undefined))
    if (changed.length) save('buys', ...changed.map((i) => ({ id: i.id, homeMarket: market })))
    save('trips', { id: trip!.id, homeMarket: m })
  }

  const shown = items.filter((i) => filter === 'All' || (filter === 'To Buy' ? !i.bought : filter === 'Bought' ? i.bought : filter === 'Tax-Free' ? i.taxFree : i.needsReceipt && !i.hasReceipt))

  function log(i: BuyItem) {
    const home = toHome(total(i) - saving(i), i.currency)
    if (!Number.isFinite(home)) return alert('No exchange rate yet. Refresh rates in FX first.')
    const people = of('travellers')
    const paidBy = people[0]?.id ?? ''
    const id = uid()
    save('expenses', { id, tripId: trip!.id, title: i.name, date: today(), amount: total(i) - saving(i), currency: i.currency, homeAmount: home, paidBy, shares: { [paidBy]: home } })
    save('buys', { id: i.id, expenseId: id })
  }
  return (
    <div className="grid gap-3">
      <div className="card grid gap-2">
        <Meter label="Shopping budget" value={spent} max={trip!.shoppingBudget} text={`${fmtHome(spent)} / ${fmtHome(trip!.shoppingBudget)}`} />
        <p className="muted">Estimated Tax-Free savings: {fmtHome(sum(items, saving))}</p>
      </div>
      <div className="card grid gap-2 !p-3">
        <p className="text-sm font-medium">Compare with home prices in</p>
        <MarketChoice value={market} onChange={changeMarket} />
      </div>
      <div className="flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => <button key={f} className={`chip ${f === filter ? 'btn-primary' : ''}`} onClick={() => setFilter(f)}>{f}</button>)}
      </div>
      {shown.map((i) => (
        <div key={i.id} className="card">
          <label className="flex gap-2 font-semibold"><input type="checkbox" checked={i.bought} onChange={() => save('buys', { id: i.id, bought: !i.bought })} />{i.name} × {i.qty}</label>
          <p>{money(total(i), i.currency)} ≈ {fmtHome(toHome(total(i), i.currency))}</p>
          <p className="muted">{i.store}{i.taxFree && ` · Tax-Free saves ~${money(saving(i), i.currency)}`}</p>
          <BuyPrices item={i} market={market} />
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            {i.needsReceipt && <label className="flex gap-1"><input type="checkbox" checked={i.hasReceipt} onChange={() => save('buys', { id: i.id, hasReceipt: !i.hasReceipt })} />Receipt kept</label>}
            {safeUrl(i.url) && <a className="btn" href={safeUrl(i.url)} target="_blank" rel="noreferrer">Store link</a>}
            {i.bought && (of('expenses').some((e) => e.id === i.expenseId) ? <span className="muted">Logged</span> : <button className="btn" onClick={() => log(i)}>Log expense</button>)}
            <button className="btn" onClick={() => confirm(`Delete “${i.name}”?`) && remove('buys', i.id)}>Delete</button>
          </div>
        </div>
      ))}
      <form className="card grid gap-2" onSubmit={(e) => {
        const form = e.currentTarget
        onForm((v) => {
          save('buys', { tripId: trip!.id, name: v.name, price: +v.price, qty: +v.qty, currency: v.currency, store: v.store, url: v.url, taxFree: !!v.taxFree, needsReceipt: !!v.needsReceipt, bought: false, hasReceipt: false, expenseId: '',
            ...(Number(v.homePrice) > 0 ? { homePrice: Number(v.homePrice), homeMarket: market } : {}),
            ...(Number(v.usualPrice) > 0 ? { usualPrice: Number(v.usualPrice), usualCurrency: v.usualCurrency || destination } : {}) })
          form.reset()
        })(e)
      }}>
        <p className="font-semibold">Add item</p>
        <input className="field" name="name" placeholder="Item" required />
        <div className="flex gap-2">
          <input className="field" type="number" step="any" min="0" name="price" placeholder="Price each" required />
          <input className="field" type="number" min="1" name="qty" aria-label="Quantity" defaultValue="1" required />
          <select className="field" name="currency" aria-label="Currency">{[...trip!.currencies, trip!.home].map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid min-w-0 gap-1 text-sm">{MARKETS[market].name} price ({MARKETS[market].currency})
            <input key={market} className="field" type="number" inputMode="decimal" step="any" min="0" name="homePrice" placeholder="Optional" />
          </label>
          <div className="grid min-w-0 gap-1 text-sm">
            <label htmlFor="new-usual-price">Usual trip price ({destinations.length > 1 ? 'per item' : destination})</label>
            <input id="new-usual-price" className="field" type="number" inputMode="decimal" step="any" min="0" name="usualPrice" placeholder="Optional" />
            {destinations.length > 1 && (
              <select className="field" name="usualCurrency" aria-label="Usual trip price currency" defaultValue={destination} key={destination}>
                {destinations.map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
          </div>
        </div>
        <input className="field" name="store" placeholder="Store" />
        <input className="field" type="url" name="url" placeholder="Store link (https://…)" />
        <label className="flex gap-2"><input type="checkbox" name="taxFree" />Tax-Free eligible</label>
        <label className="flex gap-2"><input type="checkbox" name="needsReceipt" />Needs receipt</label>
        <button className="btn btn-primary">Add</button>
      </form>
    </div>
  )
}
