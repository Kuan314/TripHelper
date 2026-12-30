import { useState } from 'react'
import { PlusIcon } from '../icons'
import { useApp } from '../store'
import type { Expense } from '../types'
import { ActionMenu, Meter, Sheet, onForm } from '../ui'
import { settleMinimum } from '../settleUp'
import { datesBetween, fmtDate, money, today } from '../utils'
import { useReceiptImages } from '../receiptImages'
import QuickExpenseSheet from './QuickExpenseSheet'
import { ReceiptScanControls, SavedReceipt, useReceiptScan } from './ReceiptParts'

export default function Expenses({
  addOpen,
  setAddOpen,
}: {
  addOpen: boolean
  setAddOpen: (v: boolean) => void
}) {
  const { trip, of, save, remove, toHome, fmtHome, readOnly } = useApp()
  const [selected, setSelected] = useState<Expense | null>(null)
  const [receiptFile, setReceiptFile] = useState<File>()
  const receiptImages = useReceiptImages()
  // Open the quick-add sheet as soon as a photo is chosen; that sheet reads the receipt.
  const scanGate = useReceiptScan(() => undefined)
  const pageScanner = { ...scanGate, scan: async (file: File) => { scanGate.setError(''); setReceiptFile(file) } }
  const people = of('travellers')
  const list = of('expenses').sort((a, b) => b.date.localeCompare(a.date))
  const total = list.reduce((n, e) => n + e.homeAmount, 0)
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? '(removed)'

  const balances: Record<string, number> = {}
  for (const e of list) {
    balances[e.paidBy] = (balances[e.paidBy] ?? 0) + e.homeAmount
    for (const [id, v] of Object.entries(e.shares)) balances[id] = (balances[id] ?? 0) - v
  }
  const transfers = settleMinimum(balances)
  const tripDates = datesBetween(trip!.start, trip!.end)

  function deleteExpense(e: Expense) {
    if (confirm(`Delete “${e.title}”?`)) {
      remove('expenses', e.id)
      if (e.receipt?.hasImage) void receiptImages.deleteReceiptImage(e.id)
      if (selected?.id === e.id) setSelected(null)
    }
  }

  return (
    <div className="grid gap-3">
      {!readOnly && <ReceiptScanControls scanner={pageScanner} />}

      <div className="card grid gap-2.5">
        <Meter
          label="Trip budget"
          value={total}
          max={trip!.budget}
          text={`${fmtHome(total)} / ${fmtHome(trip!.budget)}`}
        />

        <details className="border-t border-stone-200 pt-2 dark:border-stone-800">
          <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">
            Daily details
          </summary>
          <div className="mt-2.5 grid gap-2">
            {tripDates.map((d) => {
              const v = list.filter((e) => e.date === d).reduce((n, e) => n + e.homeAmount, 0)
              return <Meter key={d} label={fmtDate(d)} value={v} max={trip!.dailyCap} text={fmtHome(v)} />
            })}
          </div>
        </details>

        {transfers.length > 0 ? (
          <details className="border-t border-stone-200 pt-2 dark:border-stone-800" open>
            <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">
              Who owes whom ({transfers.length})
            </summary>
            <div className="mt-1.5 grid gap-1 text-sm">
              {transfers.map((t) => (
                <p key={t.from + t.to}>
                  <span className="font-medium">{name(t.from)}</span> →{' '}
                  <span className="font-medium">{name(t.to)}</span>{' '}
                  <span className="font-semibold text-rose-700 dark:text-rose-400">{fmtHome(t.amount)}</span>
                </p>
              ))}
            </div>
          </details>
        ) : people.length > 1 ? (
          <p className="muted border-t border-stone-200 pt-2 text-xs dark:border-stone-800">
            Balances: all settled.
          </p>
        ) : null}
      </div>

      {list.length === 0 ? (
        <div className="card py-6 text-center">
          <p className="muted">No expenses logged yet.</p>
          {!readOnly && <button
            type="button"
            className="btn btn-primary mt-3"
            disabled={!people.length}
            onClick={() => setAddOpen(true)}
          >
            <PlusIcon /> Add first expense
          </button>}
        </div>
      ) : (
        <div className="card !p-0 divide-y divide-stone-200 dark:divide-stone-800">
          {list.map((e) => (
            <div key={e.id} className="flex items-center gap-2 px-4 py-3">
              <button
                type="button"
                onClick={() => setSelected(e)}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{e.title}</p>
                  <p className="muted truncate text-xs">
                    {fmtDate(e.date)} · {money(e.amount, e.currency)} · {name(e.paidBy)} paid
                    {e.receipt && ' · Receipt'}
                  </p>
                </div>
                <p className="shrink-0 font-semibold">{fmtHome(e.homeAmount)}</p>
              </button>
              <ActionMenu
                label={`More actions for ${e.title}`}
                title={e.title}
                items={[
                  { label: 'View details', onClick: () => setSelected(e) },
                  { label: 'Delete expense', danger: true, edit: true, onClick: () => deleteExpense(e) },
                ]}
              />
            </div>
          ))}
        </div>
      )}

      {selected && (
        <Sheet
          title={selected.title}
          onClose={() => setSelected(null)}
          footer={
            readOnly ? undefined : (
            <button
              type="button"
              className="btn btn-danger w-full"
              onClick={() => deleteExpense(selected)}
            >
              Delete expense
            </button>
            )
          }
        >
          <dl className="grid gap-2.5 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="muted">Amount</dt>
              <dd className="font-semibold">
                {money(selected.amount, selected.currency)}
                {selected.currency !== trip!.home && ` (≈ ${fmtHome(selected.homeAmount)})`}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="muted">Date</dt>
              <dd>{fmtDate(selected.date)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="muted">Paid by</dt>
              <dd className="font-medium">{name(selected.paidBy)}</dd>
            </div>
            <div className="border-t border-stone-200 pt-2 dark:border-stone-800">
              <dt className="muted mb-1.5">Split</dt>
              <dd className="grid gap-1">
                {Object.entries(selected.shares).map(([id, share]) => (
                  <div key={id} className="flex justify-between gap-2">
                    <span>{name(id)}</span>
                    <span className="font-medium">{fmtHome(share)}</span>
                  </div>
                ))}
              </dd>
            </div>
          </dl>
          {(selected.receipt || selected.note) && <div className="mt-3"><SavedReceipt key={selected.id} expense={selected} /></div>}
        </Sheet>
      )}

      {!readOnly && receiptFile && <QuickExpenseSheet initialFile={receiptFile} onClose={() => setReceiptFile(undefined)} />}

      {addOpen && (
        <AddExpenseSheet
          people={people}
          currencies={[...new Set([...trip!.currencies, trip!.home])]}
          onClose={() => setAddOpen(false)}
          onAdd={(v, custom) => {
            const amount = +v.amount
            const home = toHome(amount, v.currency)
            if (!Number.isFinite(home)) return alert('No exchange rate yet. Refresh rates in Currency first.')
            const inSplit = people.filter((p) => (custom ? +v[`share-${p.id}`] > 0 : v[`in-${p.id}`]))
            if (!inSplit.length) return alert('Pick who shares this.')
            const sum = custom ? inSplit.reduce((n, p) => n + +v[`share-${p.id}`], 0) : inSplit.length
            if (custom && Math.abs(sum - amount) > 0.01) return alert(`Shares add to ${sum}, not ${amount}.`)
            const shares = Object.fromEntries(
              inSplit.map((p) => [p.id, (home * (custom ? +v[`share-${p.id}`] : 1)) / sum]),
            )
            save('expenses', {
              tripId: trip!.id,
              title: v.title,
              date: v.date || today(),
              amount,
              currency: v.currency,
              homeAmount: home,
              paidBy: v.paidBy,
              shares,
            })
            setAddOpen(false)
          }}
        />
      )}
    </div>
  )
}

function AddExpenseSheet({
  people,
  currencies,
  onClose,
  onAdd,
}: {
  people: { id: string; name: string }[]
  currencies: string[]
  onClose: () => void
  onAdd: (v: Record<string, string>, custom: boolean) => void
}) {
  const [custom, setCustom] = useState(false)

  return (
    <Sheet
      title="Add expense"
      onClose={onClose}
      footer={
        <button type="submit" form="add-expense-form" className="btn btn-primary w-full" disabled={!people.length}>
          Add expense
        </button>
      }
    >
      <form
        id="add-expense-form"
        className="grid gap-3"
        onSubmit={onForm((v) => onAdd(v, custom))}
      >
        <label className="grid gap-1 text-sm font-medium">
          What
          <input className="field" name="title" placeholder="e.g. Ramen dinner" required />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="col-span-2 grid gap-1 text-sm font-medium">
            Amount
            <input className="field" type="number" inputMode="decimal" step="any" min="0.01" name="amount" placeholder="0" required />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Currency
            <select className="field" name="currency" aria-label="Currency">
              {currencies.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>

        <details className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
          <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">
            More details
          </summary>
          <div className="mt-3 grid gap-3">
            <label className="grid gap-1 text-sm font-medium">
              Date
              <input className="field" type="date" name="date" defaultValue={today()} required />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Paid by
              <select className="field" name="paidBy" defaultValue={people[0]?.id ?? ''}>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <div className="grid gap-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={custom} onChange={() => setCustom(!custom)} />
                Custom split
              </label>
              {people.map((p) =>
                custom ? (
                  <label key={p.id} className="grid gap-1 text-sm">
                    {p.name}’s share
                    <input className="field" type="number" inputMode="decimal" step="any" min="0" name={`share-${p.id}`} />
                  </label>
                ) : (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name={`in-${p.id}`} defaultChecked />
                    {p.name}
                  </label>
                ),
              )}
            </div>
          </div>
        </details>
      </form>
    </Sheet>
  )
}
