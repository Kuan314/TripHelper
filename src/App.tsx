import { useEffect, useState } from 'react'
import { AppContext, useAppState, useStored } from './store'
import BuyList from './views/BuyListView'
import Currency from './views/CurrencyView'
import Expenses from './views/ExpensesView'
import Itinerary from './views/ItineraryView'
import NewTripModal from './views/NewTripModal'
import Overview from './views/OverviewView'
import Settings from './views/SettingsSyncView'
import VaultPacking from './views/VaultPackingView'

export type Tab = 'Home' | 'Plan' | 'Buy' | 'FX' | 'Money' | 'Vault' | 'Settings'
const TABS: Tab[] = ['Home', 'Plan', 'Buy', 'FX', 'Money', 'Vault', 'Settings']

export default function App() {
  const app = useAppState()
  const [tab, setTab] = useState<Tab>('Home')
  const [dayId, setDayId] = useState('')
  const [adding, setAdding] = useState(false)
  const [dark, setDark] = useStored('th.dark', () => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])

  const go = (t: Tab, day?: string) => { if (day) setDayId(day); setTab(t); scrollTo(0, 0) }
  return (
    <AppContext.Provider value={app}>
      <div className="mx-auto max-w-2xl px-3 pt-3 pb-24">
        <header className="mb-3 flex items-center gap-2">
          <select aria-label="Trip" className="field font-semibold" value={app.trip?.id ?? ''} onChange={(e) => { app.setTripId(e.target.value); setDayId('') }}>
            {app.trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button className="btn whitespace-nowrap" onClick={() => setAdding(true)}>+ Trip</button>
          <button className="btn" aria-label="Toggle theme" onClick={() => setDark(!dark)}>{dark ? '☀️' : '🌙'}</button>
        </header>
        <main key={app.trip?.id}>
          {tab === 'Settings' ? <Settings />
            : !app.trip ? <p className="card">No trips yet. Tap “+ Trip” to create one or import JSON, or import a backup in Settings.</p>
            : tab === 'Home' ? <Overview go={go} />
            : tab === 'Plan' ? <Itinerary dayId={dayId} setDayId={setDayId} />
            : tab === 'Buy' ? <BuyList />
            : tab === 'FX' ? <Currency />
            : tab === 'Money' ? <Expenses />
            : <VaultPacking />}
        </main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-7 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-stone-800 dark:bg-stone-900">
        {TABS.map((t) => (
          <button key={t} onClick={() => go(t)} aria-current={tab === t ? 'page' : undefined}
            className={`py-3 text-xs ${tab === t ? 'font-bold text-rose-700 dark:text-rose-400' : ''}`}>{t}</button>
        ))}
      </nav>
      {adding && <NewTripModal onClose={() => setAdding(false)} />}
    </AppContext.Provider>
  )
}
