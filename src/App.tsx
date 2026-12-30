import { useEffect, useState, type ComponentType, type SVGProps } from 'react'
import { CheckIcon, ChevronDownIcon, ListsIcon, MoneyIcon, MoreIcon, PlanIcon, PlusIcon, TodayIcon } from './icons'
import { AppContext, useAppState, useStored } from './store'
import { Sheet } from './ui'
import { fmtRange } from './utils'
import Itinerary from './views/ItineraryView'
import MoneyView, { type MoneySubTab } from './views/MoneyView'
import NewTripModal from './views/NewTripModal'
import Overview from './views/OverviewView'
import Settings from './views/SettingsSyncView'
import { InviteDialog } from './views/SharingPanel'
import { useScreenshotBackfill } from './bookingImages'
import VaultPacking, { type ListsSubTab } from './views/VaultPackingView'

export type Tab = 'Today' | 'Plan' | 'Money' | 'Lists' | 'More'
export interface NavOptions {
  dayId?: string
  moneyTab?: MoneySubTab
  listsTab?: ListsSubTab
}

const TABS: { id: Tab; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: 'Today', label: 'Today', Icon: TodayIcon },
  { id: 'Plan', label: 'Plan', Icon: PlanIcon },
  { id: 'Money', label: 'Money', Icon: MoneyIcon },
  { id: 'Lists', label: 'Lists', Icon: ListsIcon },
  { id: 'More', label: 'More', Icon: MoreIcon },
]

function ScreenshotBackfill() {
  useScreenshotBackfill()
  return null
}

export default function App() {
  const app = useAppState()
  const [tab, setTab] = useState<Tab>('Today')
  const [dayId, setDayId] = useState('')
  const [moneyTab, setMoneyTab] = useState<MoneySubTab>('Expenses')
  const [listsTab, setListsTab] = useState<ListsSubTab>('Bookings')
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [newTripMode, setNewTripMode] = useState<'blank' | 'import' | null>(null)
  const [dark, setDark] = useStored('th.dark', () => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])

  const go = (t: Tab, opts?: NavOptions) => {
    if (opts?.dayId) setDayId(opts.dayId)
    if (opts?.moneyTab) setMoneyTab(opts.moneyTab)
    if (opts?.listsTab) setListsTab(opts.listsTab)
    setTab(t)
    scrollTo(0, 0)
  }

  return (
    <AppContext.Provider value={app}>
      <ScreenshotBackfill />
      <div className="mx-auto max-w-2xl px-3 pt-3 pb-24">
        <header className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Switch trip"
            onClick={() => setSwitcherOpen(true)}
            className="flex min-h-10 min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-left shadow-sm transition-colors hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:hover:bg-stone-800"
          >
            <span className="truncate font-semibold text-stone-900 dark:text-stone-100">
              {app.trip ? app.trip.name : 'Select trip'}
            </span>
            {app.tripRole !== 'local' && (
              <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                {app.tripRole === 'viewer' ? 'View only' : 'Shared'}
              </span>
            )}
            <ChevronDownIcon className="h-4 w-4 shrink-0 text-stone-500 dark:text-stone-400" />
          </button>
        </header>

        <main key={app.trip?.id}>
          {tab === 'More' ? (
            <Settings dark={dark} setDark={setDark} />
          ) : !app.trip ? (
            <div className="card grid gap-3 text-center">
              <p className="font-semibold">No trips yet</p>
              <p className="muted">Create a blank trip or import an itinerary from JSON / AI.</p>
              <div className="flex justify-center gap-2">
                <button type="button" className="btn btn-primary" onClick={() => setNewTripMode('blank')}>New trip</button>
                <button type="button" className="btn" onClick={() => setNewTripMode('import')}>Import JSON</button>
              </div>
            </div>
          ) : tab === 'Today' ? (
            <Overview go={go} />
          ) : tab === 'Plan' ? (
            <Itinerary dayId={dayId} setDayId={setDayId} />
          ) : tab === 'Money' ? (
            <MoneyView subTab={moneyTab} setSubTab={setMoneyTab} />
          ) : (
            <VaultPacking subTab={listsTab} setSubTab={setListsTab} />
          )}
        </main>
      </div>

      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-stone-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)] dark:border-stone-800 dark:bg-stone-900/95"
      >
        {TABS.map(({ id, label, Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              aria-current={active ? 'page' : undefined}
              className={
                'flex min-h-14 flex-col items-center justify-center gap-0.5 py-2 text-[11px] transition-colors ' +
                (active
                  ? 'font-semibold text-rose-700 dark:text-rose-400'
                  : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200')
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          )
        })}
      </nav>

      {switcherOpen && (
        <Sheet
          title="Your trips"
          onClose={() => setSwitcherOpen(false)}
          footer={
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => { setSwitcherOpen(false); setNewTripMode('blank') }}
              >
                <PlusIcon /> New trip
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => { setSwitcherOpen(false); setNewTripMode('import') }}
              >
                Import JSON / AI
              </button>
            </div>
          }
        >
          {app.trips.length === 0 ? (
            <p className="muted py-4 text-center">No trips yet.</p>
          ) : (
            <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
              {app.trips.map((t) => {
                const selected = t.id === app.trip?.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      app.setTripId(t.id)
                      setDayId('')
                      setSwitcherOpen(false)
                    }}
                    className={
                      'flex w-full items-center justify-between gap-3 px-3 py-3 text-left transition-colors first:rounded-t-xl last:rounded-b-xl ' +
                      (selected ? 'bg-rose-50/70 dark:bg-rose-950/30' : 'hover:bg-stone-50 dark:hover:bg-stone-800/50')
                    }
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{t.name}</p>
                      <p className="muted text-xs">
                        {fmtRange(t.start, t.end)}
                        {app.roleOf(t.id) !== 'local' && ` · ${app.roleOf(t.id) === 'viewer' ? 'Shared · view only' : app.roleOf(t.id) === 'owner' ? 'In your account' : 'Shared'}`}
                      </p>
                    </div>
                    {selected && <CheckIcon className="h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />}
                  </button>
                )
              })}
            </div>
          )}
        </Sheet>
      )}

      <InviteDialog />

      {newTripMode && (
        <NewTripModal initialMode={newTripMode} onClose={() => setNewTripMode(null)} />
      )}
    </AppContext.Provider>
  )
}
