import { useState } from 'react'
import { seed } from '../seed'
import { useApp, useStored } from '../store'
import { driveSync, merge, parseFile } from '../sync'
import type { Data } from '../types'
import { appendRecords, exportTripFile, parseTripText, tripFileToRecords } from '../tripFile'
import { ActionMenu, PageHeader, SegmentedControl, Sheet, onForm } from '../ui'
import { today } from '../utils'
import SharingPanel from './SharingPanel'

function download(name: string, body: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function Settings({
  dark,
  setDark,
}: {
  dark: boolean
  setDark: (v: boolean) => void
}) {
  const app = useApp()
  const readOnly = app.readOnly
  const { tripRole, cloud } = app
  const { data, localData, setData, trip, of, save, remove, setTripId, addTrips } = app
  const [clientId, setClientId] = useStored('th.clientId', () => '')
  const [pending, setPending] = useState<Data>()
  const [newTrips, setNewTrips] = useState<Data[]>()
  const [status, setStatus] = useState('')
  const diff = pending && merge(data, pending).diff

  async function drive(mode: 'push' | 'pull' | 'merge') {
    setStatus('Working…')
    try {
      const result = await driveSync(clientId.trim(), mode, localData)
      if (mode === 'pull') setPending(result)
      else setData((d) => merge(d, result).data)
      setStatus('Done.')
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Sync failed') }
  }

  return (
    <div className="grid gap-4">
      <PageHeader title="Settings" />

      {trip && (
        <section className="card grid gap-3" aria-label="Trip details">
          <h2 className="text-base font-semibold">Trip details</h2>
          <div className="grid gap-2">
            <p className="muted text-xs font-medium uppercase tracking-wide">Budgets ({trip.home})</p>
            <div className="grid grid-cols-3 gap-2">
              {([['budget', 'Trip'], ['dailyCap', 'Daily cap'], ['shoppingBudget', 'Shopping']] as const).map(([k, label]) => (
                <label key={k} className="grid gap-1 text-xs font-medium text-stone-600 dark:text-stone-400">
                  {label}
                  <input
                    key={trip.id + trip[k]}
                    className="field text-sm"
                    type="number"
                    min="0"
                    defaultValue={trip[k]}
                    onBlur={(e) => +e.target.value !== trip[k] && save('trips', { id: trip.id, [k]: +e.target.value })}
                    disabled={readOnly}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="grid gap-2 border-t border-stone-200 pt-3 dark:border-stone-800">
            <p className="muted text-xs font-medium uppercase tracking-wide">Travellers</p>
            {of('travellers').length > 0 && (
              <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                {of('travellers').map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className="truncate text-sm font-medium">{p.name}</span>
                    {!readOnly && <ActionMenu
                      label={`More actions for ${p.name}`}
                      title={p.name}
                      items={[
                        {
                          label: 'Remove traveller',
                          danger: true,
                          onClick: () => {
                            if (of('expenses').some((e) => e.paidBy === p.id || p.id in e.shares)) {
                              return alert('This person is in an expense. Delete those expenses first.')
                            }
                            if (confirm(`Remove “${p.name}” from this trip?`)) remove('travellers', p.id)
                          },
                        },
                      ]}
                    />}
                  </div>
                ))}
              </div>
            )}
            {!readOnly && <form
              className="flex gap-2"
              onSubmit={(e) => {
                const f = e.currentTarget
                onForm((v) => {
                  save('travellers', { tripId: trip.id, name: v.name })
                  f.reset()
                })(e)
              }}
            >
              <input className="field" name="name" placeholder="Add traveller name" required />
              <button type="submit" className="btn shrink-0">Add</button>
            </form>}
          </div>
        </section>
      )}

      <SharingPanel />

      <section className="card grid gap-3" aria-label="Share and backup">
        <h2 className="text-base font-semibold">Share and backup</h2>
        <div className="grid gap-2">
          {trip && (
            <button
              type="button"
              className="btn w-full justify-between"
              onClick={() => {
                const f = exportTripFile(data, trip.id)
                if (f) {
                  download(
                    `${trip.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'trip'}.json`,
                    JSON.stringify(f, null, 2),
                    'application/json',
                  )
                }
              }}
            >
              <span>Share this trip</span>
              <span className="muted text-xs">.json</span>
            </button>
          )}
          <button
            type="button"
            className="btn w-full justify-between"
            onClick={() => download(`triphelper-${today()}.json`, JSON.stringify(data, null, 2), 'application/json')}
          >
            <span>Back up all trips</span>
            <span className="muted text-xs">.json</span>
          </button>
        </div>

        <label className="grid gap-1 border-t border-stone-200 pt-3 text-sm font-medium dark:border-stone-800">
          Import & merge file
          <input
            className="field text-sm"
            type="file"
            accept=".json"
            onChange={async (e) => {
              const input = e.target
              const file = input.files?.[0]
              if (!file) return
              try {
                const text = await file.text()
                try {
                  setPending(parseFile(text))
                  setNewTrips(undefined)
                } catch (err) {
                  // Not a backup: maybe a single-trip file (e.g. from the AI prompt). Offer to add it as a new trip.
                  const r = parseTripText(text)
                  if (!r?.ok) throw err
                  setPending(undefined)
                  setNewTrips(r.trips.map((t) => tripFileToRecords(t.file, app.toHome).data))
                }
                setStatus('')
              } catch (err) { setStatus(err instanceof Error ? err.message : 'Bad file') }
              input.value = ''
            }}
          />
        </label>
      </section>

      <section className="card grid gap-3" aria-label="Google Drive">
        <h2 className="text-base font-semibold">Google Drive</h2>
        <label className="grid gap-1 text-sm font-medium">
          OAuth 2.0 Web Client ID
          <input
            className="field"
            placeholder="Optional — paste client ID"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={!clientId.trim()}
          onClick={() => drive('merge')}
        >
          Sync
        </button>
        <details className="border-t border-stone-200 pt-2 dark:border-stone-800">
          <summary className="cursor-pointer text-sm font-medium text-stone-600 dark:text-stone-400">
            Advanced
          </summary>
          <div className="mt-2.5 grid gap-2">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn" disabled={!clientId.trim()} onClick={() => drive('push')}>
                Push
              </button>
              <button type="button" className="btn" disabled={!clientId.trim()} onClick={() => drive('pull')}>
                Pull
              </button>
            </div>
            <p className="muted text-xs">Push overwrites the Drive file with this device’s data.</p>
          </div>
        </details>
      </section>

      {status && <p role="status" className="card text-sm font-medium">{status}</p>}

      <section className="card grid gap-3" aria-label="Appearance">
        <h2 className="text-base font-semibold">Appearance</h2>
        <SegmentedControl
          label="Theme"
          value={dark ? 'dark' : 'light'}
          onChange={(v) => setDark(v === 'dark')}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </section>

      <section
        className="card grid gap-2 border-red-200 dark:border-red-900/60"
        aria-label="Danger zone"
      >
        <h2 className="text-base font-semibold text-red-700 dark:text-red-400">Danger zone</h2>
        {trip && tripRole === 'local' && (
          <button
            type="button"
            className="btn btn-danger w-full"
            onClick={() => {
              if (confirm(`Delete the trip “${trip.name}”?`)) remove('trips', trip.id)
            }}
          >
            Delete this trip
          </button>
        )}
        {trip && tripRole === 'owner' && (
          <button
            type="button"
            className="btn btn-danger w-full"
            onClick={() => {
              if (confirm(`Delete the shared trip “${trip.name}” for everyone?`)) {
                cloud.api()?.deleteCloudTrip(cloud.user!, trip.id).catch(() => alert('Could not delete this trip.'))
              }
            }}
          >
            Delete this shared trip
          </button>
        )}
        {trip && (tripRole === 'editor' || tripRole === 'viewer') && (
          <button
            type="button"
            className="btn btn-danger w-full"
            onClick={() => {
              if (confirm(`Leave “${trip.name}”? You will need a new invite link to rejoin.`)) {
                cloud.api()?.leaveTrip(cloud.user!, trip.id).catch(() => alert('Could not leave this trip.'))
              }
            }}
          >
            Leave this shared trip
          </button>
        )}
        <button
          type="button"
          className="btn btn-danger w-full"
          onClick={() => {
            if (!confirm('Restore the Tokyo demo trip? Your other trips are kept.')) return
            const s = seed()
            for (const [c, list] of Object.entries(s)) {
              if (Array.isArray(list)) save(c as 'trips', ...list.map((r) => ({ ...r, deletedAt: undefined })))
            }
          }}
        >
          Reset demo trip
        </button>
      </section>

      {newTrips && (
        <Sheet
          title="Add as new trip?"
          onClose={() => setNewTrips(undefined)}
          footer={
            <button
              type="button"
              className="btn btn-primary w-full"
              onClick={() => {
                void addTrips(newTrips.reduce(appendRecords, { version: 1, trips: [], travellers: [], days: [], stops: [], buys: [], expenses: [], bookings: [], packing: [] }))
                setTripId(newTrips[0].trips[0].id)
                setNewTrips(undefined)
                setStatus('Trip added.')
              }}
            >
              Add as new trip
            </button>
          }
        >
          <p className="font-semibold">{newTrips.map((d) => d.trips[0].name).join(', ')}</p>
          <p className="muted mt-1">
            This is a trip file, not a backup. It will be added as {newTrips.length > 1 ? 'new trips' : 'a new trip'}; existing trips are not changed.
          </p>
        </Sheet>
      )}

      {pending && diff && (
        <Sheet
          title="Review changes"
          onClose={() => setPending(undefined)}
          footer={
            <button
              type="button"
              className="btn btn-primary w-full"
              onClick={() => {
                setData((d) => merge(d, pending).data)
                setPending(undefined)
                setStatus('Merged.')
              }}
            >
              Apply merge
            </button>
          }
        >
          <p>{diff.added} added · {diff.updated} updated · {diff.deleted} deleted</p>
        </Sheet>
      )}
    </div>
  )
}
