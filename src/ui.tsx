import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon, DotsIcon } from './icons'
import { getImage } from './imageStore'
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
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    let u = ''
    let gone = false
    getImage(id).then((blob) => { if (blob && !gone) setUrl((u = URL.createObjectURL(blob))) }).catch(() => {})
    return () => { gone = true; URL.revokeObjectURL(u) }
  }, [id])
  if (!b) return null
  return (
    <Sheet title={b.title} onClose={onClose}>
      <button
        type="button"
        className="btn w-full font-mono text-base"
        onClick={() => {
          void navigator.clipboard.writeText(b.code)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {b.code || 'No code'} · {copied ? 'Copied!' : 'Copy'}
      </button>
      {b.note && <p className="muted mt-3">{b.note}</p>}
      {url ? (
        <img src={url} alt={`${b.title} screenshot`} className="mt-3 w-full rounded-xl bg-white" />
      ) : (
        <p className="muted mt-3">{b.hasImage ? 'The screenshot is on the device that added it.' : 'No screenshot saved.'}</p>
      )}
    </Sheet>
  )
}
