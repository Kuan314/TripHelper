import { useEffect, useState } from 'react'
import type { NavOptions, Tab } from '../App'
import { ChevronRightIcon, NavigationIcon, PlusIcon, SparklesIcon, TicketIcon } from '../icons'
import { useApp } from '../store'
import { computeTripNow, directionsUrl } from '../tripNow'
import { BookingPreview, Meter, PageHeader } from '../ui'
import { daysUntil, fmtDate, fmtRange } from '../utils'
import { isForecastable, needsRainHint, useTripWeather, weatherLabel } from '../weather'
import AskAiSheet from './AskAiSheet'
import QuickExpenseSheet from './QuickExpenseSheet'

export default function Overview({ go }: { go: (t: Tab, opts?: NavOptions) => void }) {
  const { trip, of, fmtHome, readOnly } = useApp()
  const [preview, setPreview] = useState('')
  const [askAiOpen, setAskAiOpen] = useState(false)
  const [quickExpOpen, setQuickExpOpen] = useState(false)
  const [aiStatus, setAiStatus] = useState('')
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  const t = trip!
  const days = of('days').sort((a, b) => a.date.localeCompare(b.date))
  const stops = of('stops')
  const bookings = of('bookings')
  const tripNow = computeTripNow(t, days, stops, bookings, now)
  const weatherByDate = useTripWeather(t, days, stops)

  const spent = of('expenses').reduce((n, e) => n + e.homeAmount, 0)
  const buys = of('buys')
  const packing = of('packing')
  const bought = buys.filter((b) => b.bought).length
  const packed = packing.filter((p) => p.packed).length
  const left = daysUntil(t.start)
  const badge =
    tripNow.phase === 'before'
      ? `${left} day${left === 1 ? '' : 's'} to go`
      : tripNow.phase === 'during'
        ? tripNow.dayNumber > 0
          ? `Day ${tripNow.dayNumber} of ${tripNow.totalDays}`
          : 'On the trip'
        : 'Trip ended'

  // Pick the day to show weather for: today during the trip, otherwise the next stop's day.
  const weatherDay = tripNow.todayDay ?? tripNow.next?.day
  const manualWeather = weatherDay?.weather.trim() ?? ''
  const autoWeather = weatherDay && !manualWeather ? weatherByDate[weatherDay.date] : undefined
  const forecastOutOfRange =
    Boolean(weatherDay && !manualWeather && !autoWeather && weatherDay.date > tripNow.todayIso && !isForecastable(weatherDay.date, tripNow.todayIso))

  return (
    <div className="grid gap-3">
      <PageHeader
        title="Today"
        action={
          <div className="flex gap-1.5">
            <button type="button" className="btn" onClick={() => go('Lists', { listsTab: 'Translate' })}>
              <span aria-hidden="true" className="text-xs font-bold text-rose-700 dark:text-rose-400">あ</span>
              Translate
            </button>
            <button type="button" className="btn" onClick={() => { setAiStatus(''); setAskAiOpen(true) }}>
              <SparklesIcon className="h-4 w-4 text-rose-700 dark:text-rose-400" />
              Ask AI
            </button>
          </div>
        }
      />

      {aiStatus && (
        <div role="status" className="card flex items-center justify-between gap-2 !py-2.5 text-sm font-medium">
          <span>{aiStatus}</span>
          <button type="button" className="muted text-xs underline" onClick={() => setAiStatus('')}>Dismiss</button>
        </div>
      )}

      <div className={`relative overflow-hidden rounded-2xl text-white ${t.id === 'tokyo-demo' ? '' : 'bg-rose-800 dark:bg-rose-900'}`}>
        {t.id === 'tokyo-demo' && (
          <img src="./tokyo-banner.jpg" alt="Illustration of Tokyo and Mount Fuji" className="h-36 w-full object-cover" />
        )}
        <div className={`${t.id === 'tokyo-demo' ? 'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/45 to-transparent pt-6' : ''} flex items-center justify-between gap-2 p-3.5`}>
          <p className="text-sm font-medium">{fmtRange(t.start, t.end)}</p>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-rose-800">{badge}</span>
        </div>
      </div>

      {/* What's next card */}
      {tripNow.phase === 'after' ? (
        <div className="card grid gap-1.5">
          <p className="muted text-xs font-medium uppercase tracking-wide">Trip completed</p>
          <p className="font-semibold">Hope you had a great trip!</p>
          <p className="muted text-sm">
            {days.length} day{days.length === 1 ? '' : 's'} · {stops.length} stop{stops.length === 1 ? '' : 's'} · {fmtHome(spent)} spent
          </p>
        </div>
      ) : tripNow.next ? (
        <div className="card grid gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="muted text-xs font-medium uppercase tracking-wide">
              {tripNow.betweenDays
                ? 'Done for today · Next up'
                : tripNow.phase === 'before'
                  ? 'First up'
                  : 'Up next'}
              {' · '}
              {fmtDate(tripNow.next.day.date)}
              {tripNow.next.stop.time ? ` · ${tripNow.next.stop.time}` : ''}
            </p>
            <span className="shrink-0 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {tripNow.next.countdown}
            </span>
          </div>

          <div>
            <p className="text-base font-semibold">{tripNow.next.stop.title}</p>
            {tripNow.next.stop.place && <p className="muted">{tripNow.next.stop.place}</p>}
          </div>

          {tripNow.next.booking && (
            <button
              type="button"
              onClick={() => setPreview(tripNow.next!.booking!.id)}
              className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-left transition-colors hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-950 dark:hover:bg-stone-800"
            >
              <div className="min-w-0">
                <p className="muted text-xs">{tripNow.next.booking.title}</p>
                <p className="truncate font-mono text-base font-bold tracking-wide text-stone-900 dark:text-stone-100">
                  {tripNow.next.booking.code || 'View booking'}
                </p>
              </div>
              <span className="btn min-h-8 shrink-0 px-2.5 text-xs">
                <TicketIcon className="h-3.5 w-3.5" />
                {tripNow.next.booking.hasImage ? 'Pass / QR' : 'Open'}
              </span>
            </button>
          )}

          <div className="flex flex-wrap gap-2">
            <a
              className="btn btn-primary"
              href={directionsUrl(tripNow.next.stop.place || tripNow.next.stop.title)}
              target="_blank"
              rel="noreferrer"
            >
              <NavigationIcon className="h-4 w-4" /> Directions
            </a>
            <button
              type="button"
              className="btn"
              onClick={() => go('Plan', { dayId: tripNow.next!.day.id })}
            >
              View day
            </button>
          </div>
        </div>
      ) : (
        <div className="card grid gap-1">
          <p className="muted text-xs font-medium uppercase tracking-wide">
            {tripNow.phase === 'during' ? 'Today' : 'Itinerary'}
          </p>
          <p className="muted text-sm">No upcoming stops scheduled yet.</p>
        </div>
      )}

      {/* Weather card */}
      {weatherDay && (manualWeather || autoWeather || forecastOutOfRange) && (
        <div className="card grid gap-2 !py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="muted text-xs font-medium uppercase tracking-wide">
                Weather · {weatherDay.date === tripNow.todayIso ? 'Today' : fmtDate(weatherDay.date)}
                {autoWeather?.place ? ` · ${autoWeather.place}` : ''}
              </p>
              {manualWeather ? (
                <p className="mt-0.5 text-sm font-medium">{manualWeather}</p>
              ) : autoWeather ? (
                <p className="mt-0.5 text-sm font-semibold">
                  <span aria-hidden="true" className="mr-1.5">{weatherLabel(autoWeather.code).icon}</span>
                  {weatherLabel(autoWeather.code).label} · {autoWeather.minTemp}°–{autoWeather.maxTemp}°C · {autoWeather.precipProb}% rain
                </p>
              ) : (
                <p className="muted mt-0.5 text-sm">Forecast not yet available</p>
              )}
            </div>
          </div>
          {autoWeather && needsRainHint(autoWeather.precipProb) && (
            <button
              type="button"
              onClick={() => go('Plan', { dayId: weatherDay.id })}
              className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <span>
                High rain chance ({autoWeather.precipProb}%) — {weatherDay.rainPlan ? 'check rain plan' : 'add a rain backup'}
              </span>
              <ChevronRightIcon className="h-4 w-4 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* Rest of today's stops */}
      {tripNow.phase === 'during' && tripNow.restOfToday.length > 0 && (
        <div className="card !p-0">
          <p className="border-b border-stone-200 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:border-stone-800 dark:text-stone-400">
            Rest of today ({tripNow.restOfToday.length})
          </p>
          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {tripNow.restOfToday.map((s) => {
              const hasB = Boolean(s.bookingId && bookings.some((b) => b.id === s.bookingId))
              return (
                <div key={s.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {s.time && <span className="mr-2 font-mono text-xs text-stone-500 dark:text-stone-400">{s.time}</span>}
                      {s.title}
                    </p>
                    {s.place && <p className="muted truncate text-xs">{s.place}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {hasB && (
                      <button type="button" className="btn min-h-8 px-2 text-xs" onClick={() => setPreview(s.bookingId)} aria-label={`Booking for ${s.title}`}>
                        <TicketIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <a
                      className="btn min-h-8 px-2 text-xs"
                      href={directionsUrl(s.place || s.title)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Directions to ${s.title}`}
                    >
                      <NavigationIcon className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="card !p-0 divide-y divide-stone-200 dark:divide-stone-800">
        <button
          type="button"
          onClick={() => go('Money', { moneyTab: 'Expenses' })}
          className="block w-full px-4 py-3 text-left transition-colors first:rounded-t-2xl hover:bg-stone-50 dark:hover:bg-stone-800/50"
        >
          <Meter label="Budget used" value={spent} max={t.budget} text={`${fmtHome(t.budget - spent)} left`} />
        </button>
        <button
          type="button"
          onClick={() => go('Money', { moneyTab: 'Shopping' })}
          className="block w-full px-4 py-3 text-left transition-colors hover:bg-stone-50 dark:hover:bg-stone-800/50"
        >
          <Meter label="Shopping list" value={bought} max={buys.length} text={`${bought}/${buys.length}`} />
        </button>
        <button
          type="button"
          onClick={() => go('Lists', { listsTab: 'Packing' })}
          className="block w-full px-4 py-3 text-left transition-colors hover:bg-stone-50 dark:hover:bg-stone-800/50"
        >
          <Meter label="Packing" value={packed} max={packing.length} text={`${packed}/${packing.length}`} />
        </button>
        <button
          type="button"
          onClick={() => go('Money', { moneyTab: 'Currency' })}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium transition-colors last:rounded-b-2xl hover:bg-stone-50 dark:hover:bg-stone-800/50"
        >
          <span>Currency converter</span>
          <ChevronRightIcon className="h-4 w-4 text-stone-400" />
        </button>
      </div>

      {days.length > 0 && (
        <div className="card !p-0 divide-y divide-stone-200 dark:divide-stone-800">
          {days.map((d, i) => (
            <button
              key={d.id}
              type="button"
              onClick={() => go('Plan', { dayId: d.id })}
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-stone-50 dark:hover:bg-stone-800/50"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">
                  <span className="text-stone-500 dark:text-stone-400">Day {i + 1} · {fmtDate(d.date)} · </span>
                  {d.title}
                </p>
              </div>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-stone-400" />
            </button>
          ))}
        </div>
      )}

      {!readOnly && (
        <button
          type="button"
          aria-label="Quick add expense"
          onClick={() => setQuickExpOpen(true)}
          className="fixed right-4 bottom-20 z-20 flex h-13 w-13 items-center justify-center rounded-full bg-rose-700 text-white shadow-lg transition-transform hover:bg-rose-800 active:scale-95 dark:bg-rose-600 dark:hover:bg-rose-500"
        >
          <PlusIcon className="h-6 w-6" />
        </button>
      )}

      {preview && <BookingPreview id={preview} onClose={() => setPreview('')} />}
      {askAiOpen && <AskAiSheet onClose={() => setAskAiOpen(false)} onApplied={(s) => setAiStatus(s)} />}
      {quickExpOpen && <QuickExpenseSheet onClose={() => setQuickExpOpen(false)} />}
    </div>
  )
}
