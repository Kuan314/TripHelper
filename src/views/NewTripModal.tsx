import { useState, type ReactNode } from 'react'
import { useApp } from '../store'
import { SegmentedControl, Sheet, onForm } from '../ui'
import { CURRENCIES, datesBetween, today, uid } from '../utils'
import ImportTrip from './ImportTrip'

export default function NewTripModal({
  onClose,
  initialMode = 'blank',
}: {
  onClose: () => void
  initialMode?: 'blank' | 'import'
}) {
  const { addTrips, setTripId } = useApp()
  const [mode, setMode] = useState<'blank' | 'import'>(initialMode)
  const [importFooter, setImportFooter] = useState<ReactNode>(null)

  const submit = onForm((v) => {
    if (v.end < v.start) return alert('End date is before the start date.')
    const id = uid()
    const now = Date.now()
    void addTrips({
      version: 1,
      trips: [{
      id,
      updatedAt: now,
      name: v.name,
      start: v.start,
      end: v.end,
      home: v.home,
      currencies: [v.currency],
      budget: +v.budget,
      dailyCap: Math.round(+v.budget / datesBetween(v.start, v.end).length),
      shoppingBudget: 0,
      }],
      travellers: [{ id: uid(), tripId: id, updatedAt: now, name: 'Me' }],
      days: datesBetween(v.start, v.end).map((date, i) => ({
        id: uid(),
        updatedAt: now,
        tripId: id,
        date,
        title: `Day ${i + 1}`,
        transit: '',
        weather: '',
        rainPlan: '',
      })),
      stops: [], buys: [], expenses: [], bookings: [], packing: [],
    })
    setTripId(id)
    onClose()
  })

  const footer =
    mode === 'import' ? (
      importFooter
    ) : (
      <button type="submit" form="new-trip-form" className="btn btn-primary w-full">
        Create trip
      </button>
    )

  return (
    <Sheet title={mode === 'import' ? 'Import trip' : 'New trip'} onClose={onClose} footer={footer}>
      <div className="mb-3">
        <SegmentedControl
          label="New trip method"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'blank', label: 'Blank trip' },
            { value: 'import', label: 'Import JSON / AI' },
          ]}
        />
      </div>
      {mode === 'import' ? (
        <ImportTrip
          onDone={(id) => {
            setTripId(id)
            onClose()
          }}
          setFooter={setImportFooter}
        />
      ) : (
        <form id="new-trip-form" onSubmit={submit} className="grid gap-3">
          <label className="grid gap-1 text-sm font-medium">
            Trip name
            <input className="field" name="name" placeholder="e.g. Tokyo Spring" required />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-sm font-medium">
              Start
              <input className="field" type="date" name="start" defaultValue={today()} required />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              End
              <input className="field" type="date" name="end" defaultValue={today()} required />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-sm font-medium">
              Home currency
              <select className="field" name="home">
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Destination
              <select className="field" name="currency" defaultValue="JPY">
                {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-sm font-medium">
            Total budget
            <input className="field" type="number" min="0" name="budget" placeholder="0" required />
          </label>
        </form>
      )}
    </Sheet>
  )
}
