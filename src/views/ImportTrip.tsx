import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AI_PROMPT } from '../aiPrompt'
import { CopyIcon } from '../icons'
import { useApp } from '../store'
import type { Data } from '../types'
import { appendRecords, parseTripText, tripFileToRecords, type Issue, type ParsedTrip } from '../tripFile'
import { fmtRange, money } from '../utils'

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
    <div className="grid gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-stone-950">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => {
            const ok = await copyText(AI_PROMPT)
            if (!ok) { ref.current?.focus(); ref.current?.select() }
            setCopied(ok ? 'Copied!' : 'Select and copy below')
          }}
        >
          <CopyIcon /> Copy AI prompt
        </button>
        {copied && <span role="status" className="muted text-xs font-medium">{copied}</span>}
      </div>
      <p className="muted text-xs">
        Paste into ChatGPT, Claude, Gemini, or Grok with your itinerary, then paste the JSON reply below.
      </p>
      <details>
        <summary className="cursor-pointer text-xs font-medium text-stone-600 dark:text-stone-400">
          View full prompt
        </summary>
        <textarea
          ref={ref}
          readOnly
          aria-label="Sample AI prompt"
          className="field mt-2 h-40 font-mono text-xs"
          value={AI_PROMPT}
          onFocus={(e) => e.currentTarget.select()}
        />
      </details>
    </div>
  )
}

const Issues = ({ items, tone }: { items: Issue[]; tone: 'error' | 'warn' }) => (
  <ul className={`grid gap-1 text-sm ${tone === 'error' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
    {items.map((x, i) => (
      <li key={i}>
        {x.path && x.path !== '$' ? <><code className="font-mono">{x.path}</code>: </> : null}
        {x.message}
      </li>
    ))}
  </ul>
)

export default function ImportTrip({
  onDone,
  setFooter,
}: {
  onDone: (tripId: string) => void
  setFooter?: (node: ReactNode) => void
}) {
  const { data, addTrips, toHome } = useApp()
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
    let next: Data = { version: 1, trips: [], travellers: [], days: [], stops: [], buys: [], expenses: [], bookings: [], packing: [] }
    let firstId = ''
    const notes: string[] = []
    for (const p of preview) {
      const r = tripFileToRecords(p.file, toHome)
      notes.push(...r.warnings.map((w) => w.message))
      next = appendRecords(next, r.data)
      firstId ||= r.tripId
    }
    void addTrips(next)
    if (notes.length) alert(notes.join('\n'))
    onDone(firstId)
  }

  useEffect(() => {
    if (!setFooter) return
    if (preview) {
      setFooter(
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={() => setPreview(undefined)}>Back</button>
          <button type="button" className="btn btn-primary flex-1" onClick={confirmImport}>
            Add {preview.length > 1 ? `${preview.length} new trips` : 'as new trip'}
          </button>
        </div>,
      )
    } else {
      setFooter(
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={!text.trim()}
          onClick={() => check(text)}
        >
          Check JSON
        </button>,
      )
    }
    return () => setFooter(null)
  }, [preview, text, data])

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
              <p className="muted">
                {t.bookings.length} bookings · {t.buyList.length} shopping · {t.expenses.length} expenses · {t.packing.length} packing
              </p>
              <p className="muted">
                Budget {money(t.budget, t.homeCurrency)}{t.currencies.length ? ` · ${t.currencies.join(', ')}` : ''}
              </p>
              {data.trips.some((x) => !x.deletedAt && x.name === t.name) && (
                <p className="muted mt-1">You already have a trip called “{t.name}”. This will be added as a separate trip.</p>
              )}
              {p.warnings.length > 0 && (
                <div className="mt-2">
                  <p className="text-sm font-semibold">Adjusted on import:</p>
                  <Issues items={p.warnings} tone="warn" />
                </div>
              )}
              <details className="mt-2">
                <summary className="muted cursor-pointer">Days</summary>
                <ul className="mt-1 grid gap-1 text-sm">
                  {t.days.map((d) => (
                    <li key={d.date}>
                      {d.date} · {d.title}
                      {d.stops.length ? `: ${d.stops.map((s) => `${s.time} ${s.title}`.trim()).join(', ')}` : ''}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )
        })}
        <p className="muted text-xs">Existing trips are never changed or overwritten.</p>
        {!setFooter && (
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={() => setPreview(undefined)}>Back</button>
            <button type="button" className="btn btn-primary flex-1" onClick={confirmImport}>
              Add {preview.length > 1 ? `${preview.length} new trips` : 'as new trip'}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="grid gap-3">
      <CopyPrompt />
      <label className="grid gap-1 text-sm font-medium">
        Paste JSON
        <textarea
          className="field h-36 font-mono text-xs"
          placeholder='{ "schemaVersion": 2, "trip": { ... } }'
          value={text}
          onChange={(e) => { setText(e.target.value); setErrors([]); setFileName('') }}
        />
      </label>
      <label className="grid gap-1 text-sm font-medium">
        Or upload a .json file
        <input
          className="field text-sm"
          type="file"
          accept=".json,application/json,text/plain"
          onChange={async (e) => {
            const input = e.target
            const file = input.files?.[0]
            input.value = ''
            if (!file) return
            const body = await file.text()
            setText(body)
            setFileName(file.name)
            check(body)
          }}
        />
      </label>
      {fileName && <p className="muted text-xs">Loaded {fileName}</p>}
      {errors.length > 0 && (
        <div role="alert" className="rounded-xl border border-red-300 p-3 dark:border-red-800">
          <p className="mb-1 text-sm font-semibold text-red-700 dark:text-red-400">Couldn’t import this JSON:</p>
          <Issues items={errors} tone="error" />
        </div>
      )}
      {!setFooter && (
        <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => check(text)}>
          Check JSON
        </button>
      )}
    </div>
  )
}
