import { useId, useRef, useState } from 'react'
import { useBookingImageUrl } from '../bookingImages'
import { friendlyAiError } from '../cloud/aiLogic'
import { compressImage, type CompressedImage } from '../imageCompress'
import { UNREADABLE_RECEIPT, type Receipt } from '../receipt'
import { receiptImageKey } from '../receiptImages'
import { useApp } from '../store'
import type { Expense } from '../types'
import { money } from '../utils'

export function useReceiptScan(onScanned: (receipt: Receipt, image: CompressedImage) => void, onStart?: () => void) {
  const app = useApp()
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needsSignIn, setNeedsSignIn] = useState(false)

  function gate(): boolean {
    setError('')
    if (app.readOnly || !app.trip) return false
    if (!navigator.onLine) {
      setError(friendlyAiError(new Error('offline'), false).replace(/Ask AI/g, 'receipt scanning'))
      return false
    }
    if (!app.cloud.user) {
      setNeedsSignIn(true)
      return false
    }
    setNeedsSignIn(false)
    return true
  }

  async function scan(file: File) {
    if (busyRef.current || !app.trip || !gate()) return
    const trip = app.trip
    busyRef.current = true
    setBusy(true)
    onStart?.()
    try {
      let image: CompressedImage
      try {
        image = await compressImage(file)
      } catch {
        setError('Could not open this photo. Try another image, such as a JPEG or PNG.')
        return
      }
      const { scanReceipt } = await import('../cloud/ai')
      const result = await scanReceipt({ mime: image.mime, data: image.data }, trip)
      if (!result.ok) { setError(result.error || UNREADABLE_RECEIPT); return }
      onScanned(result.receipt, image)
    } catch (e) {
      const msg = friendlyAiError(e, navigator.onLine)
      if (msg.includes('copy-paste')) {
        setError(msg.startsWith('AI access was denied')
          ? 'AI access was denied. Try signing out and back in, or enter the expense yourself.'
          : 'Receipt scanning failed. Try again, or enter the expense yourself.')
      } else setError(msg.replace(/Ask AI/g, 'receipt scanning'))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return { busy, error, setError, scan, gate, needsSignIn, setNeedsSignIn }
}

export type ReceiptScanner = ReturnType<typeof useReceiptScan>

export function ReceiptScanControls({ scanner, rescanning = false, compact = false }: {
  scanner: ReceiptScanner
  rescanning?: boolean
  compact?: boolean
}) {
  const { cloud, readOnly } = useApp()
  const camera = useRef<HTMLInputElement>(null)
  const library = useRef<HTMLInputElement>(null)
  const id = useId()
  if (readOnly) return null

  const open = (source: 'camera' | 'library') => {
    if (scanner.busy || !scanner.gate()) return
    ;(source === 'camera' ? camera : library).current?.click()
  }
  const change = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void scanner.scan(file)
  }

  return (
    <div className="grid min-w-0 gap-2">
      <input ref={camera} id={id + '-camera'} aria-label="Take receipt photo" type="file" accept="image/*" capture="environment"
        className="hidden" disabled={scanner.busy} onChange={change} />
      <input ref={library} id={id + '-library'} aria-label="Choose receipt photo" type="file" accept="image/*"
        className="hidden" disabled={scanner.busy} onChange={change} />
      <div className={compact ? 'grid grid-cols-[1fr_auto] gap-2' : 'grid grid-cols-[1fr_auto] gap-2'}>
        <button type="button" className="btn w-full border-rose-200 text-rose-700 dark:border-rose-900 dark:text-rose-300"
          disabled={scanner.busy} onClick={() => open('camera')}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
            <path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          {scanner.busy ? 'Reading receipt…' : rescanning ? 'Scan again' : 'Scan receipt'}
        </button>
        <button type="button" className="btn" disabled={scanner.busy} onClick={() => open('library')}>
          Choose photo
        </button>
      </div>
      {scanner.busy && <p role="status" className="muted text-xs">Reading your receipt with AI. Nothing is saved until you tap Save expense.</p>}
      {scanner.needsSignIn && !cloud.user && (
        <div className="grid gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm dark:border-stone-700 dark:bg-stone-950">
          <p>Sign in with Google to scan receipts with the free AI. You can still enter expenses yourself.</p>
          <button type="button" className="btn btn-primary" disabled={cloud.busy}
            onClick={() => { cloud.enable(); void cloud.signIn() }}>
            {cloud.busy ? 'Signing in…' : 'Sign in with Google'}
          </button>
        </div>
      )}
      {scanner.error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {scanner.error}
        </p>
      )}
    </div>
  )
}

export function ReceiptItems({ items, tax, currency }: { items: Receipt['items']; tax?: number; currency: string }) {
  if (!items.length && tax === undefined) return null
  const fmt = (n: number) => {
    try { return money(n, currency) } catch { return currency + ' ' + n }
  }
  return (
    <details className="min-w-0 rounded-xl border border-stone-200 px-3 py-2.5 dark:border-stone-800">
      <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">
        Items ({items.length})
      </summary>
      <ul className="mt-2 grid gap-2 text-sm">
        {items.map((i, n) => (
          <li key={n} className="flex items-start justify-between gap-3">
            <div className="min-w-0 break-words">
              <p>{i.qty !== 1 && <span className="font-medium">{i.qty}× </span>}{i.name}</p>
              {i.original && i.original !== i.name && <p className="muted text-xs">{i.original}</p>}
            </div>
            <span className="shrink-0 tabular-nums">{i.price === null ? '—' : fmt(i.price)}</span>
          </li>
        ))}
      </ul>
      {tax !== undefined && (
        <div className="mt-2 flex justify-between gap-3 border-t border-stone-200 pt-2 text-sm dark:border-stone-800">
          <span className="muted">Tax</span><span className="tabular-nums">{fmt(tax)}</span>
        </div>
      )}
    </details>
  )
}

export function SavedReceipt({ expense }: { expense: Expense }) {
  const r = expense.receipt
  const { url, state } = useBookingImageUrl(receiptImageKey(expense.id), expense.tripId, !!r?.hasImage)
  return (
    <div className="grid min-w-0 gap-3 border-t border-stone-200 pt-2.5 dark:border-stone-800">
      {expense.note && (
        <div>
          <p className="muted mb-1 text-xs">Receipt note</p>
          <p className="whitespace-pre-wrap break-words">{expense.note}</p>
        </div>
      )}
      {r && <ReceiptItems items={Array.isArray(r.items) ? r.items : []} tax={r.tax} currency={expense.currency} />}
      {r?.hasImage && (
        <div>
          {url ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">Receipt photo</summary>
              <img src={url} alt={'Receipt from ' + expense.title} className="mt-2 max-h-[60vh] w-full rounded-xl bg-white object-contain" />
            </details>
          ) : (
            <p className="muted text-xs">{state === 'loading' ? 'Loading receipt photo…' : 'Receipt photo is not available on this device.'}</p>
          )}
        </div>
      )}
    </div>
  )
}
