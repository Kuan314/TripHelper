import { useState } from 'react'
import { useApp } from '../store'
import type { BuyItem, HomeMarket } from '../types'
import { SegmentedControl, Sheet } from '../ui'
import {
  MARKETS,
  comparePrices,
  destinationCurrency,
  homePriceFor,
  knownPrice,
  oppositeMarket,
  priceText,
  type PriceComparison,
} from '../buyPrices'

const COLORS: Record<PriceComparison['kind'], string> = {
  good: 'text-emerald-700 dark:text-emerald-400',
  bad: 'text-red-600 dark:text-red-400',
  same: 'text-stone-600 dark:text-stone-300',
}

const BADGE_COLORS: Record<PriceComparison['kind'], string> = {
  good: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
  bad: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900',
  same: 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700',
}

/** Single compact savings badge for a Buy list row. */
export function SavingsBadge({ item, market }: { item: BuyItem; market: HomeMarket }) {
  const { trip, toHome } = useApp()
  const p = comparePrices(item, trip!, market, toHome)
  const primary = p.vsHome ?? p.vsUsual
  if (primary) {
    return (
      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${BADGE_COLORS[primary.kind]}`}>
        {primary.shortText}
      </span>
    )
  }
  if (item.taxFree) {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
        Tax-Free ~10%
      </span>
    )
  }
  return null
}

export default function BuyPrices({ item, market }: { item: BuyItem; market: HomeMarket }) {
  const { trip, save, toHome, readOnly } = useApp()
  const [editing, setEditing] = useState(false)
  const p = comparePrices(item, trip!, market, toHome)

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm dark:border-stone-800 dark:bg-stone-950">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
          Price comparison{item.qty > 1 ? ' (per item)' : ''}
        </span>
        {!readOnly && <button
          type="button"
          className="text-xs font-semibold text-rose-700 hover:underline dark:text-rose-400"
          aria-label={'Edit comparison prices for ' + item.name}
          onClick={() => setEditing(true)}
        >
          {knownPrice(item.homePrice) || knownPrice(item.otherHomePrice) || knownPrice(item.usualPrice)
            ? 'Edit prices'
            : 'Add prices'}
        </button>}
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <dt className="text-xs text-stone-500 dark:text-stone-400">{MARKETS[p.market].name}</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">
            {knownPrice(p.homeValue) ? priceText(p.homeValue, p.marketCurrency) : <span className="font-normal text-stone-500">—</span>}
            {knownPrice(p.homeValue) && p.marketCurrency !== trip!.home && (
              <span className="block text-xs font-normal text-stone-500">≈ {priceText(p.home, trip!.home)}</span>
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-stone-500 dark:text-stone-400">Usual price on trip</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">
            {knownPrice(item.usualPrice) ? priceText(item.usualPrice, p.dest) : <span className="font-normal text-stone-500">—</span>}
            {knownPrice(item.usualPrice) && p.dest !== trip!.home && (
              <span className="block text-xs font-normal text-stone-500">≈ {priceText(p.usual, trip!.home)}</span>
            )}
          </dd>
        </div>
      </dl>
      {(p.vsHome || p.vsUsual) && (
        <div className="mt-2 grid gap-1 border-t border-stone-200 pt-2 text-xs font-medium dark:border-stone-800">
          {p.vsHome && <p className={COLORS[p.vsHome.kind]}>{p.vsHome.text}</p>}
          {p.vsUsual && <p className={COLORS[p.vsUsual.kind]}>{p.vsUsual.text}</p>}
        </div>
      )}
      {editing && (
        <EditPrices
          item={item}
          market={market}
          onClose={() => setEditing(false)}
          save={(patch) => {
            save('buys', { id: item.id, ...patch })
            if (patch.homeMarket && patch.homeMarket !== market) save('trips', { id: trip!.id, homeMarket: patch.homeMarket })
            setEditing(false)
          }}
        />
      )}
    </div>
  )
}

function EditPrices({
  item,
  market,
  onClose,
  save,
}: {
  item: BuyItem
  market: HomeMarket
  onClose: () => void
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
    <Sheet
      title={'Prices: ' + item.name}
      onClose={onClose}
      footer={
        <button type="submit" form="edit-prices-form" className="btn btn-primary w-full">
          Save prices
        </button>
      }
    >
      <form
        id="edit-prices-form"
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          const other = Number(homeDrafts[oppositeMarket(selected)] || 0)
          if (selected !== market) {
            // Pin prices whose market was only implied before switching the whole list.
            const implicit = of('buys').filter(
              (i) => i.id !== item.id && !i.homeMarket && (i.homePrice !== undefined || i.otherHomePrice !== undefined),
            )
            if (implicit.length) saveApp('buys', ...implicit.map((i) => ({ id: i.id, homeMarket: market })))
          }
          save({
            homePrice: Number(homeDrafts[selected] || 0),
            homeMarket: selected,
            ...(other > 0 || item.otherHomePrice !== undefined ? { otherHomePrice: other } : {}),
            usualPrice: Number(usualDrafts[dest] || 0),
            usualCurrency: dest,
          })
        }}
      >
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Home market</span>
          <MarketChoice value={selected} onChange={setSelected} />
        </div>
        <label className="grid gap-1 text-sm font-medium">
          Price in {MARKETS[selected].name} ({MARKETS[selected].currency}, per item)
          <input
            className="field"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            placeholder="Unknown"
            value={homeDrafts[selected] ?? ''}
            onChange={(e) => setHomeDrafts({ ...homeDrafts, [selected]: e.target.value })}
          />
        </label>
        <div className="grid gap-1 text-sm font-medium">
          <label htmlFor="edit-usual-price">Usual trip price (per item)</label>
          <div className="flex gap-2">
            <input
              id="edit-usual-price"
              className="field flex-1"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              placeholder="Unknown"
              value={usualDrafts[dest] ?? ''}
              onChange={(e) => setUsualDrafts({ ...usualDrafts, [dest]: e.target.value })}
            />
            {destinations.length > 1 ? (
              <select
                className="field w-24 shrink-0"
                aria-label="Trip price currency"
                value={dest}
                onChange={(e) => setDest(e.target.value)}
              >
                {destinations.map((c) => <option key={c}>{c}</option>)}
              </select>
            ) : (
              <span className="flex items-center rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm font-semibold text-stone-600 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300">
                {dest}
              </span>
            )}
          </div>
        </div>
        <p className="muted text-xs">Leave a price blank if you don’t know it.</p>
      </form>
    </Sheet>
  )
}

export function MarketChoice({
  value,
  onChange,
  compact = false,
  disabled = false,
}: {
  value: HomeMarket
  onChange: (m: HomeMarket) => void
  compact?: boolean
  disabled?: boolean
}) {
  if (disabled) return <span className="muted text-xs">{MARKETS[value].name}</span>
  return (
    <SegmentedControl
      label="Home market"
      compact={compact}
      value={value}
      onChange={onChange}
      options={
        compact
          ? [
              { value: 'MY', label: '🇲🇾 MY' },
              { value: 'SG', label: '🇸🇬 SG' },
            ]
          : [
              { value: 'MY', label: '🇲🇾 Malaysia (MYR)' },
              { value: 'SG', label: '🇸🇬 Singapore (SGD)' },
            ]
      }
    />
  )
}
