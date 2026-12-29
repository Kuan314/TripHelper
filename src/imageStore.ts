// Booking screenshots stay on this device (IndexedDB); they are never exported or synced.
function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    const open = indexedDB.open('triphelper', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('images')
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('images', mode)
      const req = fn(tx.objectStore('images'))
      tx.oncomplete = () => { db.close(); ok(req.result) }
      tx.onabort = () => { db.close(); fail(tx.error) }
    }
  })
}
export const putImage = (id: string, blob: Blob) => run('readwrite', (s) => s.put(blob, id))
export const getImage = (id: string) => run<Blob | undefined>('readonly', (s) => s.get(id))
export const deleteImage = (id: string) => run('readwrite', (s) => s.delete(id))
