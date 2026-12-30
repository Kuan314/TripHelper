import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs, collection, writeBatch } from 'firebase/firestore'

let env
const owner = () => env.authenticatedContext('owner').firestore()
const ed = () => env.authenticatedContext('ed').firestore()
const vi = () => env.authenticatedContext('vi').firestore()
const stranger = () => env.authenticatedContext('stranger').firestore()
const anon = () => env.unauthenticatedContext().firestore()

const T = 'trip1'
const member = (uid, role, inviteToken = '') => ({ uid, role, name: uid, email: `${uid}@x.com`, photo: '', inviteToken, joinedAt: 1 })

async function seed() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'trips', T), { ownerUid: 'owner', createdAt: 1, name: 'Tokyo', deleted: false })
    await setDoc(doc(db, 'trips', T, 'members', 'owner'), member('owner', 'owner'))
    await setDoc(doc(db, 'trips', T, 'members', 'ed'), member('ed', 'editor', 'editortoken12345678'))
    await setDoc(doc(db, 'trips', T, 'members', 'vi'), member('vi', 'viewer', 'viewertoken12345678'))
    await setDoc(doc(db, 'trips', T, 'invites', 'editortoken12345678'), { role: 'editor', revoked: false, createdAt: 1, createdBy: 'owner' })
    await setDoc(doc(db, 'trips', T, 'invites', 'viewertoken12345678'), { role: 'viewer', revoked: false, createdAt: 1, createdBy: 'owner' })
    await setDoc(doc(db, 'trips', T, 'invites', 'revokedtoken1234567'), { role: 'editor', revoked: true, createdAt: 1, createdBy: 'owner' })
    await setDoc(doc(db, 'trips', T, 'records', 'trips__trip1'), { coll: 'trips', tripId: T, rec: { id: T, name: 'Tokyo' } })
  })
}

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-triphelper', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
beforeEach(async () => { await env.clearFirestore(); await seed() })
afterAll(async () => { await env.cleanup() })

const rec = (db, id = 'stops__s1') => doc(db, 'trips', T, 'records', id)
const recData = { coll: 'stops', tripId: T, rec: { id: 's1', tripId: T, title: 'x' } }

describe('trip creation', () => {
  it('signed-in user creates own trip with owner membership and records in one batch', async () => {
    const db = stranger()
    const b = writeBatch(db)
    b.set(doc(db, 'trips', 'new1'), { ownerUid: 'stranger', createdAt: 1, name: 'New', deleted: false })
    b.set(doc(db, 'trips', 'new1', 'members', 'stranger'), member('stranger', 'owner'))
    b.set(doc(db, 'trips', 'new1', 'records', 'trips__new1'), { coll: 'trips', tripId: 'new1', rec: { id: 'new1' } })
    b.set(doc(db, 'users', 'stranger', 'trips', 'new1'), { role: 'owner', joinedAt: 1 })
    await assertSucceeds(b.commit())
  })
  it('cannot create a trip owned by someone else', async () => {
    const db = stranger()
    await assertFails(setDoc(doc(db, 'trips', 'new2'), { ownerUid: 'owner', createdAt: 1, name: 'New', deleted: false }))
  })
  it('cannot claim owner membership of an existing trip', async () => {
    const db = stranger()
    await assertFails(setDoc(doc(db, 'trips', T, 'members', 'stranger'), member('stranger', 'owner')))
  })
  it('cannot take over ownership', async () => {
    await assertFails(updateDoc(doc(ed(), 'trips', T), { ownerUid: 'ed' }))
    await assertFails(updateDoc(doc(owner(), 'trips', T), { ownerUid: 'ed' }))
  })
})

describe('reading', () => {
  it('members read records', async () => {
    for (const db of [owner(), ed(), vi()]) await assertSucceeds(getDocs(collection(db, 'trips', T, 'records')))
  })
  it('non-members and signed-out users cannot read records or members', async () => {
    await assertFails(getDocs(collection(stranger(), 'trips', T, 'records')))
    await assertFails(getDoc(rec(stranger(), 'trips__trip1')))
    await assertFails(getDocs(collection(anon(), 'trips', T, 'records')))
    await assertFails(getDocs(collection(stranger(), 'trips', T, 'members')))
    await assertFails(getDocs(collection(anon(), 'trips', T, 'members')))
  })
  it('members list members; owner lists invites; others cannot', async () => {
    await assertSucceeds(getDocs(collection(vi(), 'trips', T, 'members')))
    await assertSucceeds(getDocs(collection(owner(), 'trips', T, 'invites')))
    await assertFails(getDocs(collection(ed(), 'trips', T, 'invites')))
    await assertFails(getDocs(collection(stranger(), 'trips', T, 'invites')))
  })
  it('nobody lists trips', async () => {
    await assertFails(getDocs(collection(owner(), 'trips')))
  })
})

describe('writing records', () => {
  it('owner and editor write', async () => {
    await assertSucceeds(setDoc(rec(owner()), recData))
    await assertSucceeds(setDoc(rec(ed()), recData))
  })
  it('viewer, stranger, signed-out cannot write', async () => {
    await assertFails(setDoc(rec(vi()), recData))
    await assertFails(setDoc(rec(stranger()), recData))
    await assertFails(setDoc(rec(anon()), recData))
  })
  it('rejects malformed records', async () => {
    await assertFails(setDoc(rec(ed()), { ...recData, tripId: 'other' }))
    await assertFails(setDoc(rec(ed()), { ...recData, extra: 1 }))
  })
})

describe('joining by invite', () => {
  it('joins as editor with editor invite, as viewer with viewer invite', async () => {
    await assertSucceeds(setDoc(doc(stranger(), 'trips', T, 'members', 'stranger'), member('stranger', 'editor', 'editortoken12345678')))
    const db = env.authenticatedContext('s2').firestore()
    await assertSucceeds(setDoc(doc(db, 'trips', T, 'members', 's2'), member('s2', 'viewer', 'viewertoken12345678')))
  })
  it('cannot upgrade: viewer invite but editor role', async () => {
    await assertFails(setDoc(doc(stranger(), 'trips', T, 'members', 'stranger'), member('stranger', 'editor', 'viewertoken12345678')))
  })
  it('cannot join with revoked, unknown, or missing invite', async () => {
    await assertFails(setDoc(doc(stranger(), 'trips', T, 'members', 'stranger'), member('stranger', 'editor', 'revokedtoken1234567')))
    await assertFails(setDoc(doc(stranger(), 'trips', T, 'members', 'stranger'), member('stranger', 'editor', 'nosuchtoken12345678')))
    await assertFails(setDoc(doc(stranger(), 'trips', T, 'members', 'stranger'), member('stranger', 'editor')))
  })
  it('cannot create membership for another user', async () => {
    await assertFails(setDoc(doc(stranger(), 'trips', T, 'members', 'other'), member('other', 'editor', 'editortoken12345678')))
  })
  it('invitee can read the invite by token', async () => {
    await assertSucceeds(getDoc(doc(stranger(), 'trips', T, 'invites', 'editortoken12345678')))
    await assertFails(getDoc(doc(anon(), 'trips', T, 'invites', 'editortoken12345678')))
  })
})

describe('member management', () => {
  it('owner changes roles and removes members', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'trips', T, 'members', 'vi'), { role: 'editor' }))
    await assertSucceeds(deleteDoc(doc(owner(), 'trips', T, 'members', 'ed')))
  })
  it('editor cannot change roles or remove others', async () => {
    await assertFails(updateDoc(doc(ed(), 'trips', T, 'members', 'vi'), { role: 'editor' }))
    await assertFails(deleteDoc(doc(ed(), 'trips', T, 'members', 'vi')))
  })
  it('viewer cannot promote self', async () => {
    await assertFails(updateDoc(doc(vi(), 'trips', T, 'members', 'vi'), { role: 'editor' }))
  })
  it('owner cannot be demoted or removed', async () => {
    await assertFails(updateDoc(doc(owner(), 'trips', T, 'members', 'owner'), { role: 'viewer' }))
    await assertFails(deleteDoc(doc(owner(), 'trips', T, 'members', 'owner')))
  })
  it('member can leave', async () => {
    await assertSucceeds(deleteDoc(doc(vi(), 'trips', T, 'members', 'vi')))
  })
  it('removed member loses access', async () => {
    await deleteDoc(doc(owner(), 'trips', T, 'members', 'ed'))
    await assertFails(getDocs(collection(ed(), 'trips', T, 'records')))
    await assertFails(setDoc(rec(ed()), recData))
  })
})

describe('invites', () => {
  const inv = { role: 'viewer', revoked: false, createdAt: 2, createdBy: 'owner' }
  it('owner creates and revokes invites', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'trips', T, 'invites', 'freshinvite12345678'), inv))
    await assertSucceeds(updateDoc(doc(owner(), 'trips', T, 'invites', 'editortoken12345678'), { revoked: true }))
  })
  it('editor cannot create invites or un-revoke', async () => {
    await assertFails(setDoc(doc(ed(), 'trips', T, 'invites', 'freshinvite12345678'), { ...inv, createdBy: 'ed' }))
    await assertFails(updateDoc(doc(owner(), 'trips', T, 'invites', 'revokedtoken1234567'), { revoked: false }))
    await assertFails(updateDoc(doc(owner(), 'trips', T, 'invites', 'viewertoken12345678'), { role: 'editor' }))
  })
  it('short tokens rejected', async () => {
    await assertFails(setDoc(doc(owner(), 'trips', T, 'invites', 'short'), inv))
  })
})

describe('deleted trip and other paths', () => {
  it('owner deletes; members lose access afterwards', async () => {
    await assertSucceeds(updateDoc(doc(owner(), 'trips', T), { deleted: true }))
    await assertFails(updateDoc(doc(ed(), 'trips', T), { deleted: true }))
    await assertFails(getDocs(collection(ed(), 'trips', T, 'records')))
  })
  it('user index is private; unknown collections denied', async () => {
    await assertSucceeds(setDoc(doc(ed(), 'users', 'ed', 'trips', T), { role: 'editor', joinedAt: 1 }))
    await assertFails(getDocs(collection(owner(), 'users', 'ed', 'trips')))
    await assertFails(setDoc(doc(owner(), 'other', 'x'), { a: 1 }))
  })
})

describe('booking screenshots', () => {
  const img = (uid, extra = {}) => ({ bookingId: 'b1', mime: 'image/jpeg', data: '/9j/4AAQSkZJRg==', width: 800, height: 600, bytes: 12, updatedAt: 1, updatedBy: uid, ...extra })
  const iref = (db, id = 'b1') => doc(db, 'trips', T, 'images', id)
  it('owner and editor add and replace screenshots', async () => {
    await assertSucceeds(setDoc(iref(owner()), img('owner')))
    await assertSucceeds(setDoc(iref(ed()), img('ed', { mime: 'image/webp' })))
  })
  it('members read screenshots; others cannot', async () => {
    await setDoc(iref(owner()), img('owner'))
    for (const db of [owner(), ed(), vi()]) await assertSucceeds(getDoc(iref(db)))
    await assertFails(getDoc(iref(stranger())))
    await assertFails(getDoc(iref(anon())))
    await assertSucceeds(getDocs(collection(vi(), 'trips', T, 'images')))
    await assertFails(getDocs(collection(stranger(), 'trips', T, 'images')))
  })
  it('viewer, stranger and signed-out users cannot write or delete', async () => {
    await setDoc(iref(owner()), img('owner'))
    await assertFails(setDoc(iref(vi()), img('vi')))
    await assertFails(setDoc(iref(stranger()), img('stranger')))
    await assertFails(setDoc(iref(anon()), img('x')))
    await assertFails(deleteDoc(iref(vi())))
  })
  it('owner and editor delete screenshots', async () => {
    await setDoc(iref(owner()), img('owner'))
    await assertSucceeds(deleteDoc(iref(ed())))
    await setDoc(iref(owner()), img('owner'))
    await assertSucceeds(deleteDoc(iref(owner())))
  })
  it('validates fields and size', async () => {
    await assertFails(setDoc(iref(ed()), img('ed', { mime: 'image/png' })))
    await assertFails(setDoc(iref(ed()), img('ed', { data: '' })))
    await assertFails(setDoc(iref(ed()), img('ed', { data: 42 })))
    await assertFails(setDoc(iref(ed()), img('ed', { bookingId: 'other' })))
    await assertFails(setDoc(iref(ed()), img('ed', { extra: true })))
    await assertFails(setDoc(iref(ed()), img('owner')))
    await assertFails(setDoc(iref(ed()), img('ed', { data: 'A'.repeat(900001) })))
    await assertSucceeds(setDoc(iref(ed()), img('ed', { data: 'A'.repeat(400000) })))
  })
  it('removed members cannot read screenshots; deleted trips hide them', async () => {
    await setDoc(iref(owner()), img('owner'))
    await deleteDoc(doc(owner(), 'trips', T, 'members', 'vi'))
    await assertFails(getDoc(iref(vi())))
    await updateDoc(doc(owner(), 'trips', T), { deleted: true })
    await assertFails(getDoc(iref(ed())))
    await assertFails(setDoc(iref(ed(), 'b2'), img('ed', { bookingId: 'b2' })))
  })
})

describe('packing category updates', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'trips', T, 'records', 'packing__p1'), {
        coll: 'packing', tripId: T, rec: { id: 'p1', tripId: T, name: 'Passport', category: 'Other', packed: true, updatedAt: 1 },
      })
    })
  })
  const packing = (db) => doc(db, 'trips', T, 'records', 'packing__p1')

  it('owner and editor regroup and undo packing items, keeping packed state', async () => {
    await assertSucceeds(updateDoc(packing(ed()), { 'rec.category': 'Documents & money', 'rec.updatedAt': 2 }))
    expect((await getDoc(packing(owner()))).data().rec).toEqual({
      id: 'p1', tripId: T, name: 'Passport', category: 'Documents & money', packed: true, updatedAt: 2,
    })
    await assertSucceeds(updateDoc(packing(owner()), { 'rec.category': 'Other', 'rec.updatedAt': 3 }))
  })

  it('viewers, strangers and signed-out users cannot regroup packing items', async () => {
    for (const db of [vi(), stranger(), anon()]) {
      await assertFails(updateDoc(packing(db), { 'rec.category': 'Documents & money', 'rec.updatedAt': 2 }))
    }
  })
})

describe('receipt expenses and photos', () => {
  const image = (uid = 'ed') => ({ bookingId: 'receipt-e1', mime: 'image/webp', data: 'AAAA', width: 10, height: 20, bytes: 3, updatedAt: 1, updatedBy: uid })
  const receipt = { items: [{ name: 'Ramen', original: 'ラーメン', qty: 1, price: 1000 }], tax: 90, hasImage: true }
  const expense = { coll: 'expenses', tripId: T, rec: { id: 'e1', tripId: T, title: 'Shop', date: '2027-01-02', amount: 1000, currency: 'JPY', homeAmount: 30, paidBy: 'p', shares: { p: 30 }, note: 'Ramen', receipt } }
  const photo = (db) => doc(db, 'trips', T, 'images', 'receipt-e1')
  it('editors save receipt expenses and photos that members can read', async () => {
    await assertSucceeds(setDoc(rec(ed(), 'expenses__e1'), expense))
    await assertSucceeds(setDoc(photo(ed()), image()))
    await assertSucceeds(getDoc(photo(vi())))
    await assertSucceeds(getDoc(rec(vi(), 'expenses__e1')))
    await assertFails(getDoc(photo(stranger())))
    await assertSucceeds(deleteDoc(photo(ed())))
  })
  it('viewers and strangers cannot add receipt expenses or photos', async () => {
    for (const [db, uid] of [[vi(), 'vi'], [stranger(), 'stranger']]) {
      await assertFails(setDoc(rec(db, 'expenses__e1'), expense))
      await assertFails(setDoc(photo(db), image(uid)))
    }
  })
})
