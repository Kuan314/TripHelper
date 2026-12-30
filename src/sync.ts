import { COLLS, type Base, type Coll, type Data } from './types'
import { migrateData } from './migrate'

export interface Diff { added: number; updated: number; deleted: number }

/** Per-record last-write-wins. Deletions are tombstones, so they merge like any edit. */
export function merge(local: Data, incoming: Data): { data: Data; diff: Diff } {
  const diff: Diff = { added: 0, updated: 0, deleted: 0 }
  const data = { version: 1 } as Data
  for (const c of COLLS) {
    const map = new Map<string, Base>((local[c] as Base[]).map((x) => [x.id, x]))
    for (const x of incoming[c] as Base[]) {
      const old = map.get(x.id)
      if (old && old.updatedAt >= x.updatedAt) continue
      map.set(x.id, x)
      if (x.deletedAt) { if (old && !old.deletedAt) diff.deleted++ }
      else if (old) diff.updated++
      else diff.added++
    }
    ;(data as unknown as Record<Coll, Base[]>)[c] = [...map.values()]
  }
  return { data, diff }
}

export function parseFile(text: string): Data {
  return migrateData(JSON.parse(text))
}

/* Optional direct Google Drive sync (drive.file scope). */
type TokenResponse = { access_token?: string; error?: string }
declare global {
  interface Window {
    google?: { accounts: { oauth2: { initTokenClient(o: {
      client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback: () => void
    }): { requestAccessToken(): void } } } }
  }
}
const FILE = 'triphelper-sync.json'

async function token(clientId: string): Promise<string> {
  if (!window.google) await new Promise<void>((ok, fail) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.onload = () => ok()
    s.onerror = () => { s.remove(); fail(new Error('Could not load Google sign-in (offline?)')) }
    document.head.append(s)
  })
  return new Promise((ok, fail) => window.google!.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: 'https://www.googleapis.com/auth/drive.file',
    callback: (r) => (r.access_token ? ok(r.access_token) : fail(new Error(r.error ?? 'Sign-in failed'))),
    error_callback: () => fail(new Error('Sign-in was closed or blocked')),
  }).requestAccessToken())
}

export async function driveSync(clientId: string, mode: 'push' | 'pull' | 'merge', local: Data) {
  const auth = { Authorization: `Bearer ${await token(clientId)}` }
  const call = async (url: string, init: RequestInit = {}) => {
    const res = await fetch(url, { ...init, headers: { ...auth, ...init.headers } })
    if (!res.ok) throw new Error(`Drive error ${res.status}`)
    return res
  }
  const q = encodeURIComponent(`name='${FILE}' and trashed=false`)
  const found = await (await call(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc`)).json()
  let id: string | undefined = found.files?.[0]?.id
  if (mode === 'pull' && !id) throw new Error('No sync file in Drive yet. Push first.')
  const remote = mode !== 'push' && id
    ? parseFile(await (await call(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).text())
    : undefined
  if (mode === 'pull') return remote!
  const out = remote ? merge(local, remote).data : local
  if (!id) id = (await (await call('https://www.googleapis.com/drive/v3/files', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FILE }),
  })).json()).id
  await call(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(out),
  })
  return out
}
