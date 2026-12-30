// Optional receipt photos. Local trips: IndexedDB. Cloud trips: the same images collection as booking screenshots.
import { deleteImage, getImage, putImage } from './imageStore'
import type { CompressedImage } from './imageCompress'
import { useApp } from './store'

export const receiptImageKey = (expenseId: string) => 'receipt-' + expenseId

export function compressedBlob(img: Pick<CompressedImage, 'mime' | 'data'>): Blob {
  const bin = atob(img.data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: img.mime })
}

export function useReceiptImages() {
  const app = useApp()
  const tripId = app.trip?.id

  /** Store the compressed image. Local storage failures are thrown so the expense can still be saved without a photo. */
  async function saveReceiptImage(expenseId: string, img: CompressedImage): Promise<boolean> {
    if (!tripId || app.readOnly) throw new Error('You can only view this trip.')
    const key = receiptImageKey(expenseId)
    const blob = compressedBlob(img)
    if (!app.cloud.isCloud(tripId)) {
      await putImage(key, blob)
      return true
    }
    const api = app.cloud.api()
    if (!api) throw new Error('Sharing is still loading.')
    await putImage(key, blob).catch(() => undefined)
    // Firestore only confirms once the server has the write; don't block saving when offline.
    const write = api.writeImage(tripId, key, img, app.cloud.user?.uid ?? '')
    write.catch(() => app.cloud.setError('A receipt photo could not be shared. The expense was saved, and this device keeps its copy if there was room.'))
    try {
      await Promise.race([write, new Promise((r) => setTimeout(r, 4000))])
    } catch {
      // Keep the attachment if this device has a copy.
      return !!(await getImage(key).catch(() => undefined))
    }
    return true
  }

  async function deleteReceiptImage(expenseId: string) {
    if (!tripId || app.readOnly) return
    const key = receiptImageKey(expenseId)
    await deleteImage(key).catch(() => undefined)
    if (app.cloud.isCloud(tripId)) await app.cloud.api()?.deleteImage(tripId, key).catch(() => undefined)
  }

  return { saveReceiptImage, deleteReceiptImage, shared: !!tripId && app.cloud.isCloud(tripId) }
}
