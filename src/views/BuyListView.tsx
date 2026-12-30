import { useState } from 'react'
import { PlusIcon } from '../icons'
import { useApp } from '../store'
import type { BuyItem, HomeMarket } from '../types'
import BuyPrices, { MarketChoice, SavingsBadge } from './BuyPrices'
import { MARKETS, destinationCurrency, homePriceFor, knownPrice, tripHomeMarket } from '../buyPrices'
import { ActionMenu, Meter, Sheet, onForm } from '../ui'
import { money, safeUrl, today, uid } from '../utils'

const FILTERS = ['All', 'To Buy', 'Bought', 'Tax-Free', 'Needs Receipt'] as const

export default function BuyList({
  addOpen,
  setAddOpen,
}: {
  addOpen: boolean
  setAddOpen: (v: boolean) => void
}) {
  const { trip, of, save, remove, toHome, fmtHome, readOnly } = useApp()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All')
  const [selectedId, setSelectedId] = useState('')
  const [editingItem, setEditingItem] = useState<BuyItem | null>(null)

  const items = of('buys')
  const expenses = of('expenses')
  const selected = items.find((i) => i.id === selectedId) ?? null

  // Japan's consumption tax is 10%; the estimate assumes the listed price includes it.
  const total = (i: BuyItem) => i.price * i.qty
  const saving = (i: BuyItem) => (i.taxFree ? total(i) - total(i) / 1.1 : 0)
  const sum = (list: BuyItem[], f: (i: BuyItem) => number) => list.reduce((n, i) => n + toHome(f(i), i.currency), 0)
  const spent = sum(items.filter((i) => i.bought), (i) => total(i) - saving(i))
  const market = tripHomeMarket(trip!)
  const destination = destinationCurrency(trip!)
  const destinations = [...new Set(trip!.currencies.filter((c) => c !== trip!.home))]
  const allCurrencies = [...new Set([...trip!.currencies, trip!.home])]

  function changeMarket(m: HomeMarket) {
    if (m === market) return
    // Keep every saved price attached to the currency in which it was entered.
    const changed = items.filter((i) => !i.homeMarket && (i.homePrice !== undefined || i.otherHomePrice !== undefined))
    if (changed.length) save('buys', ...changed.map((i) => ({ id: i.id, homeMarket: market })))
    save('trips', { id: trip!.id, homeMarket: m })
  }

  const shown = items.filter((i) =>
    filter === 'All'
      ? true
      : filter === 'To Buy'
        ? !i.bought
        : filter === 'Bought'
          ? i.bought
          : filter === 'Tax-Free'
            ? i.taxFree
            : i.needsReceipt && !i.hasReceipt,
  )

  function log(i: BuyItem) {
    const home = toHome(total(i) - saving(i), i.currency)
    if (!Number.isFinite(home)) return alert('No exchange rate yet. Refresh rates in Currency first.')
    const people = of('travellers')
    const paidBy = people[0]?.id ?? ''
    const id = uid()
    save('expenses', {
      id,
      tripId: trip!.id,
      title: i.name,
      date: today(),
      amount: total(i) - saving(i),
      currency: i.currency,
      homeAmount: home,
      paidBy,
      shares: { [paidBy]: home },
    })
    save('buys', { id: i.id, expenseId: id })
  }

  function deleteItem(i: BuyItem) {
    if (confirm(`Delete “${i.name}”?`)) {
      remove('buys', i.id)
      if (selectedId === i.id) setSelectedId('')
    }
  }

  return (
    <div className="grid gap-3">
      <div className="card grid gap-2.5 !p-3.5">
        <Meter
          label="Shopping budget"
          value={spent}
          max={trip!.shoppingBudget}
          text={`${fmtHome(spent)} / ${fmtHome(trip!.shoppingBudget)}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2 dark:border-stone-800">
          <p className="muted text-xs">
            Tax-Free est.: <span className="font-semibold text-stone-700 dark:text-stone-200">{fmtHome(sum(items, saving))}</span>
          </p>
          <div className="flex items-center gap-2">
            <span className="muted text-xs">Compare</span>
            <div className="w-36">
              <MarketChoice value={market} onChange={changeMarket} compact disabled={readOnly} />
            </div>
          </div>
        </div>
      </div>

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter shopping list">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={f === filter}
            className={`chip ${f === filter ? 'chip-active' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="card py-6 text-center">
          <p className="muted">{items.length === 0 ? 'No shopping items yet.' : 'No items match this filter.'}</p>
          {items.length === 0 && !readOnly && (
            <button type="button" className="btn btn-primary mt-3" onClick={() => setAddOpen(true)}>
              <PlusIcon /> Add first item
            </button>
          )}
        </div>
      ) : (
        <div className="card !p-0 divide-y divide-stone-200 dark:divide-stone-800">
          {shown.map((i) => {
            const isLogged = Boolean(i.expenseId && expenses.some((e) => e.id === i.expenseId))
            const url = safeUrl(i.url)
            return (
              <div key={i.id} className="flex items-start gap-2.5 px-3.5 py-3">
                <input
                  type="checkbox"
                  aria-label={`Mark ${i.name} as bought`}
                  checked={i.bought}
                  onChange={() => save('buys', { id: i.id, bought: !i.bought })}
                  disabled={readOnly}
                  className="mt-1 h-5 w-5 shrink-0 accent-rose-700"
                />
                <button
                  type="button"
                  onClick={() => setSelectedId(i.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`font-semibold ${i.bought ? 'line-through text-stone-400 dark:text-stone-500' : ''}`}>
                        {i.name}{i.qty > 1 ? ` × ${i.qty}` : ''}
                      </p>
                      {i.store && <p className="muted truncate text-xs">{i.store}</p>}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold">{money(total(i), i.currency)}</p>
                      {i.currency !== trip!.home && (
                        <p className="muted text-xs">≈ {fmtHome(toHome(total(i), i.currency))}</p>
                      )}
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <SavingsBadge item={i} market={market} />
                    {i.needsReceipt && !i.hasReceipt && (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                        Needs receipt
                      </span>
                    )}
                    {isLogged && <span className="muted text-xs">Logged</span>}
                  </div>
                </button>
                <ActionMenu
                  label={`More actions for ${i.name}`}
                  title={i.name}
                  items={[
                    { label: 'Details & price comparison', onClick: () => setSelectedId(i.id) },
                    { label: 'Edit item', edit: true, onClick: () => setEditingItem(i) },
                    i.bought && !isLogged && { label: 'Log as expense', edit: true, onClick: () => log(i) },
                    url ? { label: 'Open store link', onClick: () => { window.open(url, '_blank', 'noopener,noreferrer') } } : false,
                    { label: 'Delete item', danger: true, edit: true, onClick: () => deleteItem(i) },
                  ]}
                />
              </div>
            )
          })}
        </div>
      )}

      {selected && (
        <Sheet
          title={selected.name}
          onClose={() => setSelectedId('')}
          footer={
            readOnly ? undefined : (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn flex-1"
                onClick={() => {
                  const item = selected
                  setSelectedId('')
                  setEditingItem(item)
                }}
              >
                Edit item
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => deleteItem(selected)}
              >
                Delete
              </button>
            </div>
            )
          }
        >
          <div className="grid gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <p className="text-lg font-bold">{money(total(selected), selected.currency)}</p>
                {selected.qty > 1 && (
                  <p className="muted text-xs">{money(selected.price, selected.currency)} × {selected.qty}</p>
                )}
              </div>
              {selected.currency !== trip!.home && (
                <p className="muted font-medium">≈ {fmtHome(toHome(total(selected), selected.currency))}</p>
              )}
            </div>

            {(selected.store || selected.taxFree) && (
              <p className="muted text-sm">
                {selected.store}
                {selected.store && selected.taxFree ? ' · ' : ''}
                {selected.taxFree && `Tax-Free saves ~${money(saving(selected), selected.currency)}`}
              </p>
            )}

            <BuyPrices item={selected} market={market} />

            <div className="grid gap-2">
              <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={selected.bought}
                  onChange={() => save('buys', { id: selected.id, bought: !selected.bought })}
                  disabled={readOnly}
                  className="h-4 w-4 accent-rose-700"
                />
                Bought
              </label>
              {selected.needsReceipt && (
                <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={selected.hasReceipt}
                    onChange={() => save('buys', { id: selected.id, hasReceipt: !selected.hasReceipt })}
                    disabled={readOnly}
                    className="h-4 w-4 accent-rose-700"
                  />
                  Receipt kept
                </label>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {safeUrl(selected.url) && (
                <a className="btn" href={safeUrl(selected.url)} target="_blank" rel="noreferrer">
                  Store link
                </a>
              )}
              {selected.bought && (
                expenses.some((e) => e.id === selected.expenseId) ? (
                  <span className="muted self-center text-sm">Logged to expenses</span>
                ) : (
                  !readOnly && (
                  <button type="button" className="btn btn-primary" onClick={() => log(selected)}>
                    Log as expense
                  </button>
                  )
                )
              )}
            </div>
          </div>
        </Sheet>
      )}

      {addOpen && (
        <BuyItemSheet
          title="Add item"
          submitLabel="Add item"
          market={market}
          destination={destination}
          destinations={destinations}
          currencies={allCurrencies}
          onClose={() => setAddOpen(false)}
          onSave={(v) => {
            save('buys', {
              tripId: trip!.id,
              name: v.name,
              price: +v.price,
              qty: +v.qty || 1,
              currency: v.currency,
              store: v.store,
              url: v.url,
              taxFree: !!v.taxFree,
              needsReceipt: !!v.needsReceipt,
              bought: false,
              hasReceipt: false,
              expenseId: '',
              ...(Number(v.homePrice) > 0 ? { homePrice: Number(v.homePrice), homeMarket: market } : {}),
              ...(Number(v.usualPrice) > 0 ? { usualPrice: Number(v.usualPrice), usualCurrency: v.usualCurrency || destination } : {}),
            })
            setAddOpen(false)
          }}
        />
      )}

      {editingItem && (
        <BuyItemSheet
          title="Edit item"
          submitLabel="Save changes"
          initial={editingItem}
          market={market}
          destination={editingItem.usualCurrency || destination}
          destinations={[...new Set([...destinations, editingItem.usualCurrency || destination])]}
          currencies={allCurrencies}
          onClose={() => setEditingItem(null)}
          onSave={(v) => {
            save('buys', {
              id: editingItem.id,
              name: v.name,
              price: +v.price,
              qty: +v.qty || 1,
              currency: v.currency,
              store: v.store,
              url: v.url,
              taxFree: !!v.taxFree,
              needsReceipt: !!v.needsReceipt,
              ...(v.homePrice !== undefined
                ? { homePrice: Number(v.homePrice || 0), homeMarket: market }
                : {}),
              ...(v.usualPrice !== undefined
                ? { usualPrice: Number(v.usualPrice || 0), usualCurrency: v.usualCurrency || destination }
                : {}),
            })
            setEditingItem(null)
          }}
        />
      )}
    </div>
  )
}

function BuyItemSheet({
  title,
  submitLabel,
  initial,
  market,
  destination,
  destinations,
  currencies,
  onClose,
  onSave,
}: {
  title: string
  submitLabel: string
  initial?: BuyItem
  market: HomeMarket
  destination: string
  destinations: string[]
  currencies: string[]
  onClose: () => void
  onSave: (v: Record<string, string>) => void
}) {
  const initialHome = initial ? homePriceFor(initial, market) : undefined
  const hasDetails = Boolean(
    initial?.store || initial?.url || initial?.taxFree || initial?.needsReceipt || knownPrice(initialHome) || knownPrice(initial?.usualPrice),
  )

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <button type="submit" form="buy-item-form" className="btn btn-primary w-full">
          {submitLabel}
        </button>
      }
    >
      <form id="buy-item-form" className="grid gap-3" onSubmit={onForm(onSave)}>
        <label className="grid gap-1 text-sm font-medium">
          Item
          <input className="field" name="name" defaultValue={initial?.name ?? ''} placeholder="e.g. Sunscreen" required />
        </label>
        <div className="grid grid-cols-12 gap-2">
          <label className="col-span-5 grid gap-1 text-sm font-medium">
            Price each
            <input
              className="field"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              name="price"
              defaultValue={initial ? String(initial.price) : ''}
              placeholder="0"
              required
            />
          </label>
          <label className="col-span-3 grid gap-1 text-sm font-medium">
            Qty
            <input
              className="field"
              type="number"
              min="1"
              name="qty"
              defaultValue={initial ? String(initial.qty) : '1'}
              required
            />
          </label>
          <label className="col-span-4 grid gap-1 text-sm font-medium">
            Currency
            <select className="field" name="currency" defaultValue={initial?.currency ?? currencies[0]}>
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>

        <details open={hasDetails} className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
          <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">
            More details
          </summary>
          <div className="mt-3 grid gap-3">
            <label className="grid gap-1 text-sm font-medium">
              {MARKETS[market].name} price ({MARKETS[market].currency}, per item)
              <input
                key={market}
                className="field"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                name="homePrice"
                defaultValue={knownPrice(initialHome) ? String(initialHome) : ''}
                placeholder="Optional"
              />
            </label>
            <div className="grid gap-1 text-sm font-medium">
              <label htmlFor="buy-usual-price">Usual trip price (per item)</label>
              <div className="flex gap-2">
                <input
                  id="buy-usual-price"
                  className="field flex-1"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  name="usualPrice"
                  defaultValue={knownPrice(initial?.usualPrice) ? String(initial?.usualPrice) : ''}
                  placeholder="Optional"
                />
                {destinations.length > 1 ? (
                  <select
                    className="field w-24 shrink-0"
                    name="usualCurrency"
                    aria-label="Usual trip price currency"
                    defaultValue={destination}
                    key={destination}
                  >
                    {destinations.map((c) => <option key={c}>{c}</option>)}
                  </select>
                ) : (
                  <span className="flex items-center rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm font-semibold text-stone-600 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-300">
                    {destination}
                  </span>
                )}
              </div>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              Store
              <input className="field" name="store" defaultValue={initial?.store ?? ''} placeholder="e.g. Don Quijote" />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Store link
              <input className="field" type="url" name="url" defaultValue={initial?.url ?? ''} placeholder="https://…" />
            </label>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" name="taxFree" defaultChecked={initial?.taxFree} className="h-4 w-4 accent-rose-700" />
              Tax-Free eligible
            </label>
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" name="needsReceipt" defaultChecked={initial?.needsReceipt} className="h-4 w-4 accent-rose-700" />
              Needs receipt
            </label>
          </div>
        </details>
      </form>
    </Sheet>
  )
}
