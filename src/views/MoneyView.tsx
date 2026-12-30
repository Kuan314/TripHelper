import { useState } from 'react'
import { PlusIcon, RefreshIcon } from '../icons'
import { useApp } from '../store'
import { computeBalances, settleMinimum } from '../settleUp'
import { PageHeader, SegmentedControl } from '../ui'
import BuyList from './BuyListView'
import Currency from './CurrencyView'
import Expenses from './ExpensesView'
import QuickExpenseSheet from './QuickExpenseSheet'

export type MoneySubTab = 'Expenses' | 'Settle' | 'Currency' | 'Shopping'

function SettleUpView() {
  const { of, fmtHome, home } = useApp()
  const people = of('travellers')
  const expenses = of('expenses')
  const balances = computeBalances(expenses, people)
  const name = (id: string) => balances.find((b) => b.id === id)?.name ?? '(removed)'
  const transfers = settleMinimum(Object.fromEntries(balances.map((b) => [b.id, b.net])))

  return (
    <div className="grid gap-3">
      <div className="card grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Settle up</h2>
          <span className="muted text-xs">{home}</span>
        </div>

        {people.length <= 1 ? (
          <p className="muted text-sm">Add travellers in More → Trip details to split expenses and settle up.</p>
        ) : transfers.length === 0 ? (
          <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
            All settled! Nobody owes anything.
          </p>
        ) : (
          <>
            <p className="muted text-xs">
              Minimum transfers needed ({transfers.length}):
            </p>
            <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
              {transfers.map((t) => (
                <div key={t.from + '->' + t.to} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <p className="min-w-0 truncate">
                    <span className="font-semibold">{name(t.from)}</span>
                    <span className="muted mx-1.5">pays</span>
                    <span className="font-semibold">{name(t.to)}</span>
                  </p>
                  <span className="shrink-0 font-semibold text-rose-700 dark:text-rose-400">
                    {fmtHome(t.amount)}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {balances.length > 0 && (
        <div className="card !p-0">
          <p className="border-b border-stone-200 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:border-stone-800 dark:text-stone-400">
            Balances ({home})
          </p>
          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {balances.map((b) => (
              <div key={b.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{b.name}</p>
                  <p className="muted text-xs">
                    Paid {fmtHome(b.paid)} · Share {fmtHome(b.owed)}
                  </p>
                </div>
                <span
                  className={
                    'shrink-0 font-semibold ' +
                    (b.net > 0.005
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : b.net < -0.005
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-stone-500 dark:text-stone-400')
                  }
                >
                  {b.net > 0.005 ? '+' : ''}{fmtHome(b.net)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default function MoneyView({
  subTab,
  setSubTab,
}: {
  subTab: MoneySubTab
  setSubTab: (t: MoneySubTab) => void
}) {
  const { rates, refreshRates, rateError, home, readOnly } = useApp()
  const [addExpenseOpen, setAddExpenseOpen] = useState(false)
  const [quickExpenseOpen, setQuickExpenseOpen] = useState(false)
  const [addBuyOpen, setAddBuyOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    try { await refreshRates() } finally { setRefreshing(false) }
  }

  const hasRates = rates.base === home && rates.fetchedAt > 0
  const updated = hasRates ? new Date(rates.fetchedAt) : null
  const rateStatus = rateError
    ? (hasRates ? 'Saved rates' : 'No rates')
    : updated
      ? updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : ''

  const action =
    readOnly && subTab !== 'Currency' ? undefined : subTab === 'Expenses' ? (
      <button type="button" className="btn btn-primary" onClick={() => setAddExpenseOpen(true)}>
        <PlusIcon /> Add expense
      </button>
    ) : subTab === 'Shopping' ? (
      <button type="button" className="btn btn-primary" onClick={() => setAddBuyOpen(true)}>
        <PlusIcon /> Add item
      </button>
    ) : subTab === 'Settle' ? undefined : (
      <div className="flex items-center gap-2">
        {rateStatus && (
          <span
            className="text-xs text-stone-500 dark:text-stone-400"
            title={rateError || updated?.toLocaleString()}
            aria-live="polite"
          >
            {rateStatus}
          </span>
        )}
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
    )

  return (
    <div className="grid gap-3">
      <PageHeader title="Money" action={action} />
      <SegmentedControl
        label="Money sections"
        compact
        value={subTab}
        onChange={setSubTab}
        options={[
          { value: 'Expenses', label: 'Expenses' },
          { value: 'Settle', label: 'Settle up' },
          { value: 'Currency', label: 'Currency' },
          { value: 'Shopping', label: 'Shopping' },
        ]}
      />
      {subTab === 'Expenses' ? (
        <Expenses addOpen={addExpenseOpen} setAddOpen={setAddExpenseOpen} />
      ) : subTab === 'Settle' ? (
        <SettleUpView />
      ) : subTab === 'Currency' ? (
        <Currency embedded />
      ) : (
        <BuyList addOpen={addBuyOpen} setAddOpen={setAddBuyOpen} />
      )}

      {!readOnly && (subTab === 'Expenses' || subTab === 'Settle') && (
        <button
          type="button"
          aria-label="Quick add expense"
          onClick={() => setQuickExpenseOpen(true)}
          className="fixed right-4 bottom-20 z-20 flex h-13 w-13 items-center justify-center rounded-full bg-rose-700 text-white shadow-lg transition-transform hover:bg-rose-800 active:scale-95 dark:bg-rose-600 dark:hover:bg-rose-500"
        >
          <PlusIcon className="h-6 w-6" />
        </button>
      )}

      {quickExpenseOpen && <QuickExpenseSheet onClose={() => setQuickExpenseOpen(false)} />}
    </div>
  )
}
