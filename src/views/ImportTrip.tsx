import { useRef, useState } from 'react'
import { AI_PROMPT } from '../aiPrompt'
import { useApp } from '../store'
import { appendRecords, parseTripText, tripFileToRecords, type Issue, type ParsedTrip } from '../tripFile'
import { fmtRange } from '../utils'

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

export function CopyPrompt() {
  const [copied, setCopied] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  return (
    <details open className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
      <summary className="cursor-pointer font-semibold">Sample prompt for ChatGPT, Claude, Gemini, Grok…</summary>
      <p className="muted mt-2">Copy this prompt, paste it into any AI, and replace the last line with your pre-planned itinerary. Then paste the AI’s JSON below.</p>
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn btn-primary" onClick={async () => {
          const ok = await copyText(AI_PROMPT)
          if (!ok) { ref.current?.focus(); ref.current?.select() }
          setCopied(ok ? 'Copied!' : 'Couldn’t copy. The prompt is selected; copy it manually.')
        }}>Copy prompt</button>
        <span role="status" className="muted self-center">{copied}</span>
      </div>
      <textarea ref={ref} readOnly aria-label="Sample AI prompt" className="field mt-2 h-48 font-mono text-xs" value={AI_PROMPT} onFocus={(e) => e.currentTarget.select()} />
    </details>
  )
}

const Issues = ({ items, tone }: { items: Issue[]; tone: 'error' | 'warn' }) => (
  <ul className={`grid gap-1 text-sm ${tone === 'error' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
    {items.map((x, i) => <li key={i}>{x.path && x.path !== '$' ? <><code className="font-mono">{x.path}</code>: </> : null}{x.message}</li>)}
  </ul>
)

export default function ImportTrip({ onDone }: { onDone: (tripId: string) => void }) {
  const { data, setData, toHome } = useApp()
  const [text, setText] = useState('')
  const [errors, setErrors] = useState<Issue[]>([])
  const [preview, setPreview] = useState<ParsedTrip[]>()
  const [fileName, setFileName] = useState('')

  function check(input: string) {
    const result = parseTripText(input)
    if (result.ok) { setPreview(result.trips); setErrors([]) }
    else { setPreview(undefined); setErrors(result.errors) }
  }

  function confirmImport() {
    if (!preview) return
    let next = data
    let firstId = ''
    const notes: string[] = []
    for (const p of preview) {
      const r = tripFileToRecords(p.file, toHome)
      notes.push(...r.warnings.map((w) => w.message))
      next = appendRecords(next, r.data)
      firstId ||= r.tripId
    }
    setData(next)
    if (notes.length) alert(notes.join('\n'))
    onDone(firstId)
  }

  if (preview) {
    return (
      <div className="grid gap-3">
        <p className="font-semibold">Check before adding</p>
        {preview.map((p, i) => {
          const t = p.file.trip
          const stops = t.days.reduce((n, d) => n + d.stops.length, 0)
          return (
            <div key={i} className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
              <p className="font-semibold">{t.name}</p>
              <p className="muted">{fmtRange(t.startDate, t.endDate)} · {t.days.length} days · {stops} stops</p>
              <p className="muted">Travellers: {t.travellers.join(', ')}</p>
              <p className="muted">{t.bookings.length} bookings · {t.buyList.length} buy-list items · {t.expenses.length} expenses · {t.packing.length} packing items</p>
              <p className="muted">Budget {t.budget} {t.homeCurrency}{t.currencies.length ? ` · ${t.currencies.join(', ')}` : ''}</p>
              {data.trips.some((x) => !x.deletedAt && x.name === t.name) && <p className="muted">You already have a trip called “{t.name}”. This will be added as a separate trip.</p>}
              {p.warnings.length > 0 && <div className="mt-2"><p className="text-sm font-semibold">Adjusted on import:</p><Issues items={p.warnings} tone="warn" /></div>}
              <details className="mt-2">
                <summary className="muted cursor-pointer">Days</summary>
                <ul className="mt-1 grid gap-1 text-sm">
                  {t.days.map((d) => <li key={d.date}>{d.date} · {d.title}{d.stops.length ? `: ${d.stops.map((s) => `${s.time} ${s.title}`.trim()).join(', ')}` : ''}</li>)}
                </ul>
              </details>
            </div>
          )
        })}
        <p className="muted">Existing trips are never changed or overwritten.</p>
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={() => setPreview(undefined)}>Back</button>
          <button type="button" className="btn btn-primary flex-1" onClick={confirmImport}>Add {preview.length > 1 ? `${preview.length} new trips` : 'as new trip'}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-3">
      <CopyPrompt />
      <label className="muted">Paste the JSON from your AI
        <textarea className="field mt-1 h-40 font-mono text-xs" placeholder='{ "schemaVersion": 2, "trip": { ... } }' value={text}
          onChange={(e) => { setText(e.target.value); setErrors([]); setFileName('') }} />
      </label>
      <label className="muted">Or upload a .json file
        <input className="field mt-1" type="file" accept=".json,application/json,text/plain" onChange={async (e) => {
          const input = e.target
          const file = input.files?.[0]
          input.value = ''
          if (!file) return
          const body = await file.text()
          setText(body)
          setFileName(file.name)
          check(body)
        }} />
      </label>
      {fileName && <p className="muted">Loaded {fileName}</p>}
      {errors.length > 0 && (
        <div role="alert" className="rounded-xl border border-red-300 p-3 dark:border-red-800">
          <p className="mb-1 text-sm font-semibold text-red-700 dark:text-red-400">Couldn’t import this JSON:</p>
          <Issues items={errors} tone="error" />
        </div>
      )}
      <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => check(text)}>Check JSON</button>
      <p className="muted">Old TripHelper backup files (.json) can be imported here too; each trip in them is added as a new trip.</p>
    </div>
  )
}
