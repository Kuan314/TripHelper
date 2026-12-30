// Booking screenshots.
// Local trips: kept in IndexedDB on this device (imageStore.ts), as before.
// Shared (cloud) trips: compressed and stored as trips/{tripId}/images/{bookingId} in Firestore,
// so every member sees them. A copy is also kept in IndexedDB on the device that added it.
import { useEffect, useRef, useState } from 'react'
import { deleteImage, getImage, putImage } from './imageStore'
import { compressImage } from './imageCompress'
import { useApp } from './store'
import { canEditRole } from './cloud/model'
import { receiptImageKey } from './receiptImages'

export function useBookingImages() {
  const app = useApp()
  const tripId = app.trip?.id
  const shared = !!tripId && app.cloud.isCloud(tripId)

  /** Save a screenshot chosen in the booking form. Throws if it cannot be saved. */
  async function saveBookingImage(bookingId: string, file: Blob) {
    if (!shared) return putImage(bookingId, file)
    const api = app.cloud.api()
    if (!api || app.readOnly) throw new Error('You can only view this trip.')
    const img = await compressImage(file)
    // Offline, Firestore keeps the write locally and sends it later, but the promise only resolves
    // once the server confirms. Don't block the form: report only quick failures (e.g. permission).
    const write = api.writeImage(tripId!, bookingId, img, app.cloud.user?.uid ?? '')
    write.catch(() => app.cloud.setError('A screenshot could not be shared. Edit the booking to add it again.'))
    await Promise.race([write, new Promise((r) => setTimeout(r, 4000))])
    await putImage(bookingId, file).catch(() => undefined)
  }

  async function deleteBookingImage(bookingId: string) {
    await deleteImage(bookingId).catch(() => undefined)
    if (shared && !app.readOnly) await app.cloud.api()?.deleteImage(tripId!, bookingId).catch(() => undefined)
  }

  return { shared, saveBookingImage, deleteBookingImage }
}

/**
 * Shared trips from before screenshots were shared: if this device still has a booking's screenshot
 * and the trip has no shared copy, upload it (owner and editors only). Runs once per trip per session.
 */
const backfilled = new Set<string>()
export function useScreenshotBackfill() {
  const app = useApp()
  const tripId = app.trip?.id
  const shared = !!tripId && app.cloud.isCloud(tripId)
  const canEdit = shared && canEditRole(app.cloud.roleOf(tripId!))
  const loaded = app.cloud.loaded
  const bookings = app.of('bookings')
  const receipts = app.of('expenses').filter((e) => e.receipt?.hasImage)
  const busy = useRef(false)
  useEffect(() => {
    if (!tripId || !canEdit || !loaded || busy.current || backfilled.has(tripId) || !navigator.onLine) return
    const api = app.cloud.api()
    if (!api) return
    busy.current = true
    ;(async () => {
      try {
        const keys = [
          ...bookings.filter((x) => x.hasImage).map((b) => b.id),
          ...receipts.map((e) => receiptImageKey(e.id)),
        ]
        for (const key of keys) {
          const blob = await getImage(key).catch(() => undefined)
          if (!blob) continue
          if (await api.hasImage(tripId, key)) continue
          const img = await compressImage(blob)
          await api.writeImage(tripId, key, img, app.cloud.user?.uid ?? '')
        }
        backfilled.add(tripId)
      } catch { /* try again next time */ } finally { busy.current = false }
    })()
  }, [tripId, canEdit, loaded, bookings.length])
}


/** Image URL for a booking preview: the shared copy for shared trips, otherwise this device's copy. */
export function useBookingImageUrl(bookingId: string, tripId: string | undefined, hasImage: boolean) {
  const app = useApp()
  const shared = !!tripId && app.cloud.isCloud(tripId)
  const loaded = app.cloud.loaded
  const [url, setUrl] = useState('')
  const [state, setState] = useState<'loading' | 'found' | 'missing'>('loading')

  useEffect(() => {
    let local = ''
    let gone = false
    let stop: (() => void) | undefined
    setUrl('')
    setState('loading')
    const showLocal = () =>
      getImage(bookingId).then((blob) => {
        if (gone) return
        if (blob) { local = URL.createObjectURL(blob); setUrl(local); setState('found') }
        else setState('missing')
      }).catch(() => { if (!gone) setState('missing') })

    if (!shared) { void showLocal(); return () => { gone = true; URL.revokeObjectURL(local) } }
    if (!hasImage) { setState('missing'); return }
    const api = app.cloud.api()
    if (!api) {
      // Firebase still loading; show the device copy meanwhile.
      if (loaded) void showLocal()
      return () => { gone = true; URL.revokeObjectURL(local) }
    }
    stop = api.watchImage(tripId!, bookingId, (img) => {
      if (gone) return
      if (img) { setUrl(`data:${img.mime};base64,${img.data}`); setState('found') }
      else void showLocal() // older shared trips may only have the device copy
    }, () => { if (!gone) void showLocal() })
    return () => { gone = true; stop?.(); URL.revokeObjectURL(local) }
  }, [bookingId, tripId, shared, hasImage, loaded])

  return { url, state, shared }
}
