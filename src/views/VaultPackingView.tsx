import { useState } from 'react'
import { ChevronDownIcon, CopyIcon, PlusIcon } from '../icons'
import PackingGrouping from './PackingGrouping'
import { PACKING_CATEGORIES, suggestPackingCategory } from '../packing'
import { useBookingImages } from '../bookingImages'
import { useApp } from '../store'
import type { Booking } from '../types'
import { ActionMenu, BookingPreview, Meter, PageHeader, SegmentedControl, Sheet, onForm } from '../ui'
import TranslatorView from './TranslatorView'
import { sortBookingsByDate } from '../tripNow'
import { fmtDate, today, uid } from '../utils'

export type ListsSubTab = 'Bookings' | 'Packing' | 'Translate'

export default function VaultPacking({
  subTab,
  setSubTab,
}: {
  subTab: ListsSubTab
  setSubTab: (t: ListsSubTab) => void
}) {
  const { trip, of, save, remove, readOnly } = useApp()
  const { shared, saveBookingImage, deleteBookingImage } = useBookingImages()
  const [preview, setPreview] = useState('')
  const [copiedId, setCopiedId] = useState('')
  const [addBookingOpen, setAddBookingOpen] = useState(false)
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null)
  const [addPackingOpen, setAddPackingOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<string[]>([])

  const bookings = of('bookings')
  const walletBookings = sortBookingsByDate(bookings, of('days'), of('stops'), today())
  const packing = of('packing')
  const categories = [...new Set(packing.map((p) => p.category))].sort()
  const packedCount = packing.filter((p) => p.packed).length

  function copyCode(b: Booking) {
    if (!b.code) return
    void navigator.clipboard.writeText(b.code)
    setCopiedId(b.id)
    setTimeout(() => setCopiedId((cur) => (cur === b.id ? '' : cur)), 1500)
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <PageHeader
        title="Lists"
        action={
          readOnly || subTab === 'Translate' ? undefined : subTab === 'Bookings' ? (
            <button type="button" className="btn btn-primary" onClick={() => setAddBookingOpen(true)}>
              <PlusIcon /> Add booking
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => setAddPackingOpen(true)}>
              <PlusIcon /> Add item
            </button>
          )
        }
      />

      <SegmentedControl
        label="Lists sections"
        value={subTab}
        onChange={setSubTab}
        options={[
          { value: 'Bookings', label: 'Bookings' },
          { value: 'Packing', label: 'Packing' },
          { value: 'Translate', label: 'Translate' },
        ]}
      />

      {subTab === 'Translate' ? (
        <TranslatorView />
      ) : subTab === 'Bookings' ? (
        bookings.length === 0 ? (
          <div className="card py-6 text-center">
            <p className="muted">No bookings saved yet.</p>
            {!readOnly && (
              <button type="button" className="btn btn-primary mt-3" onClick={() => setAddBookingOpen(true)}>
                <PlusIcon /> Add first booking
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-2.5">
            {walletBookings.map(({ booking: b, date, time, isToday }) => (
              <div
                key={b.id}
                className={
                  'card grid gap-2.5 !p-3.5 ' +
                  (isToday
                    ? 'border-rose-300 ring-2 ring-rose-600/20 dark:border-rose-700 dark:ring-rose-500/25'
                    : '')
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview(b.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isToday && (
                        <span className="rounded-full bg-rose-700 px-2 py-0.5 text-[11px] font-semibold text-white dark:bg-rose-600">
                          Today
                        </span>
                      )}
                      {date && (
                        <span className="muted text-xs font-medium">
                          {fmtDate(date)}{time ? ` · ${time}` : ''}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-base font-semibold">{b.title}</p>
                  </button>
                  <ActionMenu
                    label={`More actions for ${b.title}`}
                    title={b.title}
                    items={[
                      { label: 'Open full-screen pass', onClick: () => setPreview(b.id) },
                      { label: 'Edit booking', edit: true, onClick: () => setEditingBooking(b) },
                      {
                        label: 'Delete booking',
                        danger: true,
                        edit: true,
                        onClick: () => {
                          if (confirm(`Delete “${b.title}”?`)) {
                            remove('bookings', b.id)
                            void deleteBookingImage(b.id)
                          }
                        },
                      },
                    ]}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 dark:border-stone-800 dark:bg-stone-950">
                  <button
                    type="button"
                    onClick={() => setPreview(b.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="break-all font-mono text-lg font-bold tracking-wider text-stone-900 dark:text-stone-100">
                      {b.code || 'No code'}
                    </p>
                    <p className="muted text-xs">
                      {b.hasImage ? 'Tap for full-screen screenshot & code' : 'Tap for full-screen code'}
                    </p>
                  </button>
                  {b.code && (
                    <button
                      type="button"
                      className="btn min-h-9 shrink-0 px-2.5 text-xs"
                      aria-label={`Copy code for ${b.title}`}
                      onClick={() => copyCode(b)}
                    >
                      <CopyIcon className="h-3.5 w-3.5" />
                      {copiedId === b.id ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>

                {b.note && <p className="muted line-clamp-2 text-xs">{b.note}</p>}
              </div>
            ))}
          </div>
        )
      ) : (
        <>
          <div className="card flex items-center gap-2 !p-3.5">
            <div className="min-w-0 flex-1">
              <Meter
                label="Packed"
                value={packedCount}
                max={packing.length}
                text={`${packedCount}/${packing.length}`}
              />
            </div>
            {!readOnly && <ActionMenu
              label="Packing list actions"
              title="Packing list"
              items={[
                {
                  label: 'Reset checklist',
                  danger: true,
                  disabled: packedCount === 0,
                  onClick: () => {
                    if (confirm('Untick everything in the packing list?')) {
                      save('packing', ...packing.map((p) => ({ id: p.id, packed: false })))
                    }
                  },
                },
              ]}
            />}
          </div>

          {trip && <PackingGrouping key={trip.id} />}

          {categories.length === 0 ? (
            <div className="card py-6 text-center">
              <p className="muted">No packing items yet.</p>
              {!readOnly && (
              <button type="button" className="btn btn-primary mt-3" onClick={() => setAddPackingOpen(true)}>
                <PlusIcon /> Add first item
              </button>
            )}
            </div>
          ) : (
            categories.map((c, index) => {
                const items = packing.filter((p) => p.category === c)
                const key = JSON.stringify([trip?.id ?? '', c])
                const isCollapsed = collapsed.includes(key)
                return (
              <div key={c} className="card min-w-0 !p-0">
                <button
                  type="button"
                  className={'flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-stone-600 hover:bg-stone-50 dark:text-stone-300 dark:hover:bg-stone-800 ' + (isCollapsed ? 'rounded-2xl ' : 'rounded-t-2xl border-b border-stone-200 dark:border-stone-800')}
                  aria-expanded={!isCollapsed}
                  aria-controls={'packing-group-' + index}
                  onClick={() => setCollapsed((cur) => cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key])}
                >
                  <span className="min-w-0 [overflow-wrap:anywhere]">{c || 'Uncategorized'}</span>
                  <span className="flex shrink-0 items-center gap-1.5 font-medium normal-case tracking-normal text-stone-500 dark:text-stone-400">
                    {items.filter((p) => p.packed).length}/{items.length} packed
                    <ChevronDownIcon className={'h-4 w-4 transition-transform ' + (isCollapsed ? '-rotate-90' : '')} />
                  </span>
                </button>
                <div id={'packing-group-' + index} hidden={isCollapsed} className="divide-y divide-stone-200 dark:divide-stone-800">
                  {packing
                    .filter((p) => p.category === c)
                    .map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2 px-4 py-2">
                        <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={p.packed}
                            onChange={() => save('packing', { id: p.id, packed: !p.packed })}
                            disabled={readOnly}
                            className="h-5 w-5 shrink-0 accent-rose-700"
                          />
                          <span className={`truncate text-sm ${p.packed ? 'line-through text-stone-400 dark:text-stone-500' : ''}`}>
                            {p.name}
                          </span>
                        </label>
                        <ActionMenu
                          label={`More actions for ${p.name}`}
                          title={p.name}
                          items={[
                            {
                              label: 'Delete item',
                              danger: true,
                              edit: true,
                              onClick: () => {
                                if (confirm(`Delete “${p.name}”?`)) remove('packing', p.id)
                              },
                            },
                          ]}
                        />
                      </div>
                    ))}
                </div>
              </div>
            )
            })
          )}
        </>
      )}

      {addBookingOpen && (
        <BookingSheet
          title="Add booking"
          submitLabel="Add booking"
          onClose={() => setAddBookingOpen(false)}
          shared={shared}
          onSave={async (f) => {
            const file = f.get('image') as File
            const id = uid()
            try { if (file && file.size) await saveBookingImage(id, file) } catch { return alert(shared ? 'Could not save the screenshot for sharing.' : 'Could not save the image on this device.') }
            save('bookings', {
              id,
              tripId: trip!.id,
              title: String(f.get('title')),
              code: String(f.get('code')),
              note: String(f.get('note')),
              hasImage: Boolean(file && file.size > 0),
            })
            setAddBookingOpen(false)
          }}
        />
      )}

      {editingBooking && (
        <BookingSheet
          title="Edit booking"
          submitLabel="Save changes"
          initial={editingBooking}
          shared={shared}
          onClose={() => setEditingBooking(null)}
          onSave={async (f) => {
            const file = f.get('image') as File
            let hasImage = editingBooking.hasImage
            if (file && file.size) {
              try { await saveBookingImage(editingBooking.id, file); hasImage = true }
              catch { return alert(shared ? 'Could not save the screenshot for sharing.' : 'Could not save the image on this device.') }
            }
            save('bookings', {
              id: editingBooking.id,
              title: String(f.get('title')),
              code: String(f.get('code')),
              note: String(f.get('note')),
              hasImage,
            })
            setEditingBooking(null)
          }}
        />
      )}

      {addPackingOpen && !readOnly && (
        <AddPackingSheet categories={categories} onClose={() => setAddPackingOpen(false)} />
      )}

      {preview && <BookingPreview id={preview} onClose={() => setPreview('')} />}
    </div>
  )
}

function AddPackingSheet({ categories, onClose }: { categories: string[]; onClose: () => void }) {
  const { trip, save, readOnly } = useApp()
  const [name, setName] = useState('')
  // null means use the instant local suggestion; a string is the user's own choice.
  const [chosen, setChosen] = useState<string | null>(null)
  const suggested = suggestPackingCategory(name)
  const category = chosen ?? (name.trim() ? suggested : '')
  const options = [...new Set([...categories.filter(Boolean), ...PACKING_CATEGORIES])]

  return (
    <Sheet
      title="Add packing item"
      onClose={onClose}
      footer={
        <button type="submit" form="add-packing-form" className="btn btn-primary w-full" disabled={readOnly || !name.trim()}>
          Add item
        </button>
      }
    >
      <form
        id="add-packing-form"
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!trip || readOnly || !name.trim()) return
          save('packing', {
            tripId: trip.id,
            name,
            category: (chosen ?? '').trim() || suggestPackingCategory(name),
            packed: false,
          })
          onClose()
        }}
      >
        <label className="grid gap-1 text-sm font-medium">
          Item
          <input className="field" name="name" placeholder="e.g. Power bank" required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="grid gap-1.5">
          <label className="grid gap-1 text-sm font-medium">
            Category
            <input
              className="field"
              name="category"
              list="packing-categories"
              placeholder="Suggested as you type"
              value={category}
              onChange={(e) => setChosen(e.target.value)}
            />
            <datalist id="packing-categories">
              {options.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          {name.trim() && (
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-stone-500 dark:text-stone-400" aria-live="polite">
              {chosen === null || !chosen.trim() ? (
                <span>Suggested: {suggested}. Works offline.</span>
              ) : (
                <>
                  <span>Your category</span>
                  <button type="button" className="min-h-8 text-rose-700 underline dark:text-rose-400" onClick={() => setChosen(null)}>
                    Use suggestion ({suggested})
                  </button>
                </>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 py-1" aria-label="Choose a category">
            {PACKING_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                className={'chip !px-2.5 !py-1 text-xs ' + (category === c ? 'chip-active' : '')}
                onClick={() => setChosen(c)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </form>
    </Sheet>
  )
}

function BookingSheet({
  title,
  submitLabel,
  initial,
  shared,
  onClose,
  onSave,
}: {
  title: string
  submitLabel: string
  initial?: Booking
  shared?: boolean
  onClose: () => void
  onSave: (f: FormData) => Promise<void>
}) {
  const hasDetails = Boolean(initial?.note || initial?.hasImage)
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <button type="submit" form="booking-form" className="btn btn-primary w-full">
          {submitLabel}
        </button>
      }
    >
      <form
        id="booking-form"
        className="grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault()
          await onSave(new FormData(e.currentTarget))
        }}
      >
        <label className="grid gap-1 text-sm font-medium">
          Title
          <input className="field" name="title" defaultValue={initial?.title ?? ''} placeholder="e.g. Flight NH802" required />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Confirmation code
          <input className="field font-mono" name="code" defaultValue={initial?.code ?? ''} placeholder="e.g. ABC123" />
        </label>
        <details open={hasDetails} className="rounded-xl border border-stone-200 p-3 dark:border-stone-800">
          <summary className="cursor-pointer text-sm font-medium text-stone-700 dark:text-stone-300">
            More details
          </summary>
          <div className="mt-3 grid gap-3">
            <label className="grid gap-1 text-sm font-medium">
              Note
              <textarea className="field min-h-20" name="note" defaultValue={initial?.note ?? ''} placeholder="Terminal, check-in time, seat…" />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              {shared ? 'QR / screenshot (shared with trip members)' : 'QR / screenshot (stays on this device)'}
              <input className="field text-sm" type="file" name="image" accept="image/*" />
            </label>
          </div>
        </details>
      </form>
    </Sheet>
  )
}
