import { useState } from 'react'
import { seed } from '../seed'
import { useApp, useStored } from '../store'
import { driveSync, merge, parseFile, toXml } from '../sync'
import type { Data } from '../types'
import { Modal, onForm } from '../ui'
import { today } from '../utils'

function download(name: string, body: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function Settings() {
  const { data, setData, trip, of, save, remove } = useApp()
  const [clientId, setClientId] = useStored('th.clientId', () => '')
  const [pending, setPending] = useState<Data>()
  const [status, setStatus] = useState('')
  const diff = pending && merge(data, pending).diff

  async function drive(mode: 'push' | 'pull' | 'merge') {
    setStatus('Working…')
    try {
      const result = await driveSync(clientId.trim(), mode, data)
      if (mode === 'pull') setPending(result)
      else setData((d) => merge(d, result).data)
      setStatus('Done.')
    } catch (e) { setStatus(e instanceof Error ? e.message : 'Sync failed') }
  }
  return (
    <div className="grid gap-3">
      {trip && (
        <div className="card grid gap-2">
          <p className="font-semibold">Budgets ({trip.home})</p>
          {([['budget', 'Trip'], ['dailyCap', 'Daily cap'], ['shoppingBudget', 'Shopping']] as const).map(([k, label]) => (
            <label key={k} className="muted">{label}
              <input key={trip.id + trip[k]} className="field" type="number" min="0" defaultValue={trip[k]} onBlur={(e) => +e.target.value !== trip[k] && save('trips', { id: trip.id, [k]: +e.target.value })} />
            </label>
          ))}
          <p className="font-semibold">Travellers</p>
          {of('travellers').map((p) => (
            <div key={p.id} className="flex justify-between">
              <span>{p.name}</span>
              <button className="muted underline" onClick={() => {
                if (of('expenses').some((e) => e.paidBy === p.id || p.id in e.shares)) return alert('This person is in an expense. Delete those expenses first.')
                remove('travellers', p.id)
              }}>Remove</button>
            </div>
          ))}
          <form className="flex gap-2" onSubmit={(e) => { const f = e.currentTarget; onForm((v) => { save('travellers', { tripId: trip.id, name: v.name }); f.reset() })(e) }}>
            <input className="field" name="name" placeholder="Name" required /><button className="btn">Add</button>
          </form>
          <button className="btn" onClick={() => confirm(`Delete the trip “${trip.name}”?`) && remove('trips', trip.id)}>Delete this trip</button>
        </div>
      )}
      <div className="card grid gap-2">
        <p className="font-semibold">File sync</p>
        <p className="muted">Export to a shared Drive folder, then import on the other phone. The newest edit of each record wins. Booking screenshots are not included.</p>
        <button className="btn" onClick={() => download(`triphelper-${today()}.json`, JSON.stringify(data, null, 2), 'application/json')}>Export .json</button>
        <button className="btn" onClick={() => download(`triphelper-${today()}.xml`, toXml(data), 'application/xml')}>Export .xml</button>
        <label className="muted">Import & Merge
          <input className="field" type="file" accept=".json,.xml" onChange={async (e) => {
            const input = e.target
            const file = input.files?.[0]
            if (!file) return
            try { setPending(parseFile(await file.text())); setStatus('') } catch (err) { setStatus(err instanceof Error ? err.message : 'Bad file') }
            input.value = ''
          }} />
        </label>
      </div>
      <div className="card grid gap-2">
        <p className="font-semibold">Direct Google Drive sync (optional)</p>
        <input className="field" placeholder="OAuth 2.0 Web Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
        <div className="grid grid-cols-3 gap-2">
          {(['push', 'pull', 'merge'] as const).map((m) => <button key={m} className="btn capitalize" disabled={!clientId.trim()} onClick={() => drive(m)}>{m === 'merge' ? 'Two-way' : m}</button>)}
        </div>
        <p className="muted">Push overwrites the Drive file with this device’s data.</p>
      </div>
      {status && <p role="status" className="card">{status}</p>}
      <button className="btn" onClick={() => {
        if (!confirm('Restore the Tokyo demo trip? Your other trips are kept.')) return
        const s = seed()
        for (const [c, list] of Object.entries(s)) if (Array.isArray(list)) save(c as 'trips', ...list.map((r) => ({ ...r, deletedAt: undefined })))
      }}>Reset demo trip</button>
      {pending && diff && (
        <Modal title="Review changes" onClose={() => setPending(undefined)}>
          <p>{diff.added} added · {diff.updated} updated · {diff.deleted} deleted</p>
          <button className="btn btn-primary mt-3 w-full" onClick={() => { setData((d) => merge(d, pending).data); setPending(undefined); setStatus('Merged.') }}>Apply merge</button>
        </Modal>
      )}
    </div>
  )
}
