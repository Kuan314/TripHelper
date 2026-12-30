import { createContext, useContext, useEffect, useState } from 'react'
import { seed } from './seed'
import { parseFile } from './sync'
import type { Base, Coll, Data, Rates, Trip } from './types'
import { convert, money, uid } from './utils'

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
  const [data, setData] = useStored<Data>('th.data', seed, parseFile)
  const [tripId, setTripId] = useStored('th.trip', () => 'tokyo-demo')
  const [rates, setRates] = useStored<Rates>('th.rates', () => ({ base: 'MYR', values: {}, fetchedAt: 0 }))
  // Older versions saved money-changer overrides in 'th.manual'. They are no longer used; the stored value is left untouched.
  const [rateError, setRateError] = useState('')

  const live = <K extends Coll>(c: K) => (data[c] as Base[]).filter((x) => !x.deletedAt) as Data[K]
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

  /** Insert or update records, stamping updatedAt. */
  function save<K extends Coll>(c: K, ...items: (Partial<Data[K][number]> & { id?: string })[]) {
    setData((d) => {
      const list = [...(d[c] as Base[])]
      for (const item of items) {
        const i = list.findIndex((x) => x.id === item.id)
        const next = { ...list[i], ...item, id: item.id ?? uid(), updatedAt: Date.now() } as Base
        if (i < 0) list.push(next)
        else list[i] = next
      }
      return { ...d, [c]: list }
    })
  }
  const remove = (c: Coll, id: string) => save(c, { id, deletedAt: Date.now() })

  const toHome = (n: number, from: string) => convert(n, from, home, rates.base === home ? rates : { base: home, values: {}, fetchedAt: 0 })
  const fmtHome = (n: number) => (Number.isFinite(n) ? money(n, home) : 'no rate yet')

  return { data, setData, trip, trips, setTripId, of, save, remove, rates, refreshRates, rateError, home, toHome, fmtHome }
}
export type App = ReturnType<typeof useAppState>
export const AppContext = createContext<App>(null!)
export const useApp = () => useContext(AppContext)
