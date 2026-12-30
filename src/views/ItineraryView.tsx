import { useState } from 'react'
import { EditIcon, MapPinIcon, PlusIcon, SparklesIcon, TicketIcon } from '../icons'
import { isForecastable, needsRainHint, useTripWeather, weatherLabel } from '../weather'
import AskAiSheet from './AskAiSheet'
import { useApp } from '../store'
import type { Day, Stop } from '../types'
import { ActionMenu, BookingPreview, Meter, PageHeader, Sheet, onForm } from '../ui'
import { fmtDate, mapsUrl, today } from '../utils'

export default function Itinerary({ dayId, setDayId }: { dayId: string; setDayId: (id: string) => void }) {
  const { trip, of, save, remove, fmtHome, readOnly } = useApp()
  const [drag, setDrag] = useState('')
  const [preview, setPreview] = useState('')
  const [editingDay, setEditingDay] = useState(false)
  const [addingStop, setAddingStop] = useState(false)
  const [editingStop, setEditingStop] = useState<Stop | null>(null)
  const [movingStop, setMovingStop] = useState<Stop | null>(null)
  const [askAiOpen, setAskAiOpen] = useState(false)
  const [aiStatus, setAiStatus] = useState('')
  const [rainHighlight, setRainHighlight] = useState(false)

  const days = of('days').sort((a, b) => a.date.localeCompare(b.date))
  const allStops = of('stops')
  const weatherByDate = useTripWeather(trip, days, allStops)
  const dayIndex = Math.max(0, days.findIndex((d) => d.id === dayId))
  const day = days[dayIndex]
  if (!day) {
    return (
      <div className="grid gap-3">
        <PageHeader title="Plan" />
        <p className="card muted">This trip has no days.</p>
      </div>
    )
  }

  const stops = of('stops').filter((s) => s.dayId === day.id).sort((a, b) => a.order - b.order)
  const bookings = of('bookings')
  const spent = of('expenses').filter((e) => e.date === day.date).reduce((n, e) => n + e.homeAmount, 0)

  function move(id: string, to: number) {
    const from = stops.findIndex((s) => s.id === id)
    if (from < 0 || to < 0 || to >= stops.length) return
    const next = [...stops]
    next.splice(to, 0, ...next.splice(from, 1))
    save('stops', ...next.map((s, order) => ({ id: s.id, order })))
  }

  const nextOrder = (d: string) => Math.max(-1, ...of('stops').filter((s) => s.dayId === d).map((s) => s.order)) + 1

  const dayNotes = [
    { label: 'Transit', value: day.transit },
    { label: 'Weather', value: day.weather },
    { label: 'Rain backup', value: day.rainPlan },
  ].filter((n) => n.value.trim())

  return (
    <div className="grid gap-3">
      <PageHeader
        title="Plan"
        action={
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn" onClick={() => { setAiStatus(''); setAskAiOpen(true) }}>
              <SparklesIcon className="h-4 w-4 text-rose-700 dark:text-rose-400" />
              Ask AI
            </button>
            {!readOnly && (
              <button type="button" className="btn btn-primary" onClick={() => setAddingStop(true)}>
                <PlusIcon /> Stop
              </button>
            )}
          </div>
        }
      />
      {aiStatus && (
        <div role="status" className="card flex items-center justify-between gap-2 !py-2.5 text-sm font-medium">
          <span>{aiStatus}</span>
          <button type="button" className="muted text-xs underline" onClick={() => setAiStatus('')}>Dismiss</button>
        </div>
      )}

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
        {days.map((d, i) => (
          <button
            key={d.id}
            type="button"
            onClick={() => setDayId(d.id)}
            className={`chip ${d.id === day.id ? 'chip-active' : ''}`}
          >
            Day {i + 1} · {fmtDate(d.date)}
          </button>
        ))}
      </div>

      <div className="card grid gap-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="muted text-xs font-medium uppercase tracking-wide">
              Day {dayIndex + 1} · {fmtDate(day.date)}
            </p>
            <h2 className="text-base font-semibold">{day.title || `Day ${dayIndex + 1}`}</h2>
          </div>
          {!readOnly && <button
            type="button"
            className="btn shrink-0"
            aria-label="Edit day notes"
            onClick={() => setEditingDay(true)}
          >
            <EditIcon /> Edit
          </button>}
        </div>

        {(() => {
          const fc = !day.weather.trim() ? weatherByDate[day.date] : undefined
          const outOfRange = !day.weather.trim() && !fc && day.date > today() && !isForecastable(day.date, today())
          return (
            <>
              {fc && (
                <div className="grid gap-1.5">
                  <p className="text-sm font-medium text-stone-800 dark:text-stone-200">
                    <span aria-hidden="true" className="mr-1.5">{weatherLabel(fc.code).icon}</span>
                    {weatherLabel(fc.code).label} · {fc.minTemp}°–{fc.maxTemp}°C · {fc.precipProb}% rain
                    {fc.place ? <span className="muted text-xs"> ({fc.place})</span> : null}
                  </p>
                  {needsRainHint(fc.precipProb) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (day.rainPlan.trim()) {
                          setRainHighlight(true)
                          setTimeout(() => setRainHighlight(false), 2000)
                        } else if (!readOnly) {
                          setEditingDay(true)
                        }
                      }}
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-left text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                      High rain chance ({fc.precipProb}%) — {day.rainPlan.trim() ? 'see rain backup below' : readOnly ? 'no rain backup noted' : 'tap to add a rain backup'}
                    </button>
                  )}
                </div>
              )}
              {outOfRange && <p className="muted text-xs">Weather forecast not yet available (more than 16 days away).</p>}
              {dayNotes.length > 0 ? (
                <dl className="grid gap-1.5 text-sm">
                  {dayNotes.map((n) => (
                    <div
                      key={n.label}
                      className={`grid gap-0.5 ${n.label === 'Rain backup' && rainHighlight ? 'rounded-lg bg-amber-100/80 p-1.5 dark:bg-amber-950/60' : ''}`}
                    >
                      <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">{n.label}</dt>
                      <dd className="text-stone-800 dark:text-stone-200">{n.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : !fc && !outOfRange ? (
                <p className="muted text-xs">No transit, weather, or rain notes yet.</p>
              ) : null}
            </>
          )
        })()}

        <Meter label="Spent today" value={spent} max={trip!.dailyCap} text={`${fmtHome(spent)} / ${fmtHome(trip!.dailyCap)}`} />
      </div>

      {stops.length === 0 ? (
        <div className="card py-6 text-center">
          <p className="muted">No stops planned for Day {dayIndex + 1}.</p>
          {!readOnly && (
            <button type="button" className="btn btn-primary mt-3" onClick={() => setAddingStop(true)}>
              <PlusIcon /> Add first stop
            </button>
          )}
        </div>
      ) : (
        <div className="card !p-0">
          <ol className="divide-y divide-stone-200 dark:divide-stone-800">
            {stops.map((s, i) => {
              const hasBooking = Boolean(s.bookingId && bookings.some((b) => b.id === s.bookingId))
              return (
                <li
                  key={s.id}
                  draggable={!readOnly}
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', s.id); setDrag(s.id) }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); move(drag, i) }}
                  className="relative flex gap-3 px-4 py-3"
                >
                  <div className="flex w-12 shrink-0 flex-col items-center pt-0.5">
                    <span className="font-mono text-xs font-semibold text-stone-600 dark:text-stone-400">
                      {s.time || '—'}
                    </span>
                    <span className="mt-1.5 h-2.5 w-2.5 rounded-full bg-rose-600 ring-4 ring-rose-100 dark:bg-rose-500 dark:ring-rose-950" aria-hidden="true" />
                    {i < stops.length - 1 && (
                      <span className="mt-1 w-0.5 flex-1 bg-stone-200 dark:bg-stone-800" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => !readOnly && setEditingStop(s)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="font-semibold text-stone-900 dark:text-stone-100">{s.title}</p>
                        {s.place && <p className="muted text-xs">{s.place}</p>}
                      </button>
                      <ActionMenu
                        label={`More actions for ${s.title}`}
                        title={s.title}
                        items={[
                          { label: 'Edit stop', edit: true, onClick: () => setEditingStop(s) },
                          { label: 'Move up', edit: true, disabled: i === 0, onClick: () => move(s.id, i - 1) },
                          { label: 'Move down', edit: true, disabled: i === stops.length - 1, onClick: () => move(s.id, i + 1) },
                          days.length > 1 && { label: 'Move to another day…', edit: true, onClick: () => setMovingStop(s) },
                          {
                            label: 'Delete stop',
                            danger: true,
                            edit: true,
                            onClick: () => {
                              if (confirm(`Delete “${s.title}”?`)) remove('stops', s.id)
                            },
                          },
                        ]}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap gap-2">
                      <a
                        className="btn min-h-9 px-2.5 py-1 text-xs"
                        href={mapsUrl(s.place || s.title)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MapPinIcon className="h-3.5 w-3.5" /> Maps
                      </a>
                      {hasBooking && (
                        <button
                          type="button"
                          className="btn min-h-9 px-2.5 py-1 text-xs"
                          onClick={() => setPreview(s.bookingId)}
                        >
                          <TicketIcon className="h-3.5 w-3.5" /> Booking
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      )}

      {editingDay && (
        <EditDaySheet
          day={day}
          dayNumber={dayIndex + 1}
          onClose={() => setEditingDay(false)}
          onSave={(patch) => {
            save('days', { id: day.id, ...patch })
            setEditingDay(false)
          }}
        />
      )}

      {addingStop && (
        <StopSheet
          title={`Add stop · Day ${dayIndex + 1}`}
          submitLabel="Add stop"
          bookings={bookings}
          onClose={() => setAddingStop(false)}
          onSave={(v) => {
            save('stops', {
              tripId: trip!.id,
              dayId: day.id,
              order: nextOrder(day.id),
              time: v.time,
              title: v.title,
              place: v.place,
              bookingId: v.bookingId,
            })
            setAddingStop(false)
          }}
        />
      )}

      {editingStop && (
        <StopSheet
          title="Edit stop"
          submitLabel="Save changes"
          initial={editingStop}
          bookings={bookings}
          onClose={() => setEditingStop(null)}
          onSave={(v) => {
            save('stops', {
              id: editingStop.id,
              time: v.time,
              title: v.title,
              place: v.place,
              bookingId: v.bookingId,
            })
            setEditingStop(null)
          }}
        />
      )}

      {movingStop && (
        <Sheet title={`Move “${movingStop.title}”`} onClose={() => setMovingStop(null)}>
          <div className="grid gap-1.5">
            {days.map((d, n) => (
              <button
                key={d.id}
                type="button"
                disabled={d.id === day.id}
                className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium hover:bg-stone-100 disabled:opacity-40 dark:hover:bg-stone-800"
                onClick={() => {
                  save('stops', { id: movingStop.id, dayId: d.id, order: nextOrder(d.id) })
                  setMovingStop(null)
                }}
              >
                <span>Day {n + 1} · {fmtDate(d.date)}</span>
                <span className="muted truncate pl-2 text-xs">{d.title}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {preview && <BookingPreview id={preview} onClose={() => setPreview('')} />}
      {askAiOpen && <AskAiSheet onClose={() => setAskAiOpen(false)} onApplied={(s) => setAiStatus(s)} />}
    </div>
  )
}

function EditDaySheet({
  day,
  dayNumber,
  onClose,
  onSave,
}: {
  day: Day
  dayNumber: number
  onClose: () => void
  onSave: (patch: Pick<Day, 'title' | 'transit' | 'weather' | 'rainPlan'>) => void
}) {
  return (
    <Sheet
      title={`Edit Day ${dayNumber}`}
      onClose={onClose}
      footer={
        <button type="submit" form="edit-day-form" className="btn btn-primary w-full">
          Save day
        </button>
      }
    >
      <form
        id="edit-day-form"
        className="grid gap-3"
        onSubmit={onForm((v) =>
          onSave({
            title: v.title ?? '',
            transit: v.transit ?? '',
            weather: v.weather ?? '',
            rainPlan: v.rainPlan ?? '',
          }),
        )}
      >
        <label className="grid gap-1 text-sm font-medium">
          Day title
          <input className="field" name="title" defaultValue={day.title} placeholder={`Day ${dayNumber}`} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Transit / pass notes
          <textarea className="field min-h-20" name="transit" defaultValue={day.transit} placeholder="e.g. Suica card, JR Pass" />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Weather note
          <input className="field" name="weather" defaultValue={day.weather} placeholder="e.g. Cool evening, bring jacket" />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Rainy-day backup
          <textarea className="field min-h-20" name="rainPlan" defaultValue={day.rainPlan} placeholder="Indoor alternative" />
        </label>
      </form>
    </Sheet>
  )
}

function StopSheet({
  title,
  submitLabel,
  initial,
  bookings,
  onClose,
  onSave,
}: {
  title: string
  submitLabel: string
  initial?: Stop
  bookings: { id: string; title: string }[]
  onClose: () => void
  onSave: (v: { time: string; title: string; place: string; bookingId: string }) => void
}) {
  const hasDetails = Boolean(initial?.place || initial?.bookingId)
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <button type="submit" form="stop-form" className="btn btn-primary w-full">
          {submitLabel}
        </button>
      }
    >
      <form
        id="stop-form"
        className="grid gap-3"
        onSubmit={onForm((v) =>
          onSave({
            time: v.time ?? '',
            title: v.title ?? '',
            place: v.place ?? '',
            bookingId: v.bookingId ?? '',
          }),
        )}
      >
        <label className="grid gap-1 text-sm font-medium">
          What
          <input className="field" name="title" defaultValue={initial?.title ?? ''} placeholder="e.g. Senso-ji Temple" required />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Time
          <input className="field" type="time" name="time" defaultValue={initial?.time ?? ''} />
        </label>
        <details open={hasDetails} className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
          <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">
            More details
          </summary>
          <div className="mt-3 grid gap-3">
            <label className="grid gap-1 text-sm font-medium">
              Place (for Maps)
              <input className="field" name="place" defaultValue={initial?.place ?? ''} placeholder="Address or landmark" />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Linked booking
              <select className="field" name="bookingId" defaultValue={initial?.bookingId ?? ''}>
                <option value="">No linked booking</option>
                {bookings.map((b) => (
                  <option key={b.id} value={b.id}>{b.title}</option>
                ))}
              </select>
            </label>
          </div>
        </details>
      </form>
    </Sheet>
  )
}
