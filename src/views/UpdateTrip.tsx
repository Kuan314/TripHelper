import { useState } from 'react'
import { updatePrompt } from '../aiPrompt'
import { useApp } from '../store'
import { exportTripFile, parseTripText, type Issue } from '../tripFile'
import type { TripFile } from '../tripFileSchema'
import { planTripUpdate, restoreWrites, tripRecords, type UpdatePlan } from '../tripUpdate'
import type { Coll, Base, Data } from '../types'
import { Sheet } from '../ui'

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.append(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

export interface Snapshot { at: number; tripName: string; records: { coll: Coll; rec: Base }[] }
const snapKey = (tripId: string) => `th.prevTrip.${tripId}`

export function readSnapshot(tripId: string): Snapshot | undefined {
  try {
    const s = JSON.parse(localStorage.getItem(snapKey(tripId)) ?? '') as Snapshot
    if (s && Array.isArray(s.records)) return s
  } catch { /* none */ }
  return undefined
}

export function saveSnapshot(tripId: string, tripName: string, data: Data): Snapshot {
  const snap: Snapshot = { at: Date.now(), tripName, records: tripRecords(data, tripId) }
  try { localStorage.setItem(snapKey(tripId), JSON.stringify(snap)) } catch { /* storage full: no undo */ }
  return snap
}

export function clearSnapshot(tripId: string) {
  try { localStorage.removeItem(snapKey(tripId)) } catch { /* ignore */ }
}

const KIND_STYLE = {
  added: 'text-emerald-700 dark:text-emerald-400',
  changed: 'text-amber-700 dark:text-amber-400',
  removed: 'text-red-700 dark:text-red-400',
  kept: 'text-stone-500 dark:text-stone-400',
} as const
const KIND_MARK = { added: '+', changed: '~', removed: '−', kept: '•' } as const
const KIND_WORD = { added: 'added', changed: 'changed', removed: 'removed', kept: 'not in result, kept' } as const

export function ReviewUpdateBody({
  plan,
  warnings,
  removeMissing,
  setRemoveMissing,
  removeExpenses,
  setRemoveExpenses,
}: {
  plan: UpdatePlan
  warnings: Issue[]
  removeMissing: boolean
  setRemoveMissing: (v: boolean) => void
  removeExpenses: boolean
  setRemoveExpenses: (v: boolean) => void
}) {
  return (
    <div className="grid gap-3">
      <p className="text-sm">
        <span className={KIND_STYLE.added}>{plan.counts.added} added</span> ·{' '}
        <span className={KIND_STYLE.changed}>{plan.counts.changed} changed</span> ·{' '}
        <span className={KIND_STYLE.removed}>{plan.counts.removed} removed</span>
        {plan.counts.kept > 0 && <> · <span className="muted">{plan.counts.kept} kept</span></>}
      </p>
      {warnings.length > 0 && (
        <ul className="grid gap-1 text-xs text-amber-700 dark:text-amber-400">
          {warnings.map((w, i) => <li key={i}>{w.path ? `${w.path}: ` : ''}{w.message}</li>)}
        </ul>
      )}
      <div className="grid gap-2 rounded-xl border border-stone-200 p-3 dark:border-stone-800">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-rose-700" checked={removeMissing} onChange={() => setRemoveMissing(!removeMissing)} />
          <span>Remove items not in the AI result<span className="muted block text-xs">Days, stops, bookings, buy list, packing and travellers.</span></span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-rose-700" checked={removeExpenses} onChange={() => setRemoveExpenses(!removeExpenses)} />
          <span>Also remove expenses not in the AI result<span className="muted block text-xs">Off by default, so logged expenses are kept.</span></span>
        </label>
      </div>
      {plan.areas.filter((a) => a.changes.length > 0).map((a) => (
        <div key={a.area} className="grid gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">{a.label}</p>
          <ul className="grid gap-0.5 text-sm">
            {a.changes.map((c, i) => (
              <li key={i} className={`flex gap-2 ${KIND_STYLE[c.kind]}`}>
                <span aria-hidden="true" className="w-3 shrink-0 text-center font-mono">{KIND_MARK[c.kind]}</span>
                <span className="min-w-0 break-words"><span className="sr-only">{KIND_WORD[c.kind]}: </span>{c.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {plan.areas.every((a) => a.changes.length === 0) && <p className="muted text-sm">The AI result matches this trip. Nothing to change.</p>}
      <p className="muted text-xs">A copy of the trip is saved on this device before applying, so you can use “Restore previous version”.</p>
    </div>
  )
}

export default function UpdateTrip() {
  const app = useApp()
  const { trip, data } = app
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [errors, setErrors] = useState<Issue[]>([])
  const [warnings, setWarnings] = useState<Issue[]>([])
  const [file, setFile] = useState<TripFile>()
  const [removeMissing, setRemoveMissing] = useState(true)
  const [removeExpenses, setRemoveExpenses] = useState(false)
  const [copied, setCopied] = useState('')
  const [status, setStatus] = useState('')
  const [snapshot, setSnapshot] = useState<Snapshot>()

  if (!trip) return null
  const tripId = trip.id

  const plan: UpdatePlan | undefined = file ? planTripUpdate(data, tripId, file, { removeMissing, removeExpenses }, app.toHome) : undefined

  function reset() {
    setText(''); setFileName(''); setErrors([]); setWarnings([]); setFile(undefined)
    setRemoveMissing(true); setRemoveExpenses(false)
  }

  function check(input: string) {
    const r = parseTripText(input)
    if (!r.ok) { setErrors(r.errors); setWarnings([]); setFile(undefined); return }
    if (r.trips.length !== 1) {
      setErrors([{ path: '', message: 'Paste the updated version of this one trip. This text contains ' + r.trips.length + ' trips.' }])
      setFile(undefined)
      return
    }
    setErrors([])
    setWarnings(r.trips[0].warnings)
    setFile(r.trips[0].file)
  }

  async function copyForAi() {
    const f = exportTripFile(data, tripId)
    if (!f) return
    const ok = await copyText(updatePrompt(JSON.stringify(f, null, 2)))
    setCopied(ok ? 'Copied! Paste it into your AI and add your changes at the end.' : 'Could not copy. Try again.')
  }

  function apply() {
    if (!plan) return
    const snap = saveSnapshot(tripId, trip!.name, data)
    app.writeRecords(tripId, plan.writes)
    setSnapshot(snap)
    setOpen(false)
    reset()
    const c = plan.counts
    setStatus(`Trip updated: ${c.added} added, ${c.changed} changed, ${c.removed} removed.`)
  }

  function restore() {
    const snap = readSnapshot(tripId)
    if (!snap) return
    if (!confirm(`Restore “${snap.tripName}” to how it was before the last AI update (${new Date(snap.at).toLocaleString()})?`)) return
    app.writeRecords(tripId, restoreWrites(data, tripId, snap.records))
    clearSnapshot(tripId)
    setSnapshot(undefined)
    setStatus('Previous version restored.')
  }

  const saved = snapshot ?? readSnapshot(tripId)

  if (app.readOnly) {
    return <p className="muted border-t border-stone-200 pt-3 text-sm dark:border-stone-800">You can only view this shared trip, so it can’t be updated from AI.</p>
  }

  return (
    <div className="grid gap-2 border-t border-stone-200 pt-3 dark:border-stone-800">
      <button type="button" className="btn w-full justify-between" onClick={() => { setOpen(true); setCopied('') }}>
        <span>Update this trip from AI</span>
        <span className="muted text-xs">copy / paste</span>
      </button>
      {saved && (
        <button type="button" className="btn w-full justify-between" onClick={restore}>
          <span>Restore previous version</span>
          <span className="muted text-xs">{new Date(saved.at).toLocaleDateString()}</span>
        </button>
      )}
      {status && <p role="status" className="text-sm font-medium">{status}</p>}

      {open && (
        <Sheet
          title={file ? 'Review update' : 'Update this trip from AI'}
          onClose={() => { setOpen(false); reset() }}
          footer={
            file && plan ? (
              <div className="flex gap-2">
                <button type="button" className="btn" onClick={() => setFile(undefined)}>Back</button>
                <button type="button" className="btn btn-primary flex-1" disabled={plan.writes.length === 0} onClick={apply}>
                  {plan.writes.length === 0 ? 'No changes' : 'Apply to this trip'}
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-primary w-full" disabled={!text.trim()} onClick={() => check(text)}>Check update</button>
            )
          }
        >
          {!file ? (
            <div className="grid gap-3">
              <ol className="muted grid list-decimal gap-1 pl-5 text-sm">
                <li>Tap <span className="font-medium text-stone-700 dark:text-stone-300">Copy for AI</span> and paste it into your AI.</li>
                <li>Write your changes at the end, e.g. “flight moved to 9am”.</li>
                <li>Paste the AI’s JSON reply below, then check it.</li>
              </ol>
              <button type="button" className="btn btn-primary w-full" onClick={() => void copyForAi()}>Copy for AI</button>
              {copied && <p role="status" className="muted text-xs">{copied}</p>}
              <label className="grid gap-1 text-sm font-medium">
                AI result
                <textarea
                  className="field h-40 font-mono text-xs"
                  placeholder="Paste the updated trip JSON here"
                  value={text}
                  onChange={(e) => { setText(e.target.value); setErrors([]) }}
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Or upload a .json file{fileName && <span className="muted text-xs">{fileName}</span>}
                <input
                  className="field text-sm"
                  type="file"
                  accept=".json,application/json,text/plain"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    const t = await f.text()
                    setText(t)
                    setFileName(f.name)
                    check(t)
                    e.target.value = ''
                  }}
                />
              </label>
              {errors.length > 0 && (
                <ul className="grid gap-1 text-sm text-red-700 dark:text-red-400">
                  {errors.map((x, i) => (
                    <li key={i}>{x.path && x.path !== '$' ? <><code className="font-mono">{x.path}</code>: </> : null}{x.message}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : plan && (
            <ReviewUpdateBody
              plan={plan}
              warnings={warnings}
              removeMissing={removeMissing}
              setRemoveMissing={setRemoveMissing}
              removeExpenses={removeExpenses}
              setRemoveExpenses={setRemoveExpenses}
            />
          )}
        </Sheet>
      )}
    </div>
  )
}
