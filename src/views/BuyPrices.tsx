import { useState } from 'react'
import { useApp } from '../store'
import type { BuyItem, HomeMarket } from '../types'
import { Modal } from '../ui'
import { MARKETS, comparePrices, destinationCurrency, homePriceFor, knownPrice, oppositeMarket, priceText, type PriceComparison } from '../buyPrices'

const COLORS: Record<PriceComparison['kind'], string> = {
  good: 'text-emerald-700 dark:text-emerald-400',
  bad: 'text-red-600 dark:text-red-400',
  same: 'text-stone-600 dark:text-stone-300',
}

export default function BuyPrices({ item, market }: { item: BuyItem; market: HomeMarket }) {
  const { trip, save, toHome } = useApp()
  const [editing, setEditing] = useState(false)
  const p = comparePrices(item, trip!, market, toHome)

  return (
    <div className="mt-2 rounded-xl bg-stone-50 p-2 text-sm dark:bg-stone-950">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs text-stone-500 dark:text-stone-400">Price comparison{item.qty > 1 ? ' (per item)' : ''}</span>
        <button type="button" className="text-xs font-medium text-rose-700 underline dark:text-rose-400" aria-label={'Edit comparison prices for ' + item.name} onClick={() => setEditing(true)}>
          {knownPrice(item.homePrice) || knownPrice(item.otherHomePrice) || knownPrice(item.usualPrice) ? 'Edit prices' : 'Add prices'}
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <dt className="text-xs text-stone-500 dark:text-stone-400">{MARKETS[p.market].name}</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">
            {knownPrice(p.homeValue) ? priceText(p.homeValue, p.marketCurrency) : <span className="font-normal text-stone-500">—</span>}
            {knownPrice(p.homeValue) && p.marketCurrency !== trip!.home && <span className="block text-xs font-normal">≈ {priceText(p.home, trip!.home)}</span>}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-stone-500 dark:text-stone-400">Usual price on trip</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">
            {knownPrice(item.usualPrice) ? priceText(item.usualPrice, p.dest) : <span className="font-normal text-stone-500">—</span>}
            {knownPrice(item.usualPrice) && p.dest !== trip!.home && <span className="block text-xs font-normal">≈ {priceText(p.usual, trip!.home)}</span>}
          </dd>
        </div>
      </dl>
      {(p.vsHome || p.vsUsual) && (
        <div className="mt-1.5 grid gap-0.5 text-xs font-medium">
          {p.vsHome && <p className={COLORS[p.vsHome.kind]}>{p.vsHome.text}</p>}
          {p.vsUsual && <p className={COLORS[p.vsUsual.kind]}>{p.vsUsual.text}</p>}
        </div>
      )}
      {editing && <EditPrices item={item} market={market} onClose={() => setEditing(false)} save={(patch) => {
            save('buys', { id: item.id, ...patch })
            if (patch.homeMarket && patch.homeMarket !== market) save('trips', { id: trip!.id, homeMarket: patch.homeMarket })
            setEditing(false)
          }} />}
    </div>
  )
}

function EditPrices({ item, market, onClose, save }: {
  item: BuyItem; market: HomeMarket; onClose: () => void
  save: (patch: Pick<BuyItem, 'homePrice' | 'homeMarket' | 'otherHomePrice' | 'usualPrice' | 'usualCurrency'>) => void
}) {
  const { trip, of, save: saveApp } = useApp()
  const initialDest = item.usualCurrency && knownPrice(item.usualPrice) ? item.usualCurrency : destinationCurrency(trip!)
  const draft = (m: HomeMarket) => {
    const v = homePriceFor(item, m)
    return knownPrice(v) ? String(v) : ''
  }
  const [selected, setSelected] = useState<HomeMarket>(market)
  const [homeDrafts, setHomeDrafts] = useState<Record<HomeMarket, string>>(() => ({ MY: draft('MY'), SG: draft('SG') }))
  const [dest, setDest] = useState(initialDest)
  const [usualDrafts, setUsualDrafts] = useState<Record<string, string>>(() => ({
    [initialDest]: knownPrice(item.usualPrice) ? String(item.usualPrice) : '',
  }))
  const destinations = [...new Set([...trip!.currencies.filter((c) => c !== trip!.home), initialDest])]

  return (
    <Modal title={'Prices: ' + item.name} onClose={onClose}>
      <form className="grid gap-3" onSubmit={(e) => {
        e.preventDefault()
        const other = Number(homeDrafts[oppositeMarket(selected)] || 0)
        if (selected !== market) {
          // Pin prices whose market was only implied before switching the whole list.
          const implicit = of('buys').filter((i) => i.id !== item.id && !i.homeMarket && (i.homePrice !== undefined || i.otherHomePrice !== undefined))
          if (implicit.length) saveApp('buys', ...implicit.map((i) => ({ id: i.id, homeMarket: market })))
        }
        save({
          homePrice: Number(homeDrafts[selected] || 0),
          homeMarket: selected,
          ...(other > 0 || item.otherHomePrice !== undefined ? { otherHomePrice: other } : {}),
          usualPrice: Number(usualDrafts[dest] || 0),
          usualCurrency: dest,
        })
      }}>
        <div className="grid gap-1">
          <span className="text-sm font-medium">Home market for this trip</span>
          <MarketChoice value={selected} onChange={setSelected} />
        </div>
        <label className="grid gap-1 text-sm">Price in {MARKETS[selected].name} ({MARKETS[selected].currency}, per item)
          <input className="field" type="number" inputMode="decimal" min="0" step="any" placeholder="Unknown"
            value={homeDrafts[selected] ?? ''} onChange={(e) => setHomeDrafts({ ...homeDrafts, [selected]: e.target.value })} />
        </label>
        <label className="grid gap-1 text-sm">Usual trip price ({dest}, per item)
          <input className="field" type="number" inputMode="decimal" min="0" step="any" placeholder="Unknown"
            value={usualDrafts[dest] ?? ''} onChange={(e) => setUsualDrafts({ ...usualDrafts, [dest]: e.target.value })} />
        </label>
        {destinations.length > 1 && (
          <label className="grid gap-1 text-sm">Trip price currency
            <select className="field" value={dest} onChange={(e) => setDest(e.target.value)}>
              {destinations.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        )}
        <p className="muted">Leave a price blank if you don't know it.</p>
        <button className="btn btn-primary" type="submit">Save</button>
      </form>
    </Modal>
  )
}

export function MarketChoice({ value, onChange }: { value: HomeMarket; onChange: (m: HomeMarket) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1" role="group" aria-label="Home market">
      {(['MY', 'SG'] as const).map((m) => (
        <button key={m} type="button" aria-pressed={value === m}
          className={'btn px-2 ' + (value === m ? 'btn-primary' : '')}
          onClick={() => onChange(m)}>
          {m === 'MY' ? '🇲🇾 Malaysia (MYR)' : '🇸🇬 Singapore (SGD)'}
        </button>
      ))}
    </div>
  )
}
