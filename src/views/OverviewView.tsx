import { useState } from 'react'
import type { Tab } from '../App'
import { useApp } from '../store'
import { BookingPreview, Meter } from '../ui'
import { daysUntil, fmtDate, fmtRange, mapsUrl, today } from '../utils'

export default function Overview({ go }: { go: (t: Tab, day?: string) => void }) {
  const { trip, of, toHome, fmtHome } = useApp()
  const [amount, setAmount] = useState('1000')
  const [preview, setPreview] = useState('')
  const t = trip!
  const days = of('days').sort((a, b) => a.date.localeCompare(b.date))
  const now = new Date().toTimeString().slice(0, 5)
  const next = days.flatMap((d) => of('stops').filter((s) => s.dayId === d.id).sort((a, b) => a.order - b.order).map((s) => ({ s, d })))
    .find(({ s, d }) => d.date > today() || (d.date === today() && (!s.time || s.time >= now)))
  const spent = of('expenses').reduce((n, e) => n + e.homeAmount, 0)
  const buys = of('buys'), packing = of('packing')
  const bought = buys.filter((b) => b.bought).length, packed = packing.filter((p) => p.packed).length
  const left = daysUntil(t.start)
  const countdown = left > 0 ? `${left} day${left > 1 ? 's' : ''} to go` : daysUntil(t.end) >= 0 ? 'On the trip' : 'Trip ended'
  const cur = t.currencies[0] ?? t.home
  return (
    <div className="grid gap-3">
      <div className={`relative overflow-hidden rounded-2xl text-white ${t.id === 'tokyo-demo' ? '' : 'bg-rose-800'}`}>
        {t.id === 'tokyo-demo' && <img src="./tokyo-banner.jpg" alt="Illustration of Tokyo and Mount Fuji" className="h-44 w-full object-cover" />}
        <div className={`${t.id === 'tokyo-demo' ? 'absolute inset-x-0 bottom-0 bg-black/55' : ''} p-3`}>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-rose-800">{countdown}</span>
          <h1 className="text-xl font-bold">{t.name}</h1>
          <p className="text-sm">{fmtRange(t.start, t.end)}</p>
        </div>
      </div>
      {next && (
        <div className="card">
          <p className="muted">Next · {fmtDate(next.d.date)} {next.s.time}</p>
          <p className="font-semibold">{next.s.title}</p>
          <div className="mt-2 flex gap-2">
            <a className="btn" href={mapsUrl(next.s.place || next.s.title)} target="_blank" rel="noreferrer">Maps</a>
            {next.s.bookingId && <button className="btn" onClick={() => setPreview(next.s.bookingId)}>Booking</button>}
          </div>
        </div>
      )}
      <div className="card">
        <p className="muted mb-1">Quick convert</p>
        <div className="flex items-center gap-2">
          <input aria-label={`Amount in ${cur}`} className="field" type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <span>{cur}</span><span className="font-semibold whitespace-nowrap">= {fmtHome(toHome(+amount, cur))}</span>
        </div>
      </div>
      <div className="card grid gap-3">
        <Meter label="Budget used" value={spent} max={t.budget} text={`${fmtHome(t.budget - spent)} left`} />
        <Meter label="Buy list" value={bought} max={buys.length} text={`${bought}/${buys.length}`} />
        <Meter label="Packing" value={packed} max={packing.length} text={`${packed}/${packing.length}`} />
      </div>
      <div className="card grid gap-1">
        {days.map((d, i) => (
          <button key={d.id} className="btn text-left" onClick={() => go('Plan', d.id)}>Day {i + 1} · {fmtDate(d.date)} · {d.title}</button>
        ))}
      </div>
      {preview && <BookingPreview id={preview} onClose={() => setPreview('')} />}
    </div>
  )
}
