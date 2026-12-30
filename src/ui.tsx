import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon, DotsIcon } from './icons'
import { useBookingImageUrl } from './bookingImages'
import { useApp } from './store'

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="muted truncate">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  compact = false,
}: {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
  compact?: boolean
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex rounded-xl bg-stone-200/75 p-1 dark:bg-stone-800/80"
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={
              'flex-1 rounded-lg text-center text-sm font-medium transition-all ' +
              (compact ? 'min-h-8 px-2 py-1 text-xs ' : 'min-h-9 px-3 py-1.5 ') +
              (active
                ? 'bg-white font-semibold text-stone-900 shadow-sm dark:bg-stone-900 dark:text-stone-100'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200')
            }
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

export function Sheet({
  title,
  onClose,
  children,
  footer,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[90vh] w-full max-w-md flex-col rounded-t-2xl border border-stone-200 bg-white shadow-xl dark:border-stone-800 dark:bg-stone-900 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 flex-col border-b border-stone-200 px-4 pt-2 pb-3 dark:border-stone-800">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-stone-300 dark:bg-stone-700 sm:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <h2 className="truncate text-lg font-semibold">{title}</h2>
            <button type="button" className="btn-ghost -mr-2" aria-label="Close" onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-3">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-stone-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-stone-800 dark:bg-stone-900 sm:rounded-b-2xl">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

export const Modal = Sheet

export interface ActionItem {
  label: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  /** Changes trip data; hidden for viewers of a shared trip. */
  edit?: boolean
}

export function ActionMenu({
  label,
  title,
  items,
}: {
  label: string
  title?: string
  items: (ActionItem | false | null | undefined)[]
}) {
  const [open, setOpen] = useState(false)
  const readOnly = useApp().readOnly
  const visible = items.filter((x): x is ActionItem => Boolean(x) && !(readOnly && (x as ActionItem).edit))
  if (visible.length === 0) return null
  const normal = visible.filter((i) => !i.danger)
  const danger = visible.filter((i) => i.danger)

  return (
    <>
      <button
        type="button"
        className="btn-ghost shrink-0"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}
      >
        <DotsIcon />
      </button>
      {open && (
        <Sheet title={title ?? 'Actions'} onClose={() => setOpen(false)}>
          <div className="grid gap-1.5">
            {normal.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={item.disabled}
                className="flex min-h-11 w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-40 dark:text-stone-100 dark:hover:bg-stone-800"
                onClick={() => { setOpen(false); item.onClick() }}
              >
                {item.label}
              </button>
            ))}
            {danger.length > 0 && normal.length > 0 && (
              <hr className="my-1 border-stone-200 dark:border-stone-800" />
            )}
            {danger.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={item.disabled}
                className="flex min-h-11 w-full items-center rounded-xl px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 dark:text-red-400 dark:hover:bg-red-950/50"
                onClick={() => { setOpen(false); item.onClick() }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}

export function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div>
      <div className="flex justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="muted">{text}</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-stone-200 dark:bg-stone-800">
        <div className={`h-2 rounded-full ${max > 0 && value > max ? 'bg-red-600' : 'bg-emerald-600'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

/** Submit handler that hands over the form fields as strings. */
export const onForm = (fn: (v: Record<string, string>) => void) => (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault()
  fn(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>)
}

export function BookingPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const b = useApp().of('bookings').find((x) => x.id === id)
  const { url, state, shared } = useBookingImageUrl(id, b?.tripId, !!b?.hasImage)
  const [copied, setCopied] = useState(false)
  const [zoom, setZoom] = useState(1)

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onClose])

  // Try to keep the screen awake while showing a pass / confirmation code; fail silently if unsupported.
  useEffect(() => {
    type WakeLockSentinelLike = { release: () => Promise<void> }
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock
    if (!wl) return
    let sentinel: WakeLockSentinelLike | null = null
    let gone = false
    const acquire = () => {
      wl.request('screen')
        .then((s) => {
          if (gone) void s.release().catch(() => undefined)
          else sentinel = s
        })
        .catch(() => undefined)
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') acquire()
    }
    acquire()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', onVis)
      void sentinel?.release().catch(() => undefined)
    }
  }, [])

  if (!b) return null
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={b.title}
      className="fixed inset-0 z-50 flex flex-col bg-white text-black"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h2 className="truncate text-lg font-bold text-black">{b.title}</h2>
        <button
          type="button"
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl text-stone-700 hover:bg-stone-100"
          aria-label="Close"
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>

      <div className="flex-1 overflow-auto px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto grid max-w-lg gap-4">
          <button
            type="button"
            className="flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-stone-900 bg-white px-4 py-3 text-center active:scale-[0.99]"
            onClick={() => {
              if (!b.code) return
              void navigator.clipboard.writeText(b.code)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-600">
              Confirmation code · {copied ? 'Copied!' : 'Tap to copy'}
            </span>
            <span className="break-all font-mono text-2xl font-bold tracking-wider text-black">
              {b.code || 'No code'}
            </span>
          </button>

          {b.note && <p className="text-sm text-stone-700">{b.note}</p>}

          {url ? (
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-stone-600">Pinch or tap to zoom</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-semibold text-black"
                    onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))}
                    disabled={zoom <= 1}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-semibold text-black"
                    onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-stone-300 px-2.5 py-1 text-xs font-semibold text-black"
                    onClick={() => setZoom((z) => Math.min(3, +(z + 0.5).toFixed(1)))}
                    disabled={zoom >= 3}
                  >
                    +
                  </button>
                </div>
              </div>
              <div
                className="overflow-auto rounded-2xl border border-stone-200 bg-white"
                style={{ touchAction: 'pinch-zoom pan-x pan-y' }}
              >
                <img
                  src={url}
                  alt={`${b.title} screenshot`}
                  onClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
                  style={{ width: `${zoom * 100}%`, maxWidth: 'none' }}
                  className="block rounded-xl bg-white"
                />
              </div>
            </div>
          ) : (
            <p className="text-sm text-stone-600">
              {b.hasImage
                ? (state === 'loading'
                  ? 'Loading screenshot…'
                  : shared
                    ? 'The screenshot is not available yet.'
                    : 'The screenshot is on the device that added it.')
                : 'No screenshot saved.'}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
