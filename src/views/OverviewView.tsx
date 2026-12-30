import { useState } from 'react'
import type { NavOptions, Tab } from '../App'
import { ChevronRightIcon, MapPinIcon, TicketIcon } from '../icons'
import { useApp } from '../store'
import { BookingPreview, Meter, PageHeader } from '../ui'
import { daysUntil, fmtDate, fmtRange, mapsUrl, today } from '../utils'

export default function Overview({ go }: { go: (t: Tab, opts?: NavOptions) => void }) {
  const { trip, of, fmtHome } = useApp()
  const [preview, setPreview] = useState('')
  const t = trip!
  const days = of('days').sort((a, b) => a.date.localeCompare(b.date))
  const now = new Date().toTimeString().slice(0, 5)
  const next = days
    .flatMap((d) =>
      of('stops')
        .filter((s) => s.dayId === d.id)
        .sort((a, b) => a.order - b.order)
        .map((s) => ({ s, d })),
    )
    .find(({ s, d }) => d.date > today() || (d.date === today() && (!s.time || s.time >= now)))
  const spent = of('expenses').reduce((n, e) => n + e.homeAmount, 0)
  const buys = of('buys')
  const packing = of('packing')
  const bought = buys.filter((b) => b.bought).length
  const packed = packing.filter((p) => p.packed).length
  const left = daysUntil(t.start)
  const countdown = left > 0 ? `${left} day${left > 1 ? 's' : ''} to go` : daysUntil(t.end) >= 0 ? 'On the trip' : 'Trip ended'
  const bookings = of('bookings')

  return (
    <div className="grid gap-3">
      <PageHeader title="Today" />

      <div className={`relative overflow-hidden rounded-2xl text-white ${t.id === 'tokyo-demo' ? '' : 'bg-rose-800 dark:bg-rose-900'}`}>
        {t.id === 'tokyo-demo' && (
          <img src="./tokyo-banner.jpg" alt="Illustration of Tokyo and Mount Fuji" className="h-36 w-full object-cover" />
        )}
        <div className={`${t.id === 'tokyo-demo' ? 'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/45 to-transparent pt-6' : ''} flex items-center justify-between gap-2 p-3.5`}>
          <p className="text-sm font-medium">{fmtRange(t.start, t.end)}</p>
          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-rose-800">{countdown}</span>
        </div>
      </div>

      {next && (
        <div className="card grid gap-2">
          <p className="muted text-xs font-medium uppercase tracking-wide">
            Up next · {fmtDate(next.d.date)}{next.s.time ? ` · ${next.s.time}` : ''}
          </p>
          <div>
            <p className="font-semibold">{next.s.title}</p>
            {next.s.place && <p className="muted">{next.s.place}</p>}
          </div>
          <div className="flex gap-2">
            <a className="btn" href={mapsUrl(next.s.place || next.s.title)} target="_blank" rel="noreferrer">
              <MapPinIcon /> Maps
            </a>
            {next.s.bookingId && bookings.some((b) => b.id === next.s.bookingId) && (
              <button type="button" className="btn" onClick={() => setPreview(next.s.bookingId)}>
                <TicketIcon /> Booking
              </button>
            )}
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

      {preview && <BookingPreview id={preview} onClose={() => setPreview('')} />}
    </div>
  )
}
