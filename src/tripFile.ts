import { COLLS, type Base, type Data } from './types'
import { TRIP_SCHEMA_VERSION, type TripFile } from './tripFileSchema'
import { datesBetween, uid } from './utils'
import type { BuyPrices, HomeMarket } from './types'

export interface Issue { path: string; message: string }
export interface ParsedTrip { file: TripFile; warnings: Issue[]; source: 'trip-file' | 'legacy-backup' }
export type ParseResult = { ok: true; trips: ParsedTrip[] } | { ok: false; errors: Issue[]; warnings: Issue[] }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const MAX_DAYS = 60 // datesBetween() in the app stops at 60 days

/* ---------- Pulling JSON out of AI replies ---------- */

function balancedEnd(s: string, start: number): number {
  let depth = 0, inStr = false
  for (let i = start; i < s.length; i++) {
    const c = s[i]
    if (inStr) {
      if (c === '\\') i++
      else if (c === '"') inStr = false
    } else if (c === '"') inStr = true
    else if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/** Remove // and block comments and trailing commas that sit outside strings. */
function loosen(s: string): string {
  let out = '', inStr = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (inStr) {
      out += c
      if (c === '\\') out += s[++i] ?? ''
      else if (c === '"') inStr = false
    } else if (c === '"') { inStr = true; out += c }
    else if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++ ; out += '\n' }
    else if (c === '/' && s[i + 1] === '*') { const end = s.indexOf('*/', i + 2); i = end < 0 ? s.length : end + 1 }
    else out += c
  }
  let res = '', str = false
  for (let i = 0; i < out.length; i++) {
    const c = out[i]
    if (str) {
      res += c
      if (c === '\\') res += out[++i] ?? ''
      else if (c === '"') str = false
      continue
    }
    if (c === '"') str = true
    if (c === ',') {
      let j = i + 1
      while (j < out.length && /\s/.test(out[j])) j++
      if (out[j] === '}' || out[j] === ']') continue
    }
    res += c
  }
  return res
}

/** Find the JSON value inside pasted text: strips ``` fences, prose, BOM and smart quotes used as delimiters. */
export function extractJson(text: string): { value: unknown } | { error: string } {
  let s = text.replace(/^\uFEFF/, '').trim()
  if (!s) return { error: 'Nothing to import. Paste the JSON from your AI, or choose a .json file.' }
  const fence = s.match(/```(?:json|jsonc|javascript|js)?\s*([\s\S]*?)```/i)
  if (fence) s = fence[1].trim()
  const candidates: string[] = [s]
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' || s[i] === '[') {
      const end = balancedEnd(s, i)
      if (end > i) { candidates.push(s.slice(i, end + 1)); break }
    }
  }
  let lastError = ''
  for (const c of candidates) {
    for (const variant of [c, loosen(c), loosen(c.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'"))]) {
      try { return { value: JSON.parse(variant) } } catch (e) { lastError = e instanceof Error ? e.message : String(e) }
    }
  }
  const where = lastError.match(/position (\d+)/)?.[1]
  const line = where ? ` (around character ${where})` : ''
  return { error: `This isn't valid JSON${line}. Common causes: missing commas or quotes, "..." placeholders, or text cut off by the AI. Ask the AI to "output the complete JSON again, valid JSON only".` }
}

/* ---------- Validation ---------- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad = (n: number | string) => String(n).padStart(2, '0')

function realDate(y: number, m: number, d: number) {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** Returns YYYY-MM-DD, or undefined when it can't be read safely. */
export function normalizeDate(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const s = v.trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/)
  if (m) return realDate(+m[1], +m[2], +m[3]) ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : undefined
  m = s.match(/^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})$/) // 1 Jan 2027
  if (m) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1
    return mo && realDate(+m[3], mo, +m[1]) ? `${m[3]}-${pad(mo)}-${pad(m[1])}` : undefined
  }
  m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/) // January 1, 2027
  if (m) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1
    return mo && realDate(+m[3], mo, +m[2]) ? `${m[3]}-${pad(mo)}-${pad(m[2])}` : undefined
  }
  return undefined
}

/** Returns "HH:MM" (24-hour), "" for empty, or undefined when unreadable. */
export function normalizeTime(v: unknown): string | undefined {
  if (v === undefined || v === null) return ''
  if (typeof v !== 'string') return undefined
  const s = v.trim()
  if (!s) return ''
  const m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*([AaPp])\.?[Mm]\.?$/)
  if (m) {
    let h = +m[1]
    if (h < 1 || h > 12) return undefined
    if (m[3].toLowerCase() === 'p' && h !== 12) h += 12
    if (m[3].toLowerCase() === 'a' && h === 12) h = 0
    return `${pad(h)}:${m[2] ?? '00'}`
  }
  const t = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (t && +t[1] < 24 && +t[2] < 60) return `${pad(t[1])}:${t[2]}`
  return undefined
}

const ISO_CURRENCIES: Set<string> | undefined = (() => {
  try { return new Set(Intl.supportedValuesOf('currency')) } catch { return undefined }
})()

function validCurrency(c: string) {
  if (!/^[A-Z]{3}$/.test(c)) return false
  if (ISO_CURRENCIES) return ISO_CURRENCIES.has(c)
  try { new Intl.NumberFormat('en', { style: 'currency', currency: c }); return true } catch { return false }
}

class Checker {
  errors: Issue[] = []
  warnings: Issue[] = []
  err(path: string, message: string) { this.errors.push({ path, message }) }
  warn(path: string, message: string) { this.warnings.push({ path, message }) }

  str(o: Obj, key: string, path: string, opts: { required?: boolean; fallback?: string } = {}): string {
    const v = o[key]
    if (v === undefined || v === null) {
      if (opts.required) this.err(`${path}.${key}`, 'is required')
      return opts.fallback ?? ''
    }
    if (typeof v === 'number') return String(v)
    if (typeof v !== 'string') { this.err(`${path}.${key}`, 'must be text'); return opts.fallback ?? '' }
    if (opts.required && !v.trim()) this.err(`${path}.${key}`, 'must not be empty')
    return v.trim()
  }

  num(o: Obj, key: string, path: string, fallback = 0, integer = false): number {
    let v: unknown = o[key]
    if (v === undefined || v === null || v === '') return fallback
    if (typeof v === 'string') {
      const cleaned = v.replace(/[^\d.-]/g, '')
      if (cleaned && /\d/.test(cleaned)) { this.warn(`${path}.${key}`, `read "${v}" as the number ${cleaned}`); v = Number(cleaned) }
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) { this.err(`${path}.${key}`, 'must be a number'); return fallback }
    if (v < 0) { this.err(`${path}.${key}`, 'must not be negative'); return fallback }
    if (integer && !Number.isInteger(v)) { this.warn(`${path}.${key}`, `rounded ${v} to ${Math.round(v)}`); v = Math.round(v) }
    return v as number
  }

  bool(o: Obj, key: string, path: string): boolean {
    const v = o[key]
    if (v === undefined || v === null) return false
    if (typeof v === 'boolean') return v
    if (v === 'true' || v === 'yes' || v === 1) return true
    if (v === 'false' || v === 'no' || v === 0) return false
    this.err(`${path}.${key}`, 'must be true or false')
    return false
  }

  currency(o: Obj, key: string, path: string, fallback: string): string {
    const raw = o[key]
    if (raw === undefined || raw === null || raw === '') return fallback
    if (typeof raw !== 'string') { this.err(`${path}.${key}`, 'must be a 3-letter currency code such as "JPY"'); return fallback }
    const c = raw.trim().toUpperCase()
    if (!validCurrency(c)) { this.err(`${path}.${key}`, `"${raw}" is not a 3-letter currency code such as "JPY" or "MYR"`); return fallback }
    if (c !== raw) this.warn(`${path}.${key}`, `changed "${raw}" to "${c}"`)
    return c
  }

  date(o: Obj, key: string, path: string, required = false): string {
    const v = o[key]
    if (v === undefined || v === null || v === '') {
      if (required) this.err(`${path}.${key}`, 'is required (YYYY-MM-DD)')
      return ''
    }
    const d = normalizeDate(v)
    if (!d) { this.err(`${path}.${key}`, `"${String(v)}" is not a date in YYYY-MM-DD format`); return '' }
    if (d !== v) this.warn(`${path}.${key}`, `read "${String(v)}" as ${d}`)
    return d
  }

  list(o: Obj, key: string, path: string): unknown[] {
    const v = o[key]
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) { this.err(`${path}.${key}`, 'must be a list [ ... ]'); return [] }
    return v
  }

  items(o: Obj, key: string, path: string): [Obj, string][] {
    return this.list(o, key, path).flatMap((x, i) => {
      if (isObj(x)) return [[x, `${path}.${key}[${i}]`] as [Obj, string]]
      if (typeof x === 'string' && x.trim()) return [[{ name: x.trim(), title: x.trim() }, `${path}.${key}[${i}]`] as [Obj, string]]
      this.err(`${path}.${key}[${i}]`, 'must be an object { ... }')
      return []
    })
  }
}

const pick = (o: Obj, ...keys: string[]) => { for (const k of keys) if (o[k] !== undefined) return k; return keys[0] }

function effectiveMarket(t: { home: string; homeMarket?: HomeMarket }): HomeMarket {
  return t.homeMarket ?? (t.home === 'SGD' ? 'SG' : 'MY')
}

const present = (v: unknown) => v !== undefined && v !== null && v !== ''

function readMarket(c: Checker, o: Obj, path: string): HomeMarket | undefined {
  const v = o.homeMarket
  if (!present(v)) return undefined
  const key = typeof v === 'string' ? v.trim().toUpperCase() : ''
  if (['MY', 'MYR', 'MALAYSIA'].includes(key)) return 'MY'
  if (['SG', 'SGD', 'SINGAPORE'].includes(key)) return 'SG'
  c.err(path + '.homeMarket', 'must be "MY" (Malaysia) or "SG" (Singapore)')
  return undefined
}

/** Copy only the optional comparison prices that are present. */
function comparisonFields(b: BuyPrices): BuyPrices {
  return {
    ...(b.homePrice !== undefined ? { homePrice: b.homePrice } : {}),
    ...(b.homeMarket !== undefined ? { homeMarket: b.homeMarket } : {}),
    ...(b.otherHomePrice !== undefined ? { otherHomePrice: b.otherHomePrice } : {}),
    ...(b.usualPrice !== undefined ? { usualPrice: b.usualPrice } : {}),
    ...(b.usualCurrency !== undefined ? { usualCurrency: b.usualCurrency } : {}),
  }
}

function readTrip(c: Checker, root: Obj): TripFile {
  // Accept { schemaVersion, trip: {...} }, or the trip object on its own.
  const wrapped = isObj(root.trip)
  const t: Obj = wrapped ? (root.trip as Obj) : root
  const p = wrapped ? 'trip' : '$'
  if (root.trip !== undefined && !wrapped) c.err('trip', 'must be an object { ... }')

  const sv = root.schemaVersion
  if (sv === undefined) c.warn('schemaVersion', `missing; assumed ${TRIP_SCHEMA_VERSION}`)
  else if (typeof sv === 'number' && sv > TRIP_SCHEMA_VERSION) c.err('schemaVersion', `${sv} is newer than this app supports (${TRIP_SCHEMA_VERSION}). Update the app.`)
  else if (sv !== TRIP_SCHEMA_VERSION) c.warn('schemaVersion', `${JSON.stringify(sv)} is not ${TRIP_SCHEMA_VERSION}; tried to read it anyway`)

  const name = c.str(t, 'name', p, { required: true })
  const startKey = pick(t, 'startDate', 'start')
  const endKey = pick(t, 'endDate', 'end')
  let startDate = c.date(t, startKey, p, true)
  let endDate = c.date(t, endKey, p, true)
  if (startDate && endDate && endDate < startDate) {
    c.err(`${p}.${endKey}`, `end date ${endDate} is before start date ${startDate}`)
  }
  const homeKey = pick(t, 'homeCurrency', 'home')
  if (t[homeKey] === undefined) c.warn(`${p}.homeCurrency`, 'missing; assumed MYR')
  const homeCurrency = c.currency(t, homeKey, p, 'MYR')

  let currencies: string[] = []
  const curRaw = t.currencies ?? t.currency
  for (const x of Array.isArray(curRaw) ? curRaw : curRaw === undefined ? [] : [curRaw]) {
    const code = c.currency({ c: x }, 'c', `${p}.currencies`, '')
    if (code && code !== homeCurrency && !currencies.includes(code)) currencies.push(code)
  }

  const budget = c.num(t, 'budget', p)
  const dayCount = startDate && endDate && endDate >= startDate ? datesBetween(startDate, endDate).length : 1
  if (dayCount > MAX_DAYS) c.err(`${p}.${endKey}`, `the trip is ${dayCount} days; the app supports up to ${MAX_DAYS}`)
  const dailyCap = t.dailyCap === undefined ? Math.round(budget / dayCount) : c.num(t, 'dailyCap', p)
  const shoppingBudget = c.num(t, 'shoppingBudget', p)

  let travellers = c.list(t, 'travellers', p).flatMap((x, i) => {
    const n = typeof x === 'string' ? x.trim() : isObj(x) && typeof x.name === 'string' ? x.name.trim() : ''
    if (!n) c.err(`${p}.travellers[${i}]`, 'must be a name')
    return n ? [n] : []
  })
  const seen = new Set<string>()
  travellers = travellers.filter((n) => {
    if (seen.has(n.toLowerCase())) { c.warn(`${p}.travellers`, `removed duplicate traveller "${n}"`); return false }
    seen.add(n.toLowerCase())
    return true
  })
  if (!travellers.length) { travellers = ['Me']; c.warn(`${p}.travellers`, 'none listed; added "Me"') }
  const travellerName = (n: string) => travellers.find((x) => x.toLowerCase() === n.toLowerCase())

  const bookings = c.items(t, 'bookings', p).map(([b, bp]) => ({
    title: c.str(b, 'title', bp, { required: true }),
    code: c.str(b, pick(b, 'code', 'confirmationCode'), bp),
    note: c.str(b, pick(b, 'note', 'notes'), bp),
  }))
  const bookingTitle = (ref: string) => bookings.find((b) => b.title.toLowerCase() === ref.toLowerCase())?.title

  // Days: nested stops (preferred) or flat "stops" with a "date" on each stop.
  const rawDays = c.items(t, 'days', p)
  const flatStops = c.items(t, 'stops', p)
  const daysByDate = new Map<string, TripFile['trip']['days'][number]>()
  const addStop = (day: TripFile['trip']['days'][number], s: Obj, sp: string) => {
    const rawTime = s[pick(s, 'time', 'startTime')]
    const time = normalizeTime(rawTime)
    if (time === undefined) c.err(`${sp}.time`, `"${String(rawTime)}" is not a 24-hour time like "09:30"`)
    else if (typeof rawTime === 'string' && rawTime.trim() && time !== rawTime.trim()) c.warn(`${sp}.time`, `read "${rawTime}" as ${time}`)
    const ref = c.str(s, pick(s, 'booking', 'bookingTitle'), sp)
    let booking: string | undefined
    if (ref) {
      booking = bookingTitle(ref)
      if (!booking) c.warn(`${sp}.booking`, `"${ref}" doesn't match any booking title; left unlinked`)
    }
    day.stops.push({ time: time ?? '', title: c.str(s, pick(s, 'title', 'name', 'activity'), sp, { required: true }), place: c.str(s, pick(s, 'place', 'location'), sp), ...(booking ? { booking } : {}) })
  }

  for (const [d, dp] of rawDays) {
    const date = c.date(d, 'date', dp, true)
    if (!date) continue
    if (daysByDate.has(date)) { c.err(`${dp}.date`, `${date} appears more than once`); continue }
    const day = {
      date,
      title: c.str(d, 'title', dp) || `Day ${daysByDate.size + 1}`,
      transit: c.str(d, pick(d, 'transit', 'transport'), dp),
      weather: c.str(d, 'weather', dp),
      rainPlan: c.str(d, pick(d, 'rainPlan', 'rainyDayPlan'), dp),
      stops: [] as TripFile['trip']['days'][number]['stops'],
    }
    const stops = c.items(d, pick(d, 'stops', 'activities', 'items'), dp)
    // Keep explicit order when every stop has one.
    const ordered = stops.every(([s]) => typeof s.order === 'number') ? [...stops].sort((a, b) => (a[0].order as number) - (b[0].order as number)) : stops
    for (const [s, sp] of ordered) addStop(day, s, sp)
    daysByDate.set(date, day)
  }
  for (const [s, sp] of flatStops) {
    const date = c.date(s, 'date', sp, true)
    if (!date) continue
    let day = daysByDate.get(date)
    if (!day) { day = { date, title: `Day`, transit: '', weather: '', rainPlan: '', stops: [] }; daysByDate.set(date, day) }
    addStop(day, s, sp)
  }

  if (startDate && endDate && endDate >= startDate && dayCount <= MAX_DAYS) {
    const range = datesBetween(startDate, endDate)
    for (const [date] of daysByDate) {
      if (!range.includes(date)) c.err(`${p}.days`, `${date} is outside the trip (${startDate} to ${endDate})`)
    }
    const missing = range.filter((d) => !daysByDate.has(d))
    if (missing.length && daysByDate.size) c.warn(`${p}.days`, `added empty day${missing.length > 1 ? 's' : ''} for ${missing.join(', ')}`)
    range.forEach((date, i) => {
      if (!daysByDate.has(date)) daysByDate.set(date, { date, title: `Day ${i + 1}`, transit: '', weather: '', rainPlan: '', stops: [] })
    })
  }
  const days = [...daysByDate.values()].sort((a, b) => a.date.localeCompare(b.date))

  const homeMarket = readMarket(c, t, p)
  const buyList = c.items(t, pick(t, 'buyList', 'buys', 'shoppingList'), p).map(([b, bp]) => {
    const comparison: BuyPrices = {}
    const itemMarket = readMarket(c, b, bp)
    if (present(b.homePrice)) comparison.homePrice = c.num(b, 'homePrice', bp)
    if (itemMarket) comparison.homeMarket = itemMarket
    else if (present(b.homePrice)) comparison.homeMarket = homeMarket ?? (homeCurrency === 'SGD' ? 'SG' : 'MY')
    if (present(b.otherHomePrice)) {
      comparison.otherHomePrice = c.num(b, 'otherHomePrice', bp)
      comparison.homeMarket ??= homeMarket ?? (homeCurrency === 'SGD' ? 'SG' : 'MY')
    }
    if (present(b.usualPrice)) comparison.usualPrice = c.num(b, 'usualPrice', bp)
    if (present(b.usualCurrency)) comparison.usualCurrency = c.currency(b, 'usualCurrency', bp, currencies[0] ?? homeCurrency)
    else if (present(b.usualPrice)) comparison.usualCurrency = currencies[0] ?? homeCurrency
    const currency = c.currency(b, 'currency', bp, currencies[0] ?? homeCurrency)
    const url = c.str(b, pick(b, 'url', 'link'), bp)
    if (url && !/^https?:\/\//i.test(url)) c.warn(`${bp}.url`, 'is not an http(s) link; kept but not shown as a link')
    return {
      name: c.str(b, 'name', bp, { required: true }),
      price: c.num(b, 'price', bp),
      currency,
      qty: Math.max(1, c.num(b, pick(b, 'qty', 'quantity'), bp, 1, true)),
      store: c.str(b, 'store', bp),
      url,
      taxFree: c.bool(b, 'taxFree', bp),
      bought: c.bool(b, 'bought', bp),
      needsReceipt: c.bool(b, 'needsReceipt', bp),
      hasReceipt: c.bool(b, 'hasReceipt', bp),
      ...comparison,
    }
  })

  const expenses = c.items(t, 'expenses', p).map(([e, ep]) => {
    const date = c.date(e, 'date', ep) || startDate
    if (date && startDate && endDate && (date < startDate || date > endDate)) c.warn(`${ep}.date`, `${date} is outside the trip dates`)
    const currency = c.currency(e, 'currency', ep, homeCurrency)
    const amount = c.num(e, 'amount', ep)
    let paidBy = c.str(e, 'paidBy', ep) || travellers[0]
    const payer = travellerName(paidBy)
    if (!payer) { c.warn(`${ep}.paidBy`, `"${paidBy}" is not in travellers; added as a traveller`); travellers.push(paidBy) }
    else paidBy = payer
    let shares: Record<string, number> | undefined
    if (isObj(e.shares)) {
      shares = {}
      for (const [k, v] of Object.entries(e.shares)) {
        const who = travellerName(k)
        if (!who) { c.warn(`${ep}.shares`, `"${k}" is not in travellers; added as a traveller`); travellers.push(k) }
        const n = typeof v === 'number' ? v : Number(v)
        if (!Number.isFinite(n) || n < 0) { c.err(`${ep}.shares.${k}`, 'must be a number'); continue }
        shares[who ?? k] = n
      }
    } else if (Array.isArray(e.shares)) {
      shares = {}
      for (const n of e.shares) {
        const who = typeof n === 'string' ? travellerName(n) ?? n : ''
        if (who) shares[who] = 0
      }
    } else if (e.shares !== undefined && e.shares !== null) c.err(`${ep}.shares`, 'must be an object of traveller name -> amount')
    const homeAmount = e.homeAmount === undefined ? undefined : c.num(e, 'homeAmount', ep)
    return { title: c.str(e, pick(e, 'title', 'name'), ep, { required: true }), date, amount, currency, ...(homeAmount !== undefined ? { homeAmount } : {}), paidBy, ...(shares ? { shares } : {}) }
  })

  const packing = c.items(t, pick(t, 'packing', 'packingList'), p).map(([x, xp]) => ({
    category: c.str(x, 'category', xp) || 'Other',
    name: c.str(x, pick(x, 'name', 'item'), xp, { required: true }),
    packed: c.bool(x, 'packed', xp),
  }))

  const inferredMarket = buyList.find((b) => b.homeMarket)?.homeMarket
  const selectedMarket = homeMarket ?? (inferredMarket !== (homeCurrency === 'SGD' ? 'SG' : 'MY') ? inferredMarket : undefined)
  return {
    schemaVersion: TRIP_SCHEMA_VERSION,
    trip: { name, startDate, endDate, homeCurrency, ...(selectedMarket ? { homeMarket: selectedMarket } : {}), currencies, budget, dailyCap, shoppingBudget, travellers, bookings, days, buyList, expenses, packing },
  }
}

/* ---------- Old flat backup format (version 1) ---------- */

const alive = <T extends Base>(list: T[] | undefined) => (Array.isArray(list) ? list.filter((x) => x && !x.deletedAt) : [])

export function isLegacyBackup(v: unknown): v is Data {
  if (!isObj(v) || !Array.isArray(v.trips)) return false
  // Old backups keep each kind of record in its own flat list and stamp records with updatedAt.
  return v.version === 1 || ['days', 'stops', 'travellers', 'buys', 'expenses', 'bookings', 'packing'].some((k) => Array.isArray(v[k]))
    || v.trips.some((t) => isObj(t) && typeof t.updatedAt === 'number')
}

/** Split an old all-trips backup into one portable trip file per trip. */
export function legacyBackupToTripFiles(d: Data): TripFile[] {
  return alive(d.trips).map((t) => {
    const mine = <T extends { tripId: string } & Base>(list: T[] | undefined) => alive(list).filter((x) => x.tripId === t.id)
    const travellers = mine(d.travellers)
    const nameOf = (id: string) => travellers.find((p) => p.id === id)?.name ?? ''
    const bookings = mine(d.bookings)
    const stops = mine(d.stops)
    return {
      schemaVersion: TRIP_SCHEMA_VERSION,
      trip: {
        name: t.name, startDate: t.start, endDate: t.end, homeCurrency: t.home, ...(t.homeMarket ? { homeMarket: t.homeMarket } : {}), currencies: [...(t.currencies ?? [])],
        budget: t.budget ?? 0, dailyCap: t.dailyCap ?? 0, shoppingBudget: t.shoppingBudget ?? 0,
        travellers: travellers.map((p) => p.name),
        bookings: bookings.map((b) => ({ title: b.title, code: b.code ?? '', note: b.note ?? '' })),
        days: mine(d.days).sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({
          date: day.date, title: day.title ?? '', transit: day.transit ?? '', weather: day.weather ?? '', rainPlan: day.rainPlan ?? '',
          stops: stops.filter((s) => s.dayId === day.id).sort((a, b) => a.order - b.order).map((s) => {
            const booking = bookings.find((b) => b.id === s.bookingId)?.title
            return { time: s.time ?? '', title: s.title, place: s.place ?? '', ...(booking ? { booking } : {}) }
          }),
        })),
        buyList: mine(d.buys).map((b) => ({
          name: b.name, price: b.price, currency: b.currency, qty: b.qty, store: b.store ?? '', url: b.url ?? '',
          taxFree: !!b.taxFree, bought: !!b.bought, needsReceipt: !!b.needsReceipt, hasReceipt: !!b.hasReceipt,
          ...comparisonFields({
            ...b,
            ...((b.homePrice !== undefined || b.otherHomePrice !== undefined) && !b.homeMarket ? { homeMarket: effectiveMarket(t) } : {}),
            ...(b.usualPrice !== undefined && !b.usualCurrency ? { usualCurrency: (t.currencies ?? []).find((c) => c !== t.home) ?? t.home } : {}),
          }),
        })),
        expenses: mine(d.expenses).map((e) => ({
          title: e.title, date: e.date, amount: e.amount, currency: e.currency, homeAmount: e.homeAmount, paidBy: nameOf(e.paidBy),
          shares: Object.fromEntries(Object.entries(e.shares ?? {}).map(([id, v]) => [nameOf(id) || id, v])),
        })),
        packing: mine(d.packing).map((p) => ({ category: p.category, name: p.name, packed: !!p.packed })),
      },
    }
  })
}

/* ---------- Entry point ---------- */

export function parseTripText(text: string): ParseResult {
  const extracted = extractJson(text)
  if ('error' in extracted) return { ok: false, errors: [{ path: '', message: extracted.error }], warnings: [] }
  let value = extracted.value
  if (isObj(value) && isObj(value.triphelper)) value = value.triphelper

  if (isLegacyBackup(value)) {
    const files = legacyBackupToTripFiles(value)
    if (!files.length) return { ok: false, errors: [{ path: 'trips', message: 'This backup has no trips.' }], warnings: [] }
    const trips: ParsedTrip[] = []
    const errors: Issue[] = []
    for (const f of files) {
      const c = new Checker()
      const file = readTrip(c, f as unknown as Obj)
      c.warnings = c.warnings.filter((w) => w.path !== 'schemaVersion')
      if (c.errors.length) errors.push(...c.errors.map((e) => ({ ...e, message: `${f.trip.name}: ${e.message}` })))
      else trips.push({ file, warnings: [{ path: '', message: 'Old TripHelper backup format; converted to the new trip format.' }, ...c.warnings], source: 'legacy-backup' })
    }
    return trips.length ? { ok: true, trips } : { ok: false, errors, warnings: [] }
  }

  const roots: unknown[] = Array.isArray(value) ? value : isObj(value) && Array.isArray(value.trips) && !isLegacyBackup(value) ? value.trips : [value]
  const trips: ParsedTrip[] = []
  const errors: Issue[] = []
  const warnings: Issue[] = []
  roots.forEach((root, i) => {
    const prefix = roots.length > 1 ? `[${i}] ` : ''
    if (!isObj(root)) { errors.push({ path: `[${i}]`, message: 'must be a trip object { ... }' }); return }
    const c = new Checker()
    const file = readTrip(c, root)
    errors.push(...c.errors.map((e) => ({ ...e, path: prefix + e.path })))
    warnings.push(...c.warnings.map((w) => ({ ...w, path: prefix + w.path })))
    trips.push({ file, warnings: c.warnings, source: 'trip-file' })
  })
  if (!roots.length) errors.push({ path: '', message: 'The list is empty.' })
  return errors.length ? { ok: false, errors, warnings } : { ok: true, trips }
}

/* ---------- Conversion to app records ---------- */

export interface RateLookup { (amount: number, from: string, to: string): number }

/**
 * Turn a validated trip file into new app records. Every record gets a fresh id, so importing
 * never overwrites or merges into an existing trip, even one with the same name.
 */
export function tripFileToRecords(file: TripFile, toHome?: RateLookup, now = Date.now()): { data: Data; tripId: string; warnings: Issue[] } {
  const warnings: Issue[] = []
  const t = file.trip
  const tripId = uid()
  const base = () => ({ updatedAt: now })
  const scoped = () => ({ id: uid(), tripId, updatedAt: now })
  const people = t.travellers.map((name) => ({ ...scoped(), name }))
  const idOf = (name: string) => people.find((p) => p.name.toLowerCase() === name.toLowerCase())?.id ?? people[0]?.id ?? ''
  const bookings = t.bookings.map((b) => ({ ...scoped(), title: b.title, code: b.code, note: b.note, hasImage: false }))
  const days = t.days.map((d) => ({ ...scoped(), date: d.date, title: d.title, transit: d.transit, weather: d.weather, rainPlan: d.rainPlan }))

  const data: Data = {
    version: 1,
    trips: [{ id: tripId, ...base(), name: t.name, start: t.startDate, end: t.endDate, home: t.homeCurrency, currencies: [...t.currencies], budget: t.budget, dailyCap: t.dailyCap, shoppingBudget: t.shoppingBudget, ...(t.homeMarket ? { homeMarket: t.homeMarket } : {}) }],
    travellers: people,
    days,
    stops: t.days.flatMap((d, i) => d.stops.map((s, order) => ({
      ...scoped(), dayId: days[i].id, order, time: s.time, title: s.title, place: s.place,
      bookingId: s.booking ? bookings.find((b) => b.title === s.booking)?.id ?? '' : '',
    }))),
    buys: t.buyList.map((b) => ({ ...scoped(), name: b.name, price: b.price, currency: b.currency, qty: b.qty, store: b.store, url: b.url, taxFree: b.taxFree, bought: b.bought, needsReceipt: b.needsReceipt, hasReceipt: b.hasReceipt, expenseId: '', ...comparisonFields(b) })),
    expenses: t.expenses.map((e) => {
      let homeAmount = e.homeAmount
      if (homeAmount === undefined) {
        if (e.currency === t.homeCurrency) homeAmount = e.amount
        else {
          const est = toHome?.(e.amount, e.currency, t.homeCurrency)
          if (est !== undefined && Number.isFinite(est)) { homeAmount = Math.round(est * 100) / 100; warnings.push({ path: e.title, message: `home amount estimated from saved exchange rates (${homeAmount} ${t.homeCurrency})` }) }
          else { homeAmount = 0; warnings.push({ path: e.title, message: `no exchange rate for ${e.currency}; home amount set to 0, edit it in Money` }) }
        }
      }
      let shares: Record<string, number>
      const entries = e.shares ? Object.entries(e.shares) : []
      if (entries.length && entries.some(([, v]) => v > 0)) {
        shares = Object.fromEntries(entries.filter(([, v]) => v > 0).map(([n, v]) => [idOf(n), v]))
      } else {
        const names = entries.length ? entries.map(([n]) => n) : t.travellers
        shares = Object.fromEntries(names.map((n) => [idOf(n), homeAmount! / names.length]))
      }
      return { ...scoped(), title: e.title, date: e.date, amount: e.amount, currency: e.currency, homeAmount: homeAmount!, paidBy: idOf(e.paidBy), shares }
    }),
    bookings,
    packing: t.packing.map((p) => ({ ...scoped(), category: p.category, name: p.name, packed: p.packed })),
  }
  return { data, tripId, warnings }
}

/** Add imported records to the stored data without touching existing records. */
export function appendRecords(existing: Data, incoming: Data): Data {
  const out = { ...existing }
  for (const c of COLLS) (out as unknown as Record<string, unknown>)[c] = [...(existing[c] as Base[]), ...(incoming[c] as Base[])]
  return out
}

/** Export one trip from app data as a portable trip file (same format the importer reads). */
export function exportTripFile(d: Data, tripId: string): TripFile | undefined {
  return legacyBackupToTripFiles({ ...d, trips: d.trips.filter((t) => t.id === tripId) })[0]
}

export const tripFileJson = (f: TripFile) => JSON.stringify(f, null, 2)
