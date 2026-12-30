import { createContext, useContext, useEffect, useState } from 'react'
import { seed } from './seed'
import { parseFile } from './sync'
import { COLLS, type Base, type Coll, type Data, type Rates, type Trip } from './types'
import { convert, money, uid } from './utils'
import { useCloudState } from './cloud/cloudState'
import { appendRecords } from './tripFile'
import { applyCategoryPatches, type CategoryPatch } from './packing'
import { applyWrites } from './tripUpdate'
import { getImage } from './imageStore'
import { compressImage } from './imageCompress'
import { receiptImageKey } from './receiptImages'
import { canEditRole, dropTrips, pickTrips, tripOf, type Role } from './cloud/model'

export function useStored<T>(key: string, init: () => T, check: (raw: string) => T = JSON.parse) {
  const [value, set] = useState<T>(() => {
    const raw = localStorage.getItem(key)
    if (raw === null) return init()
    try { return check(raw) } catch {
      localStorage.setItem(`${key}.corrupt`, raw) // keep a copy before falling back
      return init()
    }
  })
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)) } catch { alert('Storage is full. Export a backup now.') }
  }, [key, value])
  return [value, set] as const
}

export function useAppState() {
  // parseFile migrates data saved by earlier versions (and keeps a .corrupt copy if it can't).
  const [localData, setLocalData] = useStored<Data>('th.data', seed, parseFile)
  const [tripId, setTripId] = useStored('th.trip', () => 'tokyo-demo')
  const [rates, setRates] = useStored<Rates>('th.rates', () => ({ base: 'MYR', values: {}, fetchedAt: 0 }))
  // Older versions saved money-changer overrides in 'th.manual'. They are no longer used; the stored value is left untouched.
  const [rateError, setRateError] = useState('')

  const live = <K extends Coll>(c: K) => (data[c] as Base[]).filter((x) => !x.deletedAt) as Data[K]
  const cloud = useCloudState(localData)
  const data = cloud.data
  const trips = live('trips')
  const trip: Trip | undefined = trips.find((t) => t.id === tripId) ?? trips[0]
  const of = <K extends Exclude<Coll, 'trips'>>(c: K) =>
    (live(c) as { tripId: string }[]).filter((x) => x.tripId === trip?.id) as unknown as Data[K]

  const home = trip?.home ?? 'MYR'
  async function refreshRates() {
    try {
      const j = await (await fetch(`https://open.er-api.com/v6/latest/${home}`)).json()
      if (j.result !== 'success') throw new Error()
      setRates({ base: home, values: j.rates, fetchedAt: Date.now() })
      setRateError('')
    } catch { setRateError('Could not refresh rates. Using saved rates.') }
  }
  useEffect(() => {
    if (rates.base !== home || Date.now() - rates.fetchedAt > 6 * 3600_000) void refreshRates()
  }, [home])

  const roleOf = (id: string | undefined): Role | 'local' => (id && cloud.isCloud(id) ? cloud.roleOf(id) ?? 'viewer' : 'local')
  const tripRole = roleOf(trip?.id)
  /** Viewers of a shared trip can look but not change it. */
  const readOnly = tripRole === 'viewer'
  const canWrite = (id: string) => { const r = roleOf(id); return r === 'local' || canEditRole(r) }

  /** Apply a change to the combined data, routing each trip to local storage or the cloud. */
  function commit(fn: (d: Data) => Data) {
    const next = fn(data)
    const touched = new Set<string>()
    for (const c of COLLS) {
      const before = new Map((data[c] as Base[]).map((r) => [r.id, r]))
      for (const r of next[c] as Base[]) {
        if (before.get(r.id) !== r && JSON.stringify(before.get(r.id)) !== JSON.stringify(r)) touched.add(tripOf(c, r as Base & { tripId?: string }))
      }
    }
    const cloudTouched = new Set([...touched].filter((id) => cloud.isCloud(id)))
    if (cloudTouched.size) cloud.commitCloud(next, cloudTouched)
    const localTouched = [...touched].some((id) => !cloud.isCloud(id))
    if (localTouched || cloudTouched.size === 0) setLocalData(dropTrips(next, cloud.cloudIds))
  }

  /** Replace local (on-device) trips only; shared trips are not affected. */
  const setData = (v: Data | ((d: Data) => Data)) =>
    setLocalData((d) => dropTrips(typeof v === 'function' ? v(d) : v, cloud.cloudIds))

  /** Insert or update records, stamping updatedAt. */
  function save<K extends Coll>(c: K, ...items: (Partial<Data[K][number]> & { id?: string })[]) {
    commit((d) => {
      const list = [...(d[c] as Base[])]
      for (const item of items) {
        const i = list.findIndex((x) => x.id === item.id)
        const owner = c === 'trips' ? item.id : ((item as { tripId?: string }).tripId ?? (list[i] as { tripId?: string } | undefined)?.tripId)
        if (owner && !canWrite(owner)) continue
        const next = { ...list[i], ...item, id: item.id ?? uid(), updatedAt: Date.now() } as Base
        if (i < 0) list.push(next)
        else list[i] = next
      }
      return { ...d, [c]: list }
    })
  }
  /**
   * Add new trips (records from the new-trip form or an import). Signed-in users get private cloud
   * trips in their account; otherwise trips are saved on this device, as before.
   */
  async function addTrips(records: Data) {
    const api = cloud.user ? cloud.api() : undefined
    if (!cloud.user || !api) {
      setLocalData((d) => appendRecords(d, records))
      return
    }
    for (const t of records.trips) {
      const slice = pickTrips(records, new Set([t.id]))
      cloud.stage({ id: t.id, role: 'owner', ownerUid: cloud.user.uid }, slice)
      try {
        await api.createCloudTrip(cloud.user, slice, t.id)
      } catch (e) {
        // Keep the trip on this device rather than losing it.
        cloud.unstage(t.id)
        setLocalData((d) => appendRecords(d, slice))
        cloud.setError('Could not save the new trip to your account, so it was saved on this device only.')
        console.warn(e)
      }
    }
  }

  /** Copy a trip on this device into the signed-in account, so it can be shared. */
  async function uploadTrip(id: string): Promise<boolean> {
    const api = cloud.api()
    if (!cloud.user || !api || cloud.isCloud(id)) return false
    const slice = pickTrips(localData, new Set([id]))
    if (!slice.trips.length) return false
    await api.createCloudTrip(cloud.user, slice, id)
    // Upload the trip's booking screenshots and receipt photos too, compressed. Failures are reported, not fatal.
    const failed: string[] = []
    const images = [
      ...slice.bookings.filter((x) => x.hasImage && !x.deletedAt).map((b) => ({ key: b.id, title: b.title })),
      ...slice.expenses.filter((x) => x.receipt?.hasImage && !x.deletedAt).map((e) => ({ key: receiptImageKey(e.id), title: e.title })),
    ]
    for (const b of images) {
      try {
        const blob = await getImage(b.key)
        if (!blob) continue
        const img = await compressImage(blob)
        await api.writeImage(id, b.key, img, cloud.user.uid)
      } catch { failed.push(b.title) }
    }
    if (failed.length) cloud.setError(`Trip moved, but these screenshots could not be shared: ${failed.join(', ')}. Edit the booking to add them again.`)
    cloud.stage({ id, role: 'owner', ownerUid: cloud.user.uid }, slice)
    setLocalData((d) => dropTrips(d, new Set([id])))
    return true
  }

  /** Write records produced by "Update this trip from AI" or a restore (local or cloud trip). */
  function writeRecords(tripId: string, writes: { coll: Coll; rec: Base }[]) {
    if (!canWrite(tripId) || !writes.length) return
    commit((d) => applyWrites(d, writes))
  }

  /** Grouping and undo: change only categories of existing packing items, keeping their order. */
  function setPackingCategories(id: string, patches: CategoryPatch[]): boolean {
    if (!patches.length || !canWrite(id)) return false
    if (cloud.isCloud(id)) {
      if (!cloud.api()) { cloud.setError('Sharing is still loading. Try again in a moment.'); return false }
      cloud.commitCloud({ ...data, packing: applyCategoryPatches(data.packing, id, patches, Date.now()) }, new Set([id]), true)
    } else {
      setLocalData((d) => ({ ...d, packing: applyCategoryPatches(d.packing, id, patches, Date.now()) }))
    }
    return true
  }

  const remove = (c: Coll, id: string) => save(c, { id, deletedAt: Date.now() })

  const toHome = (n: number, from: string) => convert(n, from, home, rates.base === home ? rates : { base: home, values: {}, fetchedAt: 0 })
  const fmtHome = (n: number) => (Number.isFinite(n) ? money(n, home) : 'no rate yet')

  return { data, localData, setData, cloud, roleOf, tripRole, readOnly, trip, trips, setTripId, of, save, remove, setPackingCategories, writeRecords, addTrips, uploadTrip, rates, refreshRates, rateError, home, toHome, fmtHome }
}
export type App = ReturnType<typeof useAppState>
export const AppContext = createContext<App>(null!)
export const useApp = () => useContext(AppContext)
