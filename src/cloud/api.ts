// Firestore reads and writes for shared trips.
//
// trips/{tripId}                      { ownerUid, createdAt, name, deleted }
// trips/{tripId}/records/{coll__id}   { coll, tripId, rec }   one document per app record
// trips/{tripId}/members/{uid}        { uid, role, name, email, photo, inviteToken, joinedAt }
// trips/{tripId}/invites/{token}      { role, revoked, createdAt, createdBy }
// users/{uid}/trips/{tripId}          { role, joinedAt }     index of trips a user belongs to
import {
  collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, setDoc, updateDoc, writeBatch,
  type Unsubscribe,
} from 'firebase/firestore'
import { COLLS, type Data } from '../types'
import { getFirebase } from './firebase'
import {
  dropTrips, emptyData, fromRecordDocs, newInviteToken, pickTrips, stripUndefined, toRecordDocs,
  type CloudTripInfo, type CloudUser, type Invite, type InviteRef, type InviteRole, type Member, type Role,
} from './model'

const fs = () => getFirebase().db
const tripRef = (tripId: string) => doc(fs(), 'trips', tripId)
const memberRef = (tripId: string, uid: string) => doc(fs(), 'trips', tripId, 'members', uid)
const inviteRef = (tripId: string, token: string) => doc(fs(), 'trips', tripId, 'invites', token)
const indexRef = (uid: string, tripId: string) => doc(fs(), 'users', uid, 'trips', tripId)
const recordsCol = (tripId: string) => collection(fs(), 'trips', tripId, 'records')

export const isPermissionError = (e: unknown) => (e as { code?: string })?.code === 'permission-denied'

/** Create a private cloud trip owned by the user, containing the given records. */
export async function createCloudTrip(user: CloudUser, records: Data, tripId: string): Promise<void> {
  const db = fs()
  const trip = records.trips.find((t) => t.id === tripId)
  const now = Date.now()
  const docs = toRecordDocs(pickTrips(records, new Set([tripId])))
  // Firestore batches hold at most 500 writes. The first batch creates the trip, the owner
  // membership and the user's index entry together, which the rules require.
  const first = writeBatch(db)
  first.set(tripRef(tripId), { ownerUid: user.uid, createdAt: now, name: trip?.name ?? '', deleted: false })
  first.set(memberRef(tripId, user.uid), {
    uid: user.uid, role: 'owner', name: user.name, email: user.email, photo: user.photo, inviteToken: '', joinedAt: now,
  })
  first.set(indexRef(user.uid, tripId), { role: 'owner', joinedAt: now })
  for (const { key, doc: d } of docs.slice(0, 450)) first.set(doc(recordsCol(tripId), key), d)
  await first.commit()
  for (let i = 450; i < docs.length; i += 450) {
    const b = writeBatch(db)
    for (const { key, doc: d } of docs.slice(i, i + 450)) b.set(doc(recordsCol(tripId), key), d)
    await b.commit()
  }
}

/** Write changed records of a cloud trip (editors and the owner). */
export async function writeRecords(tripId: string, changes: { coll: string; rec: { id: string } }[]): Promise<void> {
  if (!changes.length) return
  const db = fs()
  for (let i = 0; i < changes.length; i += 450) {
    const batch = writeBatch(db)
    for (const { coll, rec } of changes.slice(i, i + 450)) {
      batch.set(doc(recordsCol(tripId), `${coll}__${rec.id}`), { coll, tripId, rec: stripUndefined(rec) })
    }
    await batch.commit()
  }
}

/** Change only the category of existing packing items, preserving concurrent edits to other fields. */
export async function writePackingCategories(tripId: string, records: { id: string }[]): Promise<void> {
  const db = fs()
  for (let i = 0; i < records.length; i += 450) {
    const batch = writeBatch(db)
    for (const r of records.slice(i, i + 450) as { id: string; category: string; updatedAt: number }[]) {
      batch.update(doc(recordsCol(tripId), 'packing__' + r.id), {
        'rec.category': r.category,
        'rec.updatedAt': r.updatedAt,
      })
    }
    await batch.commit()
  }
}

export async function renameCloudTrip(tripId: string, name: string): Promise<void> {
  await updateDoc(tripRef(tripId), { name })
}

/** Owner: delete the shared trip for everyone (kept as a deleted marker so members lose access). */
export async function deleteCloudTrip(user: CloudUser, tripId: string): Promise<void> {
  await updateDoc(tripRef(tripId), { deleted: true })
  await deleteDoc(indexRef(user.uid, tripId)).catch(() => undefined)
}

/** Member: leave a shared trip. */
export async function leaveTrip(user: CloudUser, tripId: string): Promise<void> {
  await deleteDoc(memberRef(tripId, user.uid))
  await deleteDoc(indexRef(user.uid, tripId)).catch(() => undefined)
}

export async function removeMember(tripId: string, uid: string): Promise<void> {
  await deleteDoc(memberRef(tripId, uid))
}

export async function setMemberRole(tripId: string, uid: string, role: InviteRole): Promise<void> {
  await updateDoc(memberRef(tripId, uid), { role })
}

export async function createInvite(user: CloudUser, tripId: string, role: InviteRole): Promise<string> {
  const token = newInviteToken()
  await setDoc(inviteRef(tripId, token), { role, revoked: false, createdAt: Date.now(), createdBy: user.uid })
  return token
}

export async function revokeInvite(tripId: string, token: string): Promise<void> {
  await updateDoc(inviteRef(tripId, token), { revoked: true })
}

export async function readInvite(ref: InviteRef): Promise<Invite | undefined> {
  const snap = await getDoc(inviteRef(ref.tripId, ref.token))
  if (!snap.exists()) return undefined
  const d = snap.data()
  return { token: ref.token, role: d.role === 'viewer' ? 'viewer' : 'editor', revoked: d.revoked === true, createdAt: d.createdAt ?? 0, createdBy: d.createdBy ?? '' }
}

export async function readTripName(tripId: string): Promise<string> {
  const snap = await getDoc(tripRef(tripId))
  return snap.exists() ? String(snap.data().name ?? '') : ''
}

export async function myMembership(tripId: string, uid: string): Promise<Role | undefined> {
  const snap = await getDoc(memberRef(tripId, uid))
  return snap.exists() ? (snap.data().role as Role) : undefined
}

/** Join a trip with an invite. The role comes from the invite; rules reject revoked or unknown invites. */
export async function joinTrip(user: CloudUser, ref: InviteRef, role: InviteRole): Promise<void> {
  const now = Date.now()
  await setDoc(memberRef(ref.tripId, user.uid), {
    uid: user.uid, role, name: user.name, email: user.email, photo: user.photo, inviteToken: ref.token, joinedAt: now,
  })
  await setDoc(indexRef(user.uid, ref.tripId), { role, joinedAt: now }).catch(() => undefined)
}

/* ---------- Live listeners ---------- */

export function watchIndex(uid: string, cb: (tripIds: string[]) => void, onError: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fs(), 'users', uid, 'trips'), (s) => cb(s.docs.map((d) => d.id)), onError)
}

export interface TripMeta { ownerUid: string; deleted: boolean; name: string }

export function watchTripMeta(tripId: string, cb: (m: TripMeta | null) => void, onError: (e: unknown) => void): Unsubscribe {
  return onSnapshot(tripRef(tripId), (s) => {
    if (!s.exists()) return cb(null)
    const d = s.data()
    cb({ ownerUid: String(d.ownerUid ?? ''), deleted: d.deleted === true, name: String(d.name ?? '') })
  }, onError)
}

export function watchMyMember(tripId: string, uid: string, cb: (role: Role | null) => void, onError: (e: unknown) => void): Unsubscribe {
  return onSnapshot(memberRef(tripId, uid), (s) => cb(s.exists() ? (s.data().role as Role) : null), onError)
}

export function watchRecords(tripId: string, cb: (d: Data) => void, onError: (e: unknown) => void): Unsubscribe {
  return onSnapshot(recordsCol(tripId), (s) => cb(fromRecordDocs(tripId, s.docs.map((d) => ({ key: d.id, data: d.data() })))), onError)
}

export function watchMembers(tripId: string, cb: (m: Member[]) => void, onError: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fs(), 'trips', tripId, 'members'), (s) => cb(s.docs.map((d) => {
    const x = d.data()
    return { uid: d.id, role: x.role as Role, name: String(x.name ?? ''), email: String(x.email ?? ''), photo: String(x.photo ?? ''), inviteToken: String(x.inviteToken ?? ''), joinedAt: Number(x.joinedAt ?? 0) }
  })), onError)
}

export function watchInvites(tripId: string, cb: (m: Invite[]) => void, onError: (e: unknown) => void): Unsubscribe {
  return onSnapshot(collection(fs(), 'trips', tripId, 'invites'), (s) => cb(s.docs.map((d) => {
    const x = d.data()
    return { token: d.id, role: x.role === 'viewer' ? 'viewer' : 'editor', revoked: x.revoked === true, createdAt: Number(x.createdAt ?? 0), createdBy: String(x.createdBy ?? '') }
  })), onError)
}

/* ---------- Booking screenshots (trips/{tripId}/images/{bookingId}) ---------- */

export interface StoredImage { mime: 'image/jpeg' | 'image/webp'; data: string; width: number; height: number; bytes: number }
const imageRef = (tripId: string, bookingId: string) => doc(fs(), 'trips', tripId, 'images', bookingId)

export async function writeImage(tripId: string, bookingId: string, img: StoredImage, uid: string): Promise<void> {
  await setDoc(imageRef(tripId, bookingId), {
    bookingId, mime: img.mime, data: img.data, width: img.width, height: img.height, bytes: img.bytes, updatedAt: Date.now(), updatedBy: uid,
  })
}

export async function deleteImage(tripId: string, bookingId: string): Promise<void> {
  await deleteDoc(imageRef(tripId, bookingId))
}

export async function hasImage(tripId: string, bookingId: string): Promise<boolean> {
  return (await getDoc(imageRef(tripId, bookingId))).exists()
}

export function watchImage(tripId: string, bookingId: string, cb: (img: StoredImage | null) => void, onError: (e: unknown) => void): Unsubscribe {
  return onSnapshot(imageRef(tripId, bookingId), (s) => {
    if (!s.exists()) return cb(null)
    const d = s.data()
    if (typeof d.data !== 'string') return cb(null)
    cb({ mime: d.mime === 'image/webp' ? 'image/webp' : 'image/jpeg', data: d.data, width: Number(d.width ?? 0), height: Number(d.height ?? 0), bytes: Number(d.bytes ?? 0) })
  }, onError)
}

/** One-off read of a trip's records (used to copy a shared trip). */
export async function readRecords(tripId: string): Promise<Data> {
  const s = await getDocs(recordsCol(tripId))
  return fromRecordDocs(tripId, s.docs.map((d) => ({ key: d.id, data: d.data() })))
}

export { COLLS, dropTrips, emptyData }
export type { CloudTripInfo }
