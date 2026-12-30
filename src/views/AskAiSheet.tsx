import { useState } from 'react'
import { friendlyAiError, type AiMode } from '../cloud/aiLogic'
import { SparklesIcon } from '../icons'
import { useApp } from '../store'
import { exportTripFile, type Issue } from '../tripFile'
import type { TripFile } from '../tripFileSchema'
import { planTripUpdate } from '../tripUpdate'
import { SegmentedControl, Sheet } from '../ui'
import { ReviewUpdateBody, saveSnapshot } from './UpdateTrip'

export default function AskAiSheet({
  onClose,
  onApplied,
}: {
  onClose: () => void
  onApplied?: (summary: string) => void
}) {
  const app = useApp()
  const { trip, data, cloud, readOnly } = app
  const [mode, setMode] = useState<AiMode>(readOnly ? 'ask' : 'change')
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [answer, setAnswer] = useState('')
  const [file, setFile] = useState<TripFile>()
  const [warnings, setWarnings] = useState<Issue[]>([])
  const [removeMissing, setRemoveMissing] = useState(true)
  const [removeExpenses, setRemoveExpenses] = useState(false)

  if (!trip) return null
  const tripId = trip.id
  const effectiveMode: AiMode = readOnly ? 'ask' : mode
  const plan = file ? planTripUpdate(data, tripId, file, { removeMissing, removeExpenses }, app.toHome) : undefined

  async function submit() {
    if (!prompt.trim() || busy) return
    if (!navigator.onLine) {
      setError('You are offline. Reconnect to use Ask AI.')
      return
    }
    const exported = exportTripFile(data, tripId)
    if (!exported) return
    setBusy(true)
    setError('')
    setIssues([])
    setAnswer('')
    try {
      const { askTripAi } = await import('../cloud/ai')
      const res = await askTripAi(effectiveMode, JSON.stringify(exported, null, 2), prompt)
      if (!res.ok) {
        setIssues(res.errors)
        return
      }
      if (res.mode === 'ask') {
        setAnswer(res.answer)
      } else {
        setFile(res.file)
        setWarnings(res.warnings)
      }
    } catch (e) {
      setError(friendlyAiError(e))
    } finally {
      setBusy(false)
    }
  }

  function apply() {
    if (!plan || readOnly) return
    saveSnapshot(tripId, trip!.name, data)
    app.writeRecords(tripId, plan.writes)
    const c = plan.counts
    onApplied?.(`Trip updated: ${c.added} added, ${c.changed} changed, ${c.removed} removed.`)
    onClose()
  }

  const signedIn = Boolean(cloud.user)

  const footer = !signedIn ? (
    <button
      type="button"
      className="btn btn-primary w-full"
      disabled={cloud.busy}
      onClick={() => { cloud.enable(); void cloud.signIn() }}
    >
      {cloud.busy ? 'Signing in…' : 'Sign in with Google'}
    </button>
  ) : file && plan ? (
    <div className="flex gap-2">
      <button type="button" className="btn" onClick={() => setFile(undefined)}>Back</button>
      <button type="button" className="btn btn-primary flex-1" disabled={plan.writes.length === 0} onClick={apply}>
        {plan.writes.length === 0 ? 'No changes' : 'Apply to this trip'}
      </button>
    </div>
  ) : (
    <button
      type="button"
      className="btn btn-primary w-full"
      disabled={busy || !prompt.trim()}
      onClick={() => void submit()}
    >
      <SparklesIcon />
      {busy ? 'Thinking…' : effectiveMode === 'change' ? 'Preview changes' : 'Ask AI'}
    </button>
  )

  return (
    <Sheet title={file ? 'Review AI changes' : 'Ask AI'} onClose={onClose} footer={footer}>
      {!signedIn ? (
        <div className="grid gap-3">
          <p className="text-sm">
            Sign in with Google to use the free built-in AI assistant to update your trip or ask questions about your itinerary.
          </p>
          <p className="muted text-xs">
            Prefer not to sign in? You can still use the copy-paste flow in More → Share and backup → Update this trip from AI.
          </p>
        </div>
      ) : file && plan ? (
        <ReviewUpdateBody
          plan={plan}
          warnings={warnings}
          removeMissing={removeMissing}
          setRemoveMissing={setRemoveMissing}
          removeExpenses={removeExpenses}
          setRemoveExpenses={setRemoveExpenses}
        />
      ) : (
        <div className="grid gap-3">
          {!readOnly ? (
            <SegmentedControl
              label="AI mode"
              value={mode}
              onChange={(v) => { setMode(v); setError(''); setIssues([]); setAnswer('') }}
              options={[
                { value: 'change', label: 'Change trip' },
                { value: 'ask', label: 'Ask a question' },
              ]}
            />
          ) : (
            <p className="muted text-xs">You have view-only access to this trip, so you can ask questions but not apply changes.</p>
          )}

          <label className="grid gap-1 text-sm font-medium">
            {effectiveMode === 'change' ? 'What should change?' : 'Ask about this trip'}
            <textarea
              className="field min-h-28 text-sm"
              placeholder={
                effectiveMode === 'change'
                  ? 'e.g. “Flight moved to 09:00”, “Add day 3 dinner at Ichiran 19:00”, or paste a booking confirmation email…'
                  : 'e.g. “What’s tomorrow’s plan?” or “Where’s my hotel booking code?”'
              }
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </label>

          {effectiveMode === 'change' && (
            <p className="muted text-xs">
              You’ll always see a preview of every change before anything is saved. You can undo afterwards in More → Share and backup.
            </p>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}

          {issues.length > 0 && (
            <ul className="grid gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {issues.map((x, i) => (
                <li key={i}>{x.path && x.path !== '$' ? <><code className="font-mono">{x.path}</code>: </> : null}{x.message}</li>
              ))}
            </ul>
          )}

          {answer && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm whitespace-pre-wrap dark:border-stone-800 dark:bg-stone-950">
              {answer}
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}
