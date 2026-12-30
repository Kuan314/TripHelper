import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { friendlyAiError } from '../cloud/aiLogic'
import { compressImage } from '../imageCompress'
import { useApp } from '../store'
import { PageHeader, SegmentedControl } from '../ui'
import {
  LANGUAGES, PHRASES, defaultTheirLanguage, getCached, isSaved, langOf, loadLangChoice, pickVoice,
  putCached, readSaved, removeSaved, saveLangChoice, speechRecognitionCtor, toggleSaved,
  type PhotoResult, type SavedTranslation, type SpeechRecognitionLike, type Translation,
} from '../translator'

type Mode = 'Translate' | 'Talk' | 'Photo' | 'Phrases' | 'Saved'

interface Bubble { id: string; side: 'me' | 'them'; source: string; translation: string; romanization: string; from: string; to: string }

const bubbleKey = (tripId: string) => `th.translate.talk.${tripId}`

function loadBubbles(tripId: string): Bubble[] {
  try { const b = JSON.parse(localStorage.getItem(bubbleKey(tripId)) ?? ''); return Array.isArray(b) ? b : [] } catch { return [] }
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => { removeEventListener('online', on); removeEventListener('offline', off) }
  }, [])
  return online
}

function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : [])
  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return
    const update = () => setVoices(speechSynthesis.getVoices())
    update()
    speechSynthesis.addEventListener?.('voiceschanged', update)
    return () => speechSynthesis.removeEventListener?.('voiceschanged', update)
  }, [])
  return voices
}

function speak(text: string, code: string, voices: SpeechSynthesisVoice[]) {
  if (typeof speechSynthesis === 'undefined') return
  const v = pickVoice(voices, code) as SpeechSynthesisVoice | undefined
  if (!v) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.voice = v
  u.lang = v.lang
  speechSynthesis.speak(u)
}

/* ---------- Show to staff (full screen, flippable, keeps screen awake) ---------- */

function ShowToStaff({ text, romanization, label, onClose }: { text: string; romanization?: string; label: string; onClose: () => void }) {
  const [flipped, setFlipped] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onClose])

  // Keep the screen awake while showing the translation; fail silently if unsupported.
  useEffect(() => {
    type WakeLockSentinelLike = { release: () => Promise<void> }
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock
    if (!wl) return
    let sentinel: WakeLockSentinelLike | null = null
    let gone = false
    const acquire = () => {
      wl.request('screen')
        .then((s) => { if (gone) void s.release().catch(() => undefined); else sentinel = s })
        .catch(() => undefined)
    }
    const onVis = () => { if (document.visibilityState === 'visible') acquire() }
    acquire()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', onVis)
      void sentinel?.release().catch(() => undefined)
    }
  }, [])

  const size = text.length > 120 ? 'text-3xl' : text.length > 50 ? 'text-4xl' : 'text-5xl'
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Show translation" className="fixed inset-0 z-50 flex flex-col bg-white text-black">
      <div className={`flex min-h-0 flex-1 flex-col ${flipped ? 'rotate-180' : ''}`}>
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <span className="text-sm font-medium text-stone-600">{label}</span>
          <div className="flex gap-2">
            <button type="button" className="min-h-10 rounded-xl border border-stone-300 px-3 text-sm font-medium text-black" onClick={() => setFlipped((f) => !f)}>
              {flipped ? 'Flip back' : 'Flip 180°'}
            </button>
            <button type="button" aria-label="Close" className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl text-2xl text-stone-700" onClick={onClose}>
              ×
            </button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto px-6 py-6 text-center">
          <div>
            <p lang={undefined} className={`${size} font-bold leading-snug break-words`}>{text}</p>
            {romanization && <p className="mt-4 text-2xl text-stone-600">{romanization}</p>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Small action row ---------- */

function Actions({ text, lang, voices, onShow, saved, onStar }: {
  text: string; lang: string; voices: SpeechSynthesisVoice[]
  onShow: () => void; saved: boolean; onStar: () => void
}) {
  const canSpeak = typeof speechSynthesis !== 'undefined' && Boolean(pickVoice(voices, lang))
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {canSpeak && <button type="button" className="btn !min-h-9 !px-2.5 text-xs" onClick={() => speak(text, lang, voices)}>🔊 Speak</button>}
      <button type="button" className="btn !min-h-9 !px-2.5 text-xs" onClick={onShow}>Show to staff</button>
      <button type="button" className="btn !min-h-9 !px-2.5 text-xs" aria-pressed={saved} onClick={onStar}>{saved ? '★ Saved' : '☆ Save'}</button>
      <button type="button" className="btn !min-h-9 !px-2.5 text-xs" onClick={() => void navigator.clipboard?.writeText(text).catch(() => undefined)}>Copy</button>
    </div>
  )
}

export default function TranslatorView() {
  const { trip } = useApp()
  const tripId = trip?.id ?? 'none'
  const online = useOnline()
  const voices = useVoices()
  const { cloud } = useApp()
  const signedIn = Boolean(cloud.user)

  const [langs, setLangs] = useState(() => loadLangChoice(tripId, trip))
  useEffect(() => { setLangs(loadLangChoice(tripId, trip)) }, [tripId]) // eslint-disable-line react-hooks/exhaustive-deps
  const setChoice = (next: { mine: string; theirs: string }) => { setLangs(next); saveLangChoice(tripId, next) }
  const destDefault = defaultTheirLanguage(trip)

  const [mode, setMode] = useState<Mode>('Translate')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<SavedTranslation[]>(() => readSaved())
  const [show, setShow] = useState<{ text: string; romanization?: string; label: string } | null>(null)

  const mine = langOf(langs.mine)
  const theirs = langOf(langs.theirs)

  function gate(): string | undefined {
    if (!online) return 'You are offline. Reconnect to translate. Saved translations and cached phrases still work.'
    if (!signedIn) return 'Sign in with Google to use the free translator.'
    return undefined
  }

  async function translate(text: string, from: string, to: string): Promise<Translation | undefined> {
    const cached = getCached(text, from, to)
    if (cached) return cached
    const g = gate()
    if (g) { setError(g); return undefined }
    setError('')
    try {
      const ai = await import('../cloud/ai')
      const t = await ai.translateText(text, from, to)
      putCached(text, from, to, t)
      return t
    } catch (e) {
      setError(friendlyAiError(e, navigator.onLine).replace(/Ask AI/g, 'the translator'))
      return undefined
    }
  }

  const star = (source: string, t: { translation: string; romanization: string }, from: string, to: string) =>
    setSaved(toggleSaved({ source, translation: t.translation, romanization: t.romanization, from, to }))

  /* Translate tab */
  const [input, setInput] = useState('')
  const [result, setResult] = useState<{ source: string; from: string; to: string; t: Translation } | null>(null)
  async function doTranslate() {
    if (!input.trim()) return
    setBusy(true)
    const t = await translate(input, langs.mine, langs.theirs)
    setBusy(false)
    if (t) setResult({ source: input.trim(), from: langs.mine, to: t.target === langs.mine ? langs.mine : langs.theirs, t })
  }

  /* Talk tab */
  const [bubbles, setBubbles] = useState<Bubble[]>(() => loadBubbles(tripId))
  useEffect(() => { setBubbles(loadBubbles(tripId)) }, [tripId])
  const [talkSide, setTalkSide] = useState<'me' | 'them' | null>(null)
  const [talkText, setTalkText] = useState('')
  const [listening, setListening] = useState(false)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const SR = useMemo(() => speechRecognitionCtor(), [])

  function saveBubbles(next: Bubble[]) {
    setBubbles(next)
    try { localStorage.setItem(bubbleKey(tripId), JSON.stringify(next.slice(-100))) } catch { /* ignore */ }
  }

  async function sendTalk(side: 'me' | 'them', text: string) {
    const src = text.trim()
    if (!src) return
    const from = side === 'me' ? langs.mine : langs.theirs
    const to = side === 'me' ? langs.theirs : langs.mine
    setBusy(true)
    const t = await translate(src, from, to)
    setBusy(false)
    if (!t) return
    saveBubbles([...bubbles, { id: `${Date.now()}`, side, source: src, translation: t.translation, romanization: t.romanization, from, to }])
    setTalkSide(null)
    setTalkText('')
  }

  function listen(side: 'me' | 'them') {
    if (!SR) return
    if (listening) { recRef.current?.stop(); return }
    const rec = new SR()
    recRef.current = rec
    rec.lang = langOf(side === 'me' ? langs.mine : langs.theirs).speech
    rec.interimResults = false
    rec.continuous = false
    setTalkSide(side)
    rec.onresult = (e) => {
      const said = e.results[0]?.[0]?.transcript ?? ''
      setTalkText(said)
      if (said.trim()) void sendTalk(side, said)
    }
    rec.onerror = (e) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') setError('Could not hear you. Check microphone permission and try again, or type instead.')
    }
    rec.onend = () => setListening(false)
    try { rec.start(); setListening(true) } catch { setListening(false) }
  }

  /* Photo tab */
  const [photo, setPhoto] = useState<PhotoResult | null>(null)
  const [photoPreview, setPhotoPreview] = useState('')
  async function onPhoto(file: File | undefined) {
    if (!file) return
    const g = gate()
    if (g) { setError(g); return }
    setError('')
    setBusy(true)
    setPhoto(null)
    try {
      const img = await compressImage(file)
      setPhotoPreview(`data:${img.mime};base64,${img.data}`)
      const ai = await import('../cloud/ai')
      setPhoto(await ai.translatePhoto({ mime: img.mime, data: img.data }, langs.theirs, langs.mine))
    } catch (e) {
      setError(e instanceof Error && /photo/i.test(e.message) && !/firebase|fetch/i.test(e.message) ? e.message : friendlyAiError(e, navigator.onLine).replace(/Ask AI/g, 'the translator'))
    } finally {
      setBusy(false)
    }
  }

  /* Phrases tab */
  const [phraseOut, setPhraseOut] = useState<Record<string, Translation>>({})
  const [phraseBusy, setPhraseBusy] = useState('')
  useEffect(() => {
    const out: Record<string, Translation> = {}
    for (const p of PHRASES) {
      const c = getCached(p.text, langs.mine, langs.theirs)
      if (c) out[p.id] = c
    }
    setPhraseOut(out)
  }, [langs.mine, langs.theirs])

  async function translatePhrase(id: string, text: string) {
    setPhraseBusy(id)
    const t = await translate(text, langs.mine, langs.theirs)
    setPhraseBusy('')
    if (t) setPhraseOut((o) => ({ ...o, [id]: t }))
  }

  async function translateAllPhrases() {
    setPhraseBusy('all')
    const missing = PHRASES.filter((p) => !phraseOut[p.id])
    if (!missing.length) { setPhraseBusy(''); return }
    const g = gate()
    if (g) { setError(g); setPhraseBusy(''); return }
    setError('')
    try {
      const ai = await import('../cloud/ai')
      // One request for all missing phrases keeps usage low.
      const results = await ai.translateBatch(missing.map((p) => p.text), langs.mine, langs.theirs)
      const out = { ...phraseOut }
      missing.forEach((p, i) => {
        putCached(p.text, langs.mine, langs.theirs, results[i])
        out[p.id] = results[i]
      })
      setPhraseOut(out)
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith('Could not translate all') ? e.message : friendlyAiError(e, navigator.onLine).replace(/Ask AI/g, 'the translator'))
    } finally {
      setPhraseBusy('')
    }
  }

  const langSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-stone-600 dark:text-stone-400">
      {label}
      <select className="field !py-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
      </select>
    </label>
  )

  const resultTo = result ? langOf(result.to) : theirs

  return (
    <div className="grid gap-3">
      <PageHeader title="Translate" subtitle={`${mine.name} ↔ ${theirs.name}`} />

      <div className="card grid gap-2 !p-3">
        <div className="flex items-end gap-2">
          {langSelect(langs.mine, (v) => setChoice({ ...langs, mine: v }), 'My language')}
          <button
            type="button"
            className="btn !px-3"
            aria-label="Swap languages"
            onClick={() => setChoice({ mine: langs.theirs, theirs: langs.mine })}
          >
            ⇄
          </button>
          {langSelect(langs.theirs, (v) => setChoice({ ...langs, theirs: v }), 'Their language')}
        </div>
        {destDefault.pick && langs.theirs === destDefault.code && (
          <p className="muted text-xs">This trip uses a currency shared by several countries. Pick their language above.</p>
        )}
        {!signedIn && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-100 px-3 py-2 text-sm dark:bg-stone-800">
            <span>Sign in to translate. Saved translations and cached phrases work without signing in.</span>
            <button type="button" className="btn btn-primary !min-h-9" disabled={cloud.busy} onClick={() => { cloud.enable(); void cloud.signIn() }}>
              {cloud.busy ? 'Signing in…' : 'Sign in'}
            </button>
          </div>
        )}
        {!online && <p role="status" className="text-sm text-amber-700 dark:text-amber-400">Offline. Cached phrases and saved translations still work.</p>}
      </div>

      <SegmentedControl
        label="Translator sections"
        value={mode}
        onChange={(m) => { setMode(m); setError('') }}
        options={[
          { value: 'Translate', label: 'Text' },
          { value: 'Talk', label: 'Talk' },
          { value: 'Photo', label: 'Photo' },
          { value: 'Phrases', label: 'Phrases' },
          { value: 'Saved', label: 'Saved' },
        ]}
      />

      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

      {mode === 'Translate' && (
        <div className="card grid gap-2">
          <textarea
            className="field min-h-24"
            placeholder={`Type in ${mine.name}…`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label="Text to translate"
          />
          <button type="button" className="btn btn-primary" disabled={busy || !input.trim()} onClick={() => void doTranslate()}>
            {busy ? 'Translating…' : `Translate to ${theirs.name}`}
          </button>
          {result && (
            <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800/60">
              <p className="muted text-xs">{resultTo.name}</p>
              <p className="text-xl font-semibold break-words">{result.t.translation}</p>
              {result.t.romanization && <p className="mt-1 text-stone-600 dark:text-stone-300">{result.t.romanization}</p>}
              <Actions
                text={result.t.translation}
                lang={result.to}
                voices={voices}
                onShow={() => setShow({ text: result.t.translation, romanization: result.t.romanization, label: resultTo.name })}
                saved={isSaved(saved, result.source, result.t.translation)}
                onStar={() => star(result.source, result.t, result.from, result.to)}
              />
            </div>
          )}
        </div>
      )}

      {mode === 'Talk' && (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            {(['me', 'them'] as const).map((side) => (
              <div key={side} className={`card grid gap-2 !p-3 ${side === 'them' ? 'bg-rose-50 dark:bg-rose-950/30' : ''}`}>
                <button
                  type="button"
                  className={`btn min-h-16 text-lg font-bold ${side === 'me' ? 'btn-primary' : ''}`}
                  disabled={busy}
                  onClick={() => { setTalkSide(side); setTalkText('') }}
                >
                  {side === 'me' ? 'Me' : 'Them'}
                </button>
                <p className="muted text-center text-xs">{side === 'me' ? mine.name : theirs.name}</p>
                {SR && (
                  <button
                    type="button"
                    className={`btn ${listening && talkSide === side ? 'btn-danger' : ''}`}
                    disabled={busy}
                    onClick={() => listen(side)}
                  >
                    {listening && talkSide === side ? '■ Stop' : '🎤 Speak'}
                  </button>
                )}
              </div>
            ))}
          </div>
          {talkSide && (
            <form
              className="card grid gap-2"
              onSubmit={(e) => { e.preventDefault(); void sendTalk(talkSide, talkText) }}
            >
              <label className="text-sm font-medium">{talkSide === 'me' ? `You (${mine.name})` : `Them (${theirs.name})`}</label>
              <textarea className="field min-h-20" autoFocus value={talkText} onChange={(e) => setTalkText(e.target.value)} aria-label="What was said" />
              <div className="flex gap-2">
                <button type="button" className="btn" onClick={() => setTalkSide(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary flex-1" disabled={busy || !talkText.trim()}>{busy ? 'Translating…' : 'Send'}</button>
              </div>
            </form>
          )}
          <div className="grid gap-2" aria-live="polite">
            {bubbles.length === 0 && <p className="muted text-center">Tap Me or Them to start a conversation.</p>}
            {bubbles.map((b) => {
              const outLang = langOf(b.to)
              return (
                <div key={b.id} className={`flex ${b.side === 'me' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${b.side === 'me' ? 'bg-rose-700 text-white dark:bg-rose-600' : 'border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900'}`}>
                    <p className={`text-xs ${b.side === 'me' ? 'text-rose-100' : 'text-stone-500 dark:text-stone-400'}`}>{b.side === 'me' ? 'Me' : 'Them'} · {b.source}</p>
                    <p className="text-lg font-semibold break-words">{b.translation}</p>
                    {b.romanization && <p className={`text-sm ${b.side === 'me' ? 'text-rose-100' : 'text-stone-600 dark:text-stone-300'}`}>{b.romanization}</p>}
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {typeof speechSynthesis !== 'undefined' && pickVoice(voices, b.to) && (
                        <button type="button" className="text-xs underline" onClick={() => speak(b.translation, b.to, voices)}>🔊 Speak</button>
                      )}
                      <button type="button" className="text-xs underline" onClick={() => setShow({ text: b.translation, romanization: b.romanization, label: outLang.name })}>Show</button>
                      <button type="button" className="text-xs underline" onClick={() => star(b.source, b, b.from, b.to)}>
                        {isSaved(saved, b.source, b.translation) ? '★' : '☆'}
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
            {bubbles.length > 0 && (
              <button type="button" className="btn-ghost mx-auto text-xs underline" onClick={() => saveBubbles([])}>Clear conversation</button>
            )}
          </div>
        </div>
      )}

      {mode === 'Photo' && (
        <div className="card grid gap-3">
          <p className="text-sm">Take or pick a photo of a menu, sign, or label. It is translated into {mine.name}, and menus come back as a list of dishes.</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="btn btn-primary cursor-pointer">
              📷 Take photo
              <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = '' }} />
            </label>
            <label className="btn cursor-pointer">
              Choose photo
              <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = '' }} />
            </label>
          </div>
          {photoPreview && <img src={photoPreview} alt="Photo to translate" className="max-h-48 w-full rounded-xl object-contain" />}
          {busy && <p role="status" className="muted">Reading photo…</p>}
          {photo && (
            <div className="grid gap-2">
              {photo.translation && (
                <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800/60">
                  <p className="whitespace-pre-wrap break-words">{photo.translation}</p>
                  {photo.romanization && <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">{photo.romanization}</p>}
                </div>
              )}
              {photo.items.length > 0 && (
                <ul className="grid gap-2">
                  {photo.items.map((it, i) => (
                    <li key={i} className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold break-words">{it.translation || it.original}</p>
                        {it.price && <span className="shrink-0 text-sm font-medium">{it.price}</span>}
                      </div>
                      {it.original && it.original !== it.translation && <p className="muted">{it.original}</p>}
                      {it.description && <p className="mt-1 text-sm">{it.description}</p>}
                      {it.translation && (
                        <button type="button" className="mt-1 text-xs underline" onClick={() => setShow({ text: it.original || it.translation, label: theirs.name })}>
                          Show original to staff
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'Phrases' && (
        <div className="grid gap-2">
          {PHRASES.some((p) => !phraseOut[p.id]) && (
            <button type="button" className="btn" disabled={phraseBusy !== ''} onClick={() => void translateAllPhrases()}>
              {phraseBusy === 'all' ? 'Translating…' : `Translate all to ${theirs.name} (works offline afterwards)`}
            </button>
          )}
          {PHRASES.map((p) => {
            const t = phraseOut[p.id]
            return (
              <div key={p.id} className="card !p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{p.text}</p>
                  {!t && (
                    <button type="button" className="btn !min-h-9 shrink-0 !px-2.5 text-xs" disabled={phraseBusy !== ''} onClick={() => void translatePhrase(p.id, p.text)}>
                      {phraseBusy === p.id ? '…' : 'Translate'}
                    </button>
                  )}
                </div>
                {t && (
                  <>
                    <p className="mt-1 text-lg font-semibold break-words">{t.translation}</p>
                    {t.romanization && <p className="text-sm text-stone-600 dark:text-stone-300">{t.romanization}</p>}
                    <Actions
                      text={t.translation}
                      lang={langs.theirs}
                      voices={voices}
                      onShow={() => setShow({ text: t.translation, romanization: t.romanization, label: theirs.name })}
                      saved={isSaved(saved, p.text, t.translation)}
                      onStar={() => star(p.text, t, langs.mine, langs.theirs)}
                    />
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}

      {mode === 'Saved' && (
        <div className="grid gap-2">
          {saved.length === 0 && <p className="muted card text-center">No saved translations yet. Tap ☆ Save on any translation.</p>}
          {saved.map((s) => (
            <div key={s.id} className="card !p-3">
              <p className="muted text-xs">{s.source} · {langOf(s.from).name} → {langOf(s.to).name}</p>
              <p className="text-lg font-semibold break-words">{s.translation}</p>
              {s.romanization && <p className="text-sm text-stone-600 dark:text-stone-300">{s.romanization}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {typeof speechSynthesis !== 'undefined' && pickVoice(voices, s.to) && (
                  <button type="button" className="btn !min-h-9 !px-2.5 text-xs" onClick={() => speak(s.translation, s.to, voices)}>🔊 Speak</button>
                )}
                <button type="button" className="btn !min-h-9 !px-2.5 text-xs" onClick={() => setShow({ text: s.translation, romanization: s.romanization, label: langOf(s.to).name })}>Show to staff</button>
                <button type="button" className="btn !min-h-9 !px-2.5 text-xs" onClick={() => setSaved(removeSaved(s.id))}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {show && <ShowToStaff {...show} onClose={() => setShow(null)} />}
    </div>
  )
}

