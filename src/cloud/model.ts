// Pure helpers for shared (cloud) trips: data shapes, invite links, roles and record sync.
// No Firebase imports here, so this file is easy to test and is only loaded with the app.
import { COLLS, type Base, type Coll, type Data } from '../types'

export type Role = 'owner' | 'editor' | 'viewer'
export type InviteRole = 'editor' | 'viewer'

export interface CloudUser { uid: string; name: string; email: string; photo: string }

/** A cloud trip this user belongs to, with this user's role. */
export interface CloudTripInfo { id: string; role: Role; ownerUid: string }

export interface Member { uid: string; role: Role; name: string; email: string; photo: string; inviteToken: string; joinedAt: number }
export interface Invite { token: string; role: InviteRole; revoked: boolean; createdAt: number; createdBy: string }

export const emptyData = (): Data => ({ version: 1, trips: [], travellers: [], days: [], stops: [], buys: [], expenses: [], bookings: [], packing: [] })

const lists = (d: Data) => d as unknown as Record<Coll, Base[]>

/** The trip id a record belongs to (a trip record belongs to itself). */
export function tripOf(c: Coll, r: { id: string; tripId?: string }): string {
  return c === 'trips' ? r.id : r.tripId ?? ''
}

/** All records (including tombstones) of the given trips. */
export function pickTrips(d: Data, ids: Set<string>): Data {
  const out = emptyData()
  for (const c of COLLS) lists(out)[c] = lists(d)[c].filter((r) => ids.has(tripOf(c, r as Base & { tripId?: string })))
  return out
}

/** Everything except the records of the given trips. */
export function dropTrips(d: Data, ids: Set<string>): Data {
  const out = emptyData()
  for (const c of COLLS) lists(out)[c] = lists(d)[c].filter((r) => !ids.has(tripOf(c, r as Base & { tripId?: string })))
  return out
}

/** Local trips plus cloud trips. A cloud trip hides a local trip with the same id. */
export function combineData(local: Data, cloud: Data): Data {
  const cloudIds = new Set(cloud.trips.map((t) => t.id))
  const rest = dropTrips(local, cloudIds)
  const out = emptyData()
  for (const c of COLLS) lists(out)[c] = [...lists(rest)[c], ...lists(cloud)[c]]
  return out
}

export const recordKey = (c: Coll, id: string) => `${c}__${id}`

export function parseRecordKey(key: string): { coll: Coll; id: string } | undefined {
  const i = key.indexOf('__')
  if (i < 0) return undefined
  const coll = key.slice(0, i) as Coll
  const id = key.slice(i + 2)
  return COLLS.includes(coll) && id ? { coll, id } : undefined
}

export interface RecordDoc { coll: Coll; tripId: string; rec: Base }

/** Firestore documents for every record of the given trips. */
export function toRecordDocs(d: Data): { key: string; doc: RecordDoc }[] {
  const out: { key: string; doc: RecordDoc }[] = []
  for (const c of COLLS) for (const r of lists(d)[c]) {
    out.push({ key: recordKey(c, r.id), doc: { coll: c, tripId: tripOf(c, r as Base & { tripId?: string }), rec: stripUndefined(r) } })
  }
  return out
}

/** Rebuild trip data from Firestore record documents of one trip. */
export function fromRecordDocs(tripId: string, docs: { key: string; data: unknown }[]): Data {
  const out = emptyData()
  for (const { key, data } of docs) {
    const k = parseRecordKey(key)
    const d = data as Partial<RecordDoc> | undefined
    if (!k || !d || typeof d.rec !== 'object' || !d.rec || d.rec.id !== k.id) continue
    if (tripOf(k.coll, d.rec as Base & { tripId?: string }) !== tripId) continue
    lists(out)[k.coll].push(d.rec)
  }
  return out
}

/** Firestore rejects undefined values; drop them (they mean "not set" anyway). */
export function stripUndefined<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

/** Records whose content changed between two versions of the data (by updatedAt or presence). */
export function changedRecords(before: Data, after: Data): { coll: Coll; rec: Base }[] {
  const out: { coll: Coll; rec: Base }[] = []
  for (const c of COLLS) {
    const old = new Map(lists(before)[c].map((r) => [r.id, r]))
    for (const r of lists(after)[c]) {
      const o = old.get(r.id)
      if (!o || JSON.stringify(o) !== JSON.stringify(r)) out.push({ coll: c, rec: r })
    }
  }
  return out
}

export const canEditRole = (role: Role | undefined) => role === 'owner' || role === 'editor'

export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', editor: 'Can edit', viewer: 'View only' }

/* ---------- Invite links ---------- */

const TOKEN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

/** Random invite token (about 131 bits). Uses only letters and digits, so it is safe in URLs and document ids. */
export function newInviteToken(length = 22): string {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  // Rejection-free enough: alphabet has 56 chars; modulo bias is negligible for an invite secret of this length.
  return [...bytes].map((b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join('')
}

export const isToken = (s: string) => /^[A-Za-z0-9]{16,64}$/.test(s)
export const isTripId = (s: string) => /^[A-Za-z0-9-]{1,80}$/.test(s)

export interface InviteRef { tripId: string; token: string }

/** e.g. https://kuan314.github.io/TripHelper/?invite=<tripId>.<token> */
export function inviteLink(base: string, ref: InviteRef): string {
  const url = new URL(base)
  url.search = ''
  url.hash = ''
  url.searchParams.set('invite', `${ref.tripId}.${ref.token}`)
  return url.toString()
}

/** Read an invite from a URL's query string or hash (#invite=...). */
export function parseInvite(href: string): InviteRef | undefined {
  let url: URL
  try { url = new URL(href) } catch { return undefined }
  let raw = url.searchParams.get('invite') ?? ''
  if (!raw && url.hash.includes('invite=')) raw = new URLSearchParams(url.hash.replace(/^#/, '')).get('invite') ?? ''
  const dot = raw.indexOf('.')
  if (dot < 0) return undefined
  const tripId = raw.slice(0, dot)
  const token = raw.slice(dot + 1)
  return isTripId(tripId) && isToken(token) ? { tripId, token } : undefined
}

/** The same URL without the invite parameter. */
export function withoutInvite(href: string): string {
  const url = new URL(href)
  url.searchParams.delete('invite')
  if (url.hash.includes('invite=')) url.hash = ''
  return url.pathname + url.search + url.hash
}

export function inviteState(invite: Invite | undefined): 'ok' | 'revoked' | 'missing' {
  if (!invite) return 'missing'
  return invite.revoked ? 'revoked' : 'ok'
}
