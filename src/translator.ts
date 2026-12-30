// Translator: languages, destination defaults, prompts, response parsing, and local caches.
// Pure logic (no Firebase SDK imports) so it is easy to test.

export interface Lang {
  code: string
  name: string
  /** BCP-47 tag for speech recognition and speech synthesis. */
  speech: string
  /** Show a romanization / pronunciation line for this language. */
  romanize: boolean
}

export const LANGUAGES: Lang[] = [
  { code: 'en', name: 'English', speech: 'en-US', romanize: false },
  { code: 'ja', name: 'Japanese', speech: 'ja-JP', romanize: true },
  { code: 'ko', name: 'Korean', speech: 'ko-KR', romanize: true },
  { code: 'zh-CN', name: 'Chinese (Simplified)', speech: 'zh-CN', romanize: true },
  { code: 'zh-TW', name: 'Chinese (Traditional)', speech: 'zh-TW', romanize: true },
  { code: 'th', name: 'Thai', speech: 'th-TH', romanize: true },
  { code: 'vi', name: 'Vietnamese', speech: 'vi-VN', romanize: false },
  { code: 'id', name: 'Indonesian', speech: 'id-ID', romanize: false },
  { code: 'ms', name: 'Malay', speech: 'ms-MY', romanize: false },
  { code: 'hi', name: 'Hindi', speech: 'hi-IN', romanize: false },
  { code: 'ar', name: 'Arabic', speech: 'ar-SA', romanize: false },
  { code: 'fr', name: 'French', speech: 'fr-FR', romanize: false },
  { code: 'de', name: 'German', speech: 'de-DE', romanize: false },
  { code: 'es', name: 'Spanish', speech: 'es-ES', romanize: false },
  { code: 'it', name: 'Italian', speech: 'it-IT', romanize: false },
  { code: 'pt', name: 'Portuguese', speech: 'pt-PT', romanize: false },
  { code: 'nl', name: 'Dutch', speech: 'nl-NL', romanize: false },
  { code: 'el', name: 'Greek', speech: 'el-GR', romanize: false },
  { code: 'tr', name: 'Turkish', speech: 'tr-TR', romanize: false },
  { code: 'ru', name: 'Russian', speech: 'ru-RU', romanize: false },
  { code: 'tl', name: 'Filipino', speech: 'fil-PH', romanize: false },
  { code: 'km', name: 'Khmer', speech: 'km-KH', romanize: true },
  { code: 'my', name: 'Burmese', speech: 'my-MM', romanize: true },
]

export const langOf = (code: string): Lang => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]

/** Languages commonly spoken where a currency is used. More than one means "pick". */
const CURRENCY_LANGS: Record<string, string[]> = {
  JPY: ['ja'], KRW: ['ko'], THB: ['th'], TWD: ['zh-TW'], CNY: ['zh-CN'], HKD: ['zh-TW'], MOP: ['zh-TW'],
  VND: ['vi'], IDR: ['id'], MYR: ['ms'], SGD: ['en'], PHP: ['tl'], INR: ['hi'], KHR: ['km'], MMK: ['my'],
  USD: ['en'], GBP: ['en'], AUD: ['en'], NZD: ['en'], CAD: ['en'],
  EUR: ['fr', 'de', 'es', 'it', 'pt', 'nl', 'el'], CHF: ['de', 'fr', 'it'],
  TRY: ['tr'], RUB: ['ru'], AED: ['ar'], SAR: ['ar'],
}

export interface DestinationDefault {
  /** Suggested "Their language". */
  code: string
  /** True when the currency is used in several languages (e.g. EUR), so the user should pick. */
  pick: boolean
  options: string[]
}

/** Default "Their language" from the trip's destination currencies (first non-home currency). */
export function defaultTheirLanguage(trip: { home: string; currencies: string[] } | undefined): DestinationDefault {
  const dest = trip?.currencies.find((c) => c !== trip.home) ?? trip?.currencies[0] ?? ''
  const langs = CURRENCY_LANGS[dest.toUpperCase()] ?? ['en']
  return { code: langs[0], pick: langs.length > 1, options: langs }
}

export interface LangChoice { mine: string; theirs: string }
const choiceKey = (tripId: string) => `th.translate.langs.${tripId}`

export function loadLangChoice(tripId: string, trip: { home: string; currencies: string[] } | undefined, storage: StorageLike = localStorage): LangChoice {
  const fallback = { mine: 'en', theirs: defaultTheirLanguage(trip).code }
  try {
    const s = JSON.parse(storage.getItem(choiceKey(tripId)) ?? '') as Partial<LangChoice>
    const ok = (c: unknown) => typeof c === 'string' && LANGUAGES.some((l) => l.code === c)
    return { mine: ok(s.mine) ? s.mine! : fallback.mine, theirs: ok(s.theirs) ? s.theirs! : fallback.theirs }
  } catch { return fallback }
}

export function saveLangChoice(tripId: string, choice: LangChoice, storage: StorageLike = localStorage) {
  try { storage.setItem(choiceKey(tripId), JSON.stringify(choice)) } catch { /* ignore */ }
}

export interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem?(k: string): void }

/* ---------- Prompts ---------- */

const langName = (code: string) => langOf(code).name

export function translatePrompt(text: string, from: string, to: string): string {
  const roman = langOf(to).romanize ? ' Also give "romanization": the pronunciation of the translation in Latin letters.' : ' Set "romanization" to "".'
  return `Translate from ${langName(from)} to ${langName(to)}. If the text is already in ${langName(to)}, translate it to ${langName(from)} instead.
Keep names and numbers. Reply with JSON only: {"translation": string, "romanization": string, "target": "${to}" or the language actually used}.${roman}

TEXT:
${text.trim()}`
}

export function photoPrompt(from: string, to: string): string {
  const roman = langOf(to).romanize ? ' Include romanization (Latin letters) for the translation.' : ' Use "" for romanization.'
  return `Read the text in this photo (for example a menu, sign, or label) and translate it from ${langName(from)} to ${langName(to)}.
Reply with JSON only:
{"text": string (all readable text, original), "translation": string (full translation), "romanization": string,
 "items": [{"original": string, "translation": string, "description": string (short, e.g. main ingredients), "price": string (as printed, or "")}]}
For menus, list each dish in "items". Otherwise "items" can be [].${roman}`
}

/* ---------- Parsing ---------- */

export interface Translation { translation: string; romanization: string; target: string }
export interface PhotoItem { original: string; translation: string; description: string; price: string }
export interface PhotoResult { text: string; translation: string; romanization: string; items: PhotoItem[] }

/** Pull the JSON object out of a model reply (tolerates code fences and stray text). */
export function extractJsonObject(raw: string): unknown {
  let s = raw.trim()
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) s = fence[1].trim()
  try { return JSON.parse(s) } catch { /* try substring */ }
  const a = s.indexOf('{')
  const b = s.lastIndexOf('}')
  if (a >= 0 && b > a) {
    try { return JSON.parse(s.slice(a, b + 1)) } catch { /* fallthrough */ }
  }
  return undefined
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')

export function parseTranslation(raw: string, to: string): Translation | undefined {
  const v = extractJsonObject(raw)
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>
    const translation = str(o.translation)
    if (translation) return { translation, romanization: str(o.romanization), target: str(o.target) || to }
  }
  // Plain text fallback: use the reply itself if it isn't JSON-looking.
  const plain = raw.trim()
  if (plain && !plain.startsWith('{') && !plain.startsWith('```')) return { translation: plain, romanization: '', target: to }
  return undefined
}

export function parsePhotoResult(raw: string): PhotoResult | undefined {
  const v = extractJsonObject(raw)
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  const items = Array.isArray(o.items)
    ? (o.items as unknown[]).filter((x) => x && typeof x === 'object').map((x) => {
        const i = x as Record<string, unknown>
        return { original: str(i.original), translation: str(i.translation), description: str(i.description), price: str(i.price) }
      }).filter((i) => i.original || i.translation)
    : []
  const translation = str(o.translation)
  if (!translation && !items.length) return undefined
  return { text: str(o.text), translation, romanization: str(o.romanization), items }
}

/* ---------- Phrasebook ---------- */

export interface Phrase { id: string; text: string }

export const PHRASES: Phrase[] = [
  { id: 'hello', text: 'Hello' },
  { id: 'thanks', text: 'Thank you' },
  { id: 'excuse', text: 'Excuse me' },
  { id: 'sorry', text: 'Sorry' },
  { id: 'howmuch', text: 'How much is this?' },
  { id: 'toilet', text: 'Where is the toilet?' },
  { id: 'bill', text: 'The bill, please' },
  { id: 'water', text: 'Water, please' },
  { id: 'halal', text: 'Is this halal? Does it contain pork or alcohol?' },
  { id: 'allergy', text: 'I have a food allergy. Does this contain nuts, seafood, or eggs?' },
  { id: 'vegetarian', text: 'I am vegetarian' },
  { id: 'help', text: 'Please help me' },
  { id: 'english', text: 'Do you speak English?' },
  { id: 'lost', text: 'I am lost. Can you show me the way?' },
  { id: 'hospital', text: 'I need a doctor or hospital' },
  { id: 'station', text: 'Where is the train station?' },
]

/* ---------- Caches (local, work offline) ---------- */

const CACHE_KEY = 'th.translate.cache'
const SAVED_KEY = 'th.translate.saved'
const MAX_CACHE = 500

export const cacheKey = (text: string, from: string, to: string) => `${from}>${to}|${text.trim()}`

export function readCache(storage: StorageLike = localStorage): Record<string, Translation> {
  try {
    const c = JSON.parse(storage.getItem(CACHE_KEY) ?? '') as Record<string, Translation>
    return c && typeof c === 'object' ? c : {}
  } catch { return {} }
}

export function getCached(text: string, from: string, to: string, storage: StorageLike = localStorage): Translation | undefined {
  return readCache(storage)[cacheKey(text, from, to)]
}

export function putCached(text: string, from: string, to: string, t: Translation, storage: StorageLike = localStorage) {
  const c = readCache(storage)
  c[cacheKey(text, from, to)] = t
  const keys = Object.keys(c)
  if (keys.length > MAX_CACHE) for (const k of keys.slice(0, keys.length - MAX_CACHE)) delete c[k]
  try { storage.setItem(CACHE_KEY, JSON.stringify(c)) } catch { /* ignore */ }
}

export interface SavedTranslation {
  id: string
  source: string
  translation: string
  romanization: string
  from: string
  to: string
  at: number
}

export function readSaved(storage: StorageLike = localStorage): SavedTranslation[] {
  try {
    const s = JSON.parse(storage.getItem(SAVED_KEY) ?? '') as SavedTranslation[]
    return Array.isArray(s) ? s : []
  } catch { return [] }
}

function writeSaved(list: SavedTranslation[], storage: StorageLike) {
  try { storage.setItem(SAVED_KEY, JSON.stringify(list)) } catch { /* ignore */ }
}

export const isSaved = (list: SavedTranslation[], source: string, translation: string) =>
  list.some((s) => s.source === source && s.translation === translation)

/** Add or remove a saved translation. Returns the new list. */
export function toggleSaved(item: Omit<SavedTranslation, 'id' | 'at'>, storage: StorageLike = localStorage): SavedTranslation[] {
  const list = readSaved(storage)
  const next = isSaved(list, item.source, item.translation)
    ? list.filter((s) => !(s.source === item.source && s.translation === item.translation))
    : [{ ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now() }, ...list]
  writeSaved(next, storage)
  return next
}

export function removeSaved(id: string, storage: StorageLike = localStorage): SavedTranslation[] {
  const next = readSaved(storage).filter((s) => s.id !== id)
  writeSaved(next, storage)
  return next
}

/* ---------- Speech helpers ---------- */

export function speechRecognitionCtor(): (new () => SpeechRecognitionLike) | undefined {
  if (typeof window === 'undefined') return undefined
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

/** Best available speech voice for a language, or undefined. */
export function pickVoice(voices: { lang: string; name: string }[], code: string) {
  const tag = langOf(code).speech.toLowerCase()
  const base = tag.split('-')[0]
  const norm = (l: string) => l.toLowerCase().replace('_', '-')
  return voices.find((v) => norm(v.lang) === tag)
    ?? (code === 'zh-TW' ? voices.find((v) => /zh-(tw|hk)/.test(norm(v.lang))) : undefined)
    ?? voices.find((v) => norm(v.lang).split('-')[0] === base)
}

/** One request that translates several phrases. Reply: {"items": [{"i": number, "translation": string, "romanization": string}]}. */
export function batchPrompt(texts: string[], from: string, to: string): string {
  const roman = langOf(to).romanize ? ' Include "romanization" (Latin letters).' : ' Use "" for romanization.'
  return `Translate each phrase from ${langName(from)} to ${langName(to)}. Reply with JSON only:
{"items": [{"i": number (1-based), "translation": string, "romanization": string}]}${roman}

${texts.map((t, i) => `${i + 1}. ${t}`).join('\n')}`
}

export function parseBatch(raw: string, count: number, to: string): Translation[] | undefined {
  const v = extractJsonObject(raw)
  const arr = v && typeof v === 'object' ? (v as Record<string, unknown>).items : undefined
  if (!Array.isArray(arr)) return undefined
  const out: (Translation | undefined)[] = new Array(count).fill(undefined)
  arr.forEach((x, idx) => {
    if (!x || typeof x !== 'object') return
    const o = x as Record<string, unknown>
    const i = typeof o.i === 'number' ? o.i - 1 : idx
    const translation = str(o.translation)
    if (i >= 0 && i < count && translation) out[i] = { translation, romanization: str(o.romanization), target: to }
  })
  return out.every(Boolean) ? (out as Translation[]) : undefined
}
