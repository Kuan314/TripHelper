import { useEffect, useRef, useState } from 'react'
import { friendlyAiError } from '../cloud/aiLogic'
import { SparklesIcon } from '../icons'
import {
  PACKING_CATEGORIES, isCurrentChange, planPackingApply, planPackingUndo,
  readPackingUndo, writePackingUndo, type PackingChange, type PackingParseResult,
} from '../packing'
import { useApp } from '../store'
import { Sheet } from '../ui'

type Preview = Extract<PackingParseResult, { ok: true }>
const label = (c: string) => c || 'Uncategorized'

export default function PackingGrouping() {
  const { trip } = useApp()
  if (!trip) return null
  return <TripPackingGrouping key={trip.id} tripId={trip.id} />
}

function TripPackingGrouping({ tripId }: { tripId: string }) {
  const { of, cloud, readOnly, setPackingCategories } = useApp()
  const packing = of('packing')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Preview>()
  const [selected, setSelected] = useState<string[]>([])
  const [last, setLast] = useState<PackingChange[]>(() => readPackingUndo(tripId))
  const [notice, setNotice] = useState('')
  const request = useRef(0)

  useEffect(() => () => { request.current++ }, [])

  if (readOnly) return null

  const signedIn = Boolean(cloud.user)
  const byId = new Map(packing.map((p) => [p.id, p]))
  const current = preview?.changes.filter((c) => isCurrentChange(byId.get(c.id), c, tripId)) ?? []
  const stale = (preview?.changes.length ?? 0) - current.length
  const selectedCount = current.filter((c) => selected.includes(c.id)).length

  function close() {
    request.current++
    setOpen(false)
    setBusy(false)
    setPreview(undefined)
    setError('')
  }

  async function run() {
    if (busy || readOnly || !cloud.user || !packing.length) return
    if (!navigator.onLine) {
      setError('You are offline. Reconnect to group your packing list with AI.')
      return
    }
    const id = ++request.current
    setBusy(true)
    setError('')
    try {
      const snapshot = packing.map((p) => ({ ...p }))
      const { groupPacking } = await import('../cloud/ai')
      const res = await groupPacking(snapshot)
      if (id !== request.current) return
      if (!res.ok) { setError(res.error); return }
      setPreview(res)
      setSelected(res.changes.map((c) => c.id))
    } catch (e) {
      if (id !== request.current) return
      const msg = friendlyAiError(e, navigator.onLine)
        .replace('You are offline. Reconnect to use Ask AI.', 'You are offline. Reconnect to group your packing list with AI.')
        .replace(/Ask AI/g, 'AI packing grouping')
      if (msg.includes('copy-paste')) {
        setError(msg.startsWith('AI access was denied')
          ? 'AI access was denied. Try signing out and back in.'
          : 'AI packing grouping failed. Try again.')
      } else setError(msg)
    } finally {
      if (id === request.current) setBusy(false)
    }
  }

  function start() {
    setOpen(true)
    setPreview(undefined)
    setError('')
    if (signedIn) void run()
  }

  function apply() {
    if (!preview || readOnly) return
    const plan = planPackingApply(packing, tripId, preview.changes, selected, !readOnly)
    if (plan.patches.length && !setPackingCategories(tripId, plan.patches)) {
      setError('Could not save the categories. Try again.')
      return
    }
    if (plan.applied.length) {
      setLast(plan.applied)
      writePackingUndo(tripId, plan.applied)
    }
    setNotice(
      (plan.applied.length ? 'Moved ' + plan.applied.length + (plan.applied.length === 1 ? ' item.' : ' items.') : 'No items changed.') +
      (stale + plan.skipped ? ' Skipped ' + (stale + plan.skipped) + ' changed or deleted item(s).' : ''),
    )
    close()
  }

  function undo() {
    if (readOnly) return
    const plan = planPackingUndo(packing, tripId, last, !readOnly)
    if (plan.patches.length && !setPackingCategories(tripId, plan.patches)) {
      setNotice('Could not undo. Try again.')
      return
    }
    setLast([])
    writePackingUndo(tripId, [])
    setNotice(
      'Restored ' + plan.applied.length + (plan.applied.length === 1 ? ' item.' : ' items.') +
      (plan.skipped ? ' Skipped ' + plan.skipped + ' item(s) that were deleted or moved since.' : ''),
    )
  }

  const destinations = [...new Set(current.map((c) => c.to))].sort((a, b) => {
    const rank = (c: string) => {
      const i = (PACKING_CATEGORIES as readonly string[]).indexOf(c)
      if (c === 'Other') return 100
      return i < 0 ? 50 : i
    }
    return rank(a) - rank(b) || a.localeCompare(b)
  })

  let footer
  if (!signedIn) {
    footer = (
      <button type="button" className="btn btn-primary w-full" disabled={cloud.busy}
        onClick={() => { cloud.enable(); void cloud.signIn() }}>
        {cloud.busy ? 'Signing in…' : 'Sign in with Google'}
      </button>
    )
  } else if (preview && preview.changes.length > 0) {
    footer = (
      <div className="flex gap-2">
        <button type="button" className="btn" onClick={close}>Cancel</button>
        <button type="button" className="btn btn-primary flex-1" disabled={selectedCount === 0} onClick={apply}>
          Apply ({selectedCount})
        </button>
      </div>
    )
  } else if (preview) {
    footer = <button type="button" className="btn btn-primary w-full" onClick={close}>Done</button>
  } else if (!busy) {
    footer = (
      <button type="button" className="btn btn-primary w-full" disabled={!packing.length} onClick={() => void run()}>
        <SparklesIcon /> {error ? 'Try again' : 'Preview grouping'}
      </button>
    )
  }

  return (
    <>
      {packing.length > 0 && (
        <button type="button" className="btn w-full" onClick={start}>
          <SparklesIcon /> Auto group with AI
        </button>
      )}
      {(last.length > 0 || notice) && (
        <div className="card flex items-center justify-between gap-2 !px-3.5 !py-2">
          <p className="min-w-0 text-sm text-stone-700 dark:text-stone-300" role="status">
            {notice || 'Last AI grouping applied.'}
          </p>
          {last.length > 0 ? (
            <button type="button" className="btn shrink-0" onClick={undo}>Undo</button>
          ) : (
            <button type="button" className="btn-ghost shrink-0 text-sm" onClick={() => setNotice('')}>Dismiss</button>
          )}
        </div>
      )}

      {open && (
        <Sheet title={preview ? 'Review packing groups' : 'Auto group with AI'} onClose={close} footer={footer}>
          <div className="grid gap-3">
            {!signedIn && <p className="text-sm">Sign in with Google to sort your packing list into categories with the free built-in AI.</p>}
            {busy && <p className="py-4 text-center text-sm muted" role="status">Grouping your packing items…</p>}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">{error}</p>}
            {preview && (
              <>
                {preview.changes.length === 0 ? (
                  <p className="text-sm">No changes suggested. Your packing list is already grouped.</p>
                ) : (
                  <p className="muted">Untick any items you want to keep where they are. Packed items stay packed.</p>
                )}
                {stale > 0 && (
                  <p className="text-sm text-amber-800 dark:text-amber-300">
                    {stale} item(s) changed or were deleted since this preview and will be skipped.
                  </p>
                )}
                {destinations.map((cat) => (
                  <section key={cat} className="overflow-hidden rounded-xl border border-stone-200 dark:border-stone-800">
                    <h3 className="break-words bg-stone-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                      {label(cat)}
                    </h3>
                    <div className="divide-y divide-stone-200 dark:divide-stone-800">
                      {current.filter((c) => c.to === cat).map((c) => (
                        <label key={c.id} className="flex min-h-12 cursor-pointer items-center gap-2.5 px-3 py-2">
                          <input
                            type="checkbox"
                            className="h-5 w-5 shrink-0 accent-rose-700"
                            checked={selected.includes(c.id)}
                            onChange={() => setSelected((s) => s.includes(c.id) ? s.filter((id) => id !== c.id) : [...s, c.id])}
                          />
                          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            <span className="block text-sm font-medium">{c.name}</span>
                            <span className="block text-xs text-stone-500 dark:text-stone-400">{label(c.from)} → {label(c.to)}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </section>
                ))}
                {preview.unchanged > 0 && preview.changes.length > 0 && (
                  <p className="muted text-xs">{preview.unchanged} item(s) already in the right category.</p>
                )}
                {preview.missing > 0 && (
                  <p className="muted text-xs">The AI didn't categorize {preview.missing} item(s). They will stay as they are.</p>
                )}
              </>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}
