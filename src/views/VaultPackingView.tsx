import { useState } from 'react'
import { deleteImage, putImage } from '../imageStore'
import { useApp } from '../store'
import { BookingPreview, onForm } from '../ui'
import { uid } from '../utils'

export default function VaultPacking() {
  const { trip, of, save, remove } = useApp()
  const [tab, setTab] = useState<'Vault' | 'Packing'>('Vault')
  const [preview, setPreview] = useState('')
  const packing = of('packing')
  const categories = [...new Set(packing.map((p) => p.category))].sort()
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        {(['Vault', 'Packing'] as const).map((t) => <button key={t} className={`btn ${tab === t ? 'btn-primary' : ''}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === 'Vault' ? (
        <>
          {of('bookings').map((b) => (
            <div key={b.id} className="card">
              <p className="font-semibold">{b.title}</p>
              <p className="font-mono">{b.code}</p>
              <div className="mt-2 flex gap-2">
                <button className="btn" onClick={() => navigator.clipboard.writeText(b.code)}>Copy</button>
                <button className="btn" onClick={() => setPreview(b.id)}>View</button>
                <button className="btn" onClick={() => { if (confirm(`Delete “${b.title}”?`)) { remove('bookings', b.id); void deleteImage(b.id) } }}>Delete</button>
              </div>
            </div>
          ))}
          <form className="card grid gap-2" onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            const f = new FormData(form)
            const file = f.get('image') as File
            const id = uid()
            try { if (file.size) await putImage(id, file) } catch { return alert('Could not save the image on this device.') }
            save('bookings', { id, tripId: trip!.id, title: String(f.get('title')), code: String(f.get('code')), note: String(f.get('note')), hasImage: file.size > 0 })
            form.reset()
          }}>
            <p className="font-semibold">Add booking</p>
            <input className="field" name="title" placeholder="Title" required />
            <input className="field" name="code" placeholder="Confirmation code" />
            <input className="field" name="note" placeholder="Note" />
            <label className="muted">QR / screenshot (stays on this device)<input className="field" type="file" name="image" accept="image/*" /></label>
            <button className="btn btn-primary">Add</button>
          </form>
        </>
      ) : (
        <>
          <button className="btn" onClick={() => confirm('Untick everything?') && save('packing', ...packing.map((p) => ({ id: p.id, packed: false })))}>Reset checklist</button>
          {categories.map((c) => (
            <div key={c} className="card">
              <p className="font-semibold">{c}</p>
              {packing.filter((p) => p.category === c).map((p) => (
                <div key={p.id} className="flex justify-between py-1">
                  <label className="flex gap-2"><input type="checkbox" checked={p.packed} onChange={() => save('packing', { id: p.id, packed: !p.packed })} />{p.name}</label>
                  <button className="muted" aria-label={`Delete ${p.name}`} onClick={() => remove('packing', p.id)}>✕</button>
                </div>
              ))}
            </div>
          ))}
          <form className="flex gap-2" onSubmit={(e) => {
            const form = e.currentTarget
            onForm((v) => { save('packing', { tripId: trip!.id, name: v.name, category: v.category || 'Other', packed: false }); form.reset() })(e)
          }}>
            <input className="field" name="name" placeholder="Item" required />
            <input className="field" name="category" placeholder="Category" />
            <button className="btn btn-primary">Add</button>
          </form>
        </>
      )}
      {preview && <BookingPreview id={preview} onClose={() => setPreview('')} />}
    </div>
  )
}
