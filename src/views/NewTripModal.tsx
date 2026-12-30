import { useState } from 'react'
import { useApp } from '../store'
import { Modal, onForm } from '../ui'
import { CURRENCIES, datesBetween, today, uid } from '../utils'
import ImportTrip from './ImportTrip'

export default function NewTripModal({ onClose }: { onClose: () => void }) {
  const { save, setTripId } = useApp()
  const [mode, setMode] = useState<'blank' | 'import'>('blank')
  const submit = onForm((v) => {
    if (v.end < v.start) return alert('End date is before the start date.')
    const id = uid()
    save('trips', { id, name: v.name, start: v.start, end: v.end, home: v.home, currencies: [v.currency], budget: +v.budget, dailyCap: Math.round(+v.budget / datesBetween(v.start, v.end).length), shoppingBudget: 0 })
    save('days', ...datesBetween(v.start, v.end).map((date, i) => ({ tripId: id, date, title: `Day ${i + 1}`, transit: '', weather: '', rainPlan: '' })))
    save('travellers', { tripId: id, name: 'Me' })
    setTripId(id)
    onClose()
  })
  return (
    <Modal title="New trip" onClose={onClose}>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <button className={`btn ${mode === 'blank' ? 'btn-primary' : ''}`} onClick={() => setMode('blank')}>Blank trip</button>
        <button className={`btn ${mode === 'import' ? 'btn-primary' : ''}`} onClick={() => setMode('import')}>Import JSON / AI</button>
      </div>
      {mode === 'import' ? <ImportTrip onDone={(id) => { setTripId(id); onClose() }} /> : (
      <form onSubmit={submit} className="grid gap-2">
        <input className="field" name="name" placeholder="Trip name" required />
        <label>Start<input className="field" type="date" name="start" defaultValue={today()} required /></label>
        <label>End<input className="field" type="date" name="end" defaultValue={today()} required /></label>
        <label>Home currency<select className="field" name="home">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Destination currency<select className="field" name="currency" defaultValue="JPY">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <input className="field" type="number" min="0" name="budget" placeholder="Total budget" required />
        <button className="btn btn-primary">Create trip</button>
      </form>
      )}
    </Modal>
  )
}
