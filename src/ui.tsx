import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { getImage } from './imageStore'
import { useApp } from './store'

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onClose])
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="card max-h-[85vh] w-full max-w-md overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div>
      <div className="flex justify-between gap-2 text-sm"><span>{label}</span><span className="muted">{text}</span></div>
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
  useEffect(() => {
    let u = ''
    let gone = false
    getImage(id).then((blob) => { if (blob && !gone) setUrl((u = URL.createObjectURL(blob))) }).catch(() => {})
    return () => { gone = true; URL.revokeObjectURL(u) }
  }, [id])
  if (!b) return null
  return (
    <Modal title={b.title} onClose={onClose}>
      <button className="btn w-full font-mono text-lg" onClick={() => navigator.clipboard.writeText(b.code)}>{b.code || 'No code'} · Copy</button>
      {b.note && <p className="muted mt-2">{b.note}</p>}
      {url ? <img src={url} alt={`${b.title} screenshot`} className="mt-3 w-full rounded-xl bg-white" />
        : <p className="muted mt-3">{b.hasImage ? 'The screenshot is on the device that added it.' : 'No screenshot saved.'}</p>}
    </Modal>
  )
}
