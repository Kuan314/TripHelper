// React state for shared trips: sign-in, the list of cloud trips, live records, and invite links.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Base, Coll, Data } from '../types'
import {
  canEditRole, combineData, dropTrips, emptyData, parseInvite, pickTrips, tripOf, withoutInvite,
  type CloudTripInfo, type CloudUser, type InviteRef, type Role,
} from './model'

type Api = typeof import('./api')
type Fb = typeof import('./firebase')

const SIGNED_IN_KEY = 'th.cloudSignedIn' // remembers that this device signed in, so sharing loads on the next visit
const PENDING_INVITE_KEY = 'th.pendingInvite' // invite waiting for sign-in (survives a redirect sign-in)
const cacheKey = (uid: string) => `th.cloud.${uid}`

interface Cache { trips: CloudTripInfo[]; data: Data }

function readCache(uid: string): Cache {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey(uid)) ?? '') as Cache
    if (Array.isArray(c.trips) && c.data && Array.isArray(c.data.trips)) return c
  } catch { /* no cache */ }
  return { trips: [], data: emptyData() }
}

function readPending(): InviteRef | undefined {
  const fromUrl = parseInvite(location.href)
  if (fromUrl) {
    try { sessionStorage.setItem(PENDING_INVITE_KEY, JSON.stringify(fromUrl)) } catch { /* ignore */ }
    history.replaceState(null, '', withoutInvite(location.href))
    return fromUrl
  }
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_INVITE_KEY) ?? '') as InviteRef
    if (p && typeof p.tripId === 'string' && typeof p.token === 'string') return p
  } catch { /* none */ }
  return undefined
}

export interface PendingInvite {
  ref: InviteRef
  status: 'loading' | 'ready' | 'revoked' | 'missing' | 'joined' | 'error'
  role?: 'editor' | 'viewer'
  tripName?: string
  alreadyMember?: boolean
  message?: string
}

export function useCloudState(local: Data) {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(SIGNED_IN_KEY) === '1' || parseInvite(location.href) !== undefined || !!sessionStorage.getItem(PENDING_INVITE_KEY) } catch { return false }
  })
  const [ready, setReady] = useState(false) // auth state known
  const [user, setUser] = useState<CloudUser | null>(null)
  const [trips, setTrips] = useState<CloudTripInfo[]>([])
  const [cloudData, setCloudData] = useState<Data>(emptyData)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<PendingInvite | undefined>(() => {
    const ref = readPending()
    return ref ? { ref, status: 'loading' } : undefined
  })
  const staged = useRef(new Map<string, { info: CloudTripInfo; data: Data }>())
  const mods = useRef<{ api: Api; fb: Fb } | null>(null)
  const [, forceRender] = useState(0)

  const enable = useCallback(() => setEnabled(true), [])

  // Load Firebase on demand.
  useEffect(() => {
    if (!enabled || mods.current) return
    let cancelled = false
    Promise.all([import('./api'), import('./firebase')]).then(([api, fb]) => {
      if (cancelled) return
      mods.current = { api, fb }
      forceRender((n) => n + 1)
    }).catch(() => setError('Could not load sharing. Check your connection and reload.'))
    return () => { cancelled = true }
  }, [enabled])

  const loaded = enabled && mods.current !== null

  useEffect(() => {
    if (!loaded) return
    const { fb } = mods.current!
    return fb.watchAuth((u) => {
      setUser(u)
      setReady(true)
      try {
        if (u) localStorage.setItem(SIGNED_IN_KEY, '1')
        else localStorage.removeItem(SIGNED_IN_KEY)
      } catch { /* ignore */ }
    })
  }, [loaded])

  // Show cached cloud trips straight away (offline start), then follow Firestore live.
  const uid = user?.uid
  useEffect(() => {
    if (!uid) { setTrips([]); setCloudData(emptyData()); return }
    const cached = readCache(uid)
    staged.current.clear()
    setTrips(cached.trips)
    setCloudData(cached.data)
    if (!loaded) return
    const { api } = mods.current!
    const unsubs: (() => void)[] = []
    const perTrip = new Map<string, { stops: (() => void)[]; meta?: boolean; role?: Role | null; ownerUid?: string; data?: Data }>()
    const index = new Set<string>()

    const publish = () => {
      const infos: CloudTripInfo[] = []
      let data = emptyData()
      for (const [id, t] of perTrip) {
        if (!index.has(id) || t.meta !== true || !t.role || !t.data) continue
        infos.push({ id, role: t.role, ownerUid: t.ownerUid ?? '' })
        for (const c of Object.keys(data) as (keyof Data)[]) {
          if (c !== 'version') (data[c] as Base[]).push(...(t.data[c] as Base[]))
        }
      }
      // Keep trips that were just created until the server lists them.
      for (const [id, s] of staged.current) {
        if (infos.some((i) => i.id === id)) { staged.current.delete(id); continue }
        infos.push(s.info)
        for (const c of Object.keys(data) as (keyof Data)[]) {
          if (c !== 'version') (data[c] as Base[]).push(...(s.data[c] as Base[]))
        }
      }
      setTrips(infos)
      setCloudData(data)
      try { localStorage.setItem(cacheKey(uid), JSON.stringify({ trips: infos, data })) } catch { /* ignore */ }
    }

    const drop = (id: string) => {
      const t = perTrip.get(id)
      t?.stops.forEach((s) => s())
      perTrip.delete(id)
    }

    const lost = (id: string) => (e: unknown) => {
      // Removed from the trip, or the trip was deleted: stop showing it.
      if (mods.current!.api.isPermissionError(e)) {
        const t = perTrip.get(id)
        if (t) { t.role = null; t.meta = false }
        publish()
      }
    }

    const open = (id: string) => {
      if (perTrip.has(id)) return
      const t: { stops: (() => void)[]; meta?: boolean; role?: Role | null; ownerUid?: string; data?: Data } = { stops: [] }
      perTrip.set(id, t)
      t.stops.push(api.watchTripMeta(id, (m) => { t.meta = !!m && !m.deleted; t.ownerUid = m?.ownerUid; publish() }, lost(id)))
      t.stops.push(api.watchMyMember(id, uid, (role) => { t.role = role; publish() }, lost(id)))
      t.stops.push(api.watchRecords(id, (d) => { t.data = d; publish() }, lost(id)))
    }

    unsubs.push(api.watchIndex(uid, (ids) => {
      index.clear()
      ids.forEach((id) => index.add(id))
      for (const id of ids) open(id)
      for (const id of [...perTrip.keys()]) if (!index.has(id)) drop(id)
      publish()
    }, () => undefined))

    return () => {
      unsubs.forEach((s) => s())
      for (const id of [...perTrip.keys()]) drop(id)
    }
  }, [uid, loaded])

  // Look up a pending invite once signed in.
  useEffect(() => {
    if (!pending || pending.status !== 'loading') return
    if (!enabled) return
    if (!loaded || !ready) return
    if (!user) return // wait for sign-in; the dialog offers it
    const { api } = mods.current!
    let cancelled = false
    ;(async () => {
      try {
        const [invite, member, name] = await Promise.all([
          api.readInvite(pending.ref),
          api.myMembership(pending.ref.tripId, user.uid).catch(() => undefined),
          api.readTripName(pending.ref.tripId).catch(() => ''),
        ])
        if (cancelled) return
        if (member) return setPending({ ...pending, status: 'ready', alreadyMember: true, tripName: name, role: invite?.role })
        if (!invite) return setPending({ ...pending, status: 'missing' })
        if (invite.revoked) return setPending({ ...pending, status: 'revoked', tripName: name })
        setPending({ ...pending, status: 'ready', role: invite.role, tripName: name })
      } catch (e) {
        if (!cancelled) setPending({ ...pending, status: api.isPermissionError(e) ? 'missing' : 'error', message: e instanceof Error ? e.message : '' })
      }
    })()
    return () => { cancelled = true }
  }, [pending, enabled, loaded, ready, user])

  /** Show a cloud trip straight away, before Firestore confirms it. */
  function stage(info: CloudTripInfo, records: Data) {
    staged.current.set(info.id, { info, data: pickTrips(records, new Set([info.id])) })
    setTrips((t) => [...t.filter((x) => x.id !== info.id), info])
    setCloudData((d) => combineData(dropTrips(d, new Set([info.id])), pickTrips(records, new Set([info.id]))))
  }
  function unstage(id: string) {
    staged.current.delete(id)
    setTrips((t) => t.filter((x) => x.id !== id))
    setCloudData((d) => dropTrips(d, new Set([id])))
  }

  const clearPending = () => {
    try { sessionStorage.removeItem(PENDING_INVITE_KEY) } catch { /* ignore */ }
    setPending(undefined)
  }

  const roles = useMemo(() => new Map(trips.map((t) => [t.id, t.role])), [trips])
  const cloudIds = useMemo(() => new Set(trips.map((t) => t.id)), [trips])
  const data = useMemo(() => combineData(local, cloudData), [local, cloudData])

  const roleOf = (tripId: string | undefined): Role | undefined => (tripId ? roles.get(tripId) : undefined)
  const isCloud = (tripId: string | undefined) => !!tripId && cloudIds.has(tripId)

  /** Apply a local change to cloud trips: update state and send changed records to Firestore. */
  function commitCloud(next: Data, touched: Set<string>, packingCategoriesOnly = false) {
    const writable = new Set([...touched].filter((id) => cloudIds.has(id) && canEditRole(roles.get(id))))
    if (!writable.size || !mods.current) return
    const { api } = mods.current
    const before = cloudData
    const after = pickTrips(next, writable)
    setCloudData((cur) => combineData(dropTrips(cur, writable), after))
    const changes = new Map<string, { coll: Coll; rec: Base }[]>()
    for (const c of Object.keys(after) as (keyof Data)[]) {
      if (c === 'version') continue
      const old = new Map((before[c] as Base[]).map((r) => [r.id, r]))
      for (const r of after[c] as Base[]) {
        const o = old.get(r.id)
        if (o && JSON.stringify(o) === JSON.stringify(r)) continue
        const tid = tripOf(c, r as Base & { tripId?: string })
        changes.set(tid, [...(changes.get(tid) ?? []), { coll: c, rec: r }])
      }
    }
    for (const [tid, list] of changes) {
      const write = packingCategoriesOnly
        ? api.writePackingCategories(tid, list.map((x) => x.rec))
        : api.writeRecords(tid, list)
      write.catch((e) => setError(api.isPermissionError(e) ? 'You can only view this trip.' : 'Could not save to the shared trip.'))
      const tripRec = list.find((x) => x.coll === 'trips')?.rec as { name?: string } | undefined
      const oldName = before.trips.find((t) => t.id === tid)?.name
      if (tripRec?.name !== undefined && tripRec.name !== oldName) api.renameCloudTrip(tid, tripRec.name).catch(() => undefined)
    }
  }

  async function signIn() {
    setEnabled(true)
    setError('')
    setBusy(true)
    try {
      const fb = mods.current?.fb ?? (await import('./firebase'))
      await fb.signInGoogle()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed')
    } finally { setBusy(false) }
  }

  async function signOut() {
    if (!mods.current) return
    await mods.current.fb.signOutGoogle()
  }

  return {
    enabled, enable, loaded, ready, user, trips, cloudData, data, roles, cloudIds, roleOf, isCloud,
    busy, error, setError, pending, setPending, clearPending, commitCloud, signIn, signOut,
    api: () => mods.current?.api, stage, unstage,
  }
}
