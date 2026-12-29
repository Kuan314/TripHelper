import { useState } from 'react'
import { useApp } from '../store'
import type { Stop } from '../types'
import { BookingPreview, Meter, onForm } from '../ui'
import { fmtDate, mapsUrl } from '../utils'

export default function Itinerary({ dayId, setDayId }: { dayId: string; setDayId: (id: string) => void }) {
  const { trip, of, save, remove, fmtHome } = useApp()
  const [drag, setDrag] = useState('')
  const [preview, setPreview] = useState('')
  const days = of('days').sort((a, b) => a.date.localeCompare(b.date))
  const day = days.find((d) => d.id === dayId) ?? days[0]
  if (!day) return <p className="card">This trip has no days.</p>
  const stops = of('stops').filter((s) => s.dayId === day.id).sort((a, b) => a.order - b.order)
  const spent = of('expenses').filter((e) => e.date === day.date).reduce((n, e) => n + e.homeAmount, 0)

  function move(id: string, to: number) {
    const from = stops.findIndex((s) => s.id === id)
    if (from < 0 || to < 0 || to >= stops.length) return
    const next = [...stops]
    next.splice(to, 0, ...next.splice(from, 1))
    save('stops', ...next.map((s, order) => ({ id: s.id, order })))
  }
  const nextOrder = (d: string) => Math.max(-1, ...of('stops').filter((s) => s.dayId === d).map((s) => s.order)) + 1
  const notes = [['title', 'Day title'], ['transit', 'Transit / pass notes'], ['weather', 'Weather note'], ['rainPlan', 'Rainy-day backup']] as const
  return (
    <div className="grid gap-3">
      <div className="flex gap-2 overflow-x-auto">
        {days.map((d, i) => (
          <button key={d.id} className={`btn whitespace-nowrap ${d.id === day.id ? 'btn-primary' : ''}`} onClick={() => setDayId(d.id)}>Day {i + 1} · {fmtDate(d.date)}</button>
        ))}
      </div>
      <div className="card grid gap-2">
        {notes.map(([k, label]) => (
          <label key={k} className="muted">{label}
            <input key={day.id + day[k]} className="field" defaultValue={day[k]} onBlur={(e) => e.target.value !== day[k] && save('days', { id: day.id, [k]: e.target.value })} />
          </label>
        ))}
        <Meter label="Spent today" value={spent} max={trip!.dailyCap} text={`${fmtHome(spent)} / ${fmtHome(trip!.dailyCap)}`} />
      </div>
      {stops.map((s: Stop, i) => (
        <div key={s.id} className="card" draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', s.id); setDrag(s.id) }}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); move(drag, i) }}>
          <p className="font-semibold">{s.time} {s.title}</p>
          <p className="muted">{s.place}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn" aria-label="Move up" disabled={i === 0} onClick={() => move(s.id, i - 1)}>↑</button>
            <button className="btn" aria-label="Move down" disabled={i === stops.length - 1} onClick={() => move(s.id, i + 1)}>↓</button>
            <a className="btn" href={mapsUrl(s.place || s.title)} target="_blank" rel="noreferrer">Maps</a>
            {s.bookingId && of('bookings').some((b) => b.id === s.bookingId) && <button className="btn" onClick={() => setPreview(s.bookingId)}>Booking / QR</button>}
            <select aria-label="Move to day" className="btn bg-transparent" value={day.id} onChange={(e) => save('stops', { id: s.id, dayId: e.target.value, order: nextOrder(e.target.value) })}>
              {days.map((d, n) => <option key={d.id} value={d.id}>Day {n + 1}</option>)}
            </select>
            <button className="btn" onClick={() => confirm(`Delete “${s.title}”?`) && remove('stops', s.id)}>Delete</button>
          </div>
        </div>
      ))}
      <form className="card grid gap-2" onSubmit={(e) => {
        const form = e.currentTarget
        onForm((v) => { save('stops', { tripId: trip!.id, dayId: day.id, order: nextOrder(day.id), time: v.time, title: v.title, place: v.place, bookingId: v.bookingId }); form.reset() })(e)
      }}>
        <p className="font-semibold">Add stop</p>
        <input className="field" type="time" name="time" aria-label="Time" />
        <input className="field" name="title" placeholder="What" required />
        <input className="field" name="place" placeholder="Place (for Maps)" />
        <select className="field" name="bookingId" aria-label="Linked booking">
          <option value="">No linked booking</option>
          {of('bookings').map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select>
        <button className="btn btn-primary">Add</button>
      </form>
      {preview && <BookingPreview id={preview} onClose={() => setPreview('')} />}
    </div>
  )
}
