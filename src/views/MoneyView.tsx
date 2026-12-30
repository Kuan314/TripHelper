import { useState } from 'react'
import { PlusIcon, RefreshIcon } from '../icons'
import { useApp } from '../store'
import { PageHeader, SegmentedControl } from '../ui'
import BuyList from './BuyListView'
import Currency from './CurrencyView'
import Expenses from './ExpensesView'

export type MoneySubTab = 'Expenses' | 'Currency' | 'Shopping'

export default function MoneyView({
  subTab,
  setSubTab,
}: {
  subTab: MoneySubTab
  setSubTab: (t: MoneySubTab) => void
}) {
  const { rates, refreshRates, rateError, home, readOnly } = useApp()
  const [addExpenseOpen, setAddExpenseOpen] = useState(false)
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
    ) : (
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
        value={subTab}
        onChange={setSubTab}
        options={[
          { value: 'Expenses', label: 'Expenses' },
          { value: 'Currency', label: 'Currency' },
          { value: 'Shopping', label: 'Shopping' },
        ]}
      />
      {subTab === 'Expenses' ? (
        <Expenses addOpen={addExpenseOpen} setAddOpen={setAddExpenseOpen} />
      ) : subTab === 'Currency' ? (
        <Currency embedded />
      ) : (
        <BuyList addOpen={addBuyOpen} setAddOpen={setAddBuyOpen} />
      )}
    </div>
  )
}
