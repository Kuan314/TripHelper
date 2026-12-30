import { useEffect, useState } from 'react'
import { useApp } from '../store'
import { ROLE_LABEL, inviteLink, type Invite, type InviteRole, type Member } from '../cloud/model'
import { SegmentedControl, Sheet } from '../ui'

const baseUrl = () => location.origin + location.pathname

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}

function GoogleButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button type="button" className="btn w-full" disabled={busy} onClick={onClick}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3a7.2 7.2 0 0 1-10.7-3.8H1.3v3.1A12 12 0 0 0 12 24z" />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1A7.2 7.2 0 0 1 12 4.8z" />
      </svg>
      {busy ? 'Signing in…' : 'Sign in with Google'}
    </button>
  )
}

export default function SharingPanel() {
  const app = useApp()
  const { cloud, trip, tripRole } = app
  const [status, setStatus] = useState('')
  const [inviteRole, setInviteRole] = useState<InviteRole>('editor')
  const [members, setMembers] = useState<Member[]>([])
  const [invites, setInvites] = useState<Invite[]>([])
  const [link, setLink] = useState('')
  const [working, setWorking] = useState(false)

  const user = cloud.user
  const cloudTrip = trip && cloud.isCloud(trip.id) ? trip : undefined
  const isOwner = tripRole === 'owner'
  const tripId = cloudTrip?.id

  useEffect(() => {
    setLink('')
    setMembers([])
    setInvites([])
    const api = cloud.api()
    if (!tripId || !api || !user) return
    const stops = [api.watchMembers(tripId, setMembers, () => setMembers([]))]
    if (isOwner) stops.push(api.watchInvites(tripId, setInvites, () => setInvites([])))
    return () => stops.forEach((s) => s())
  }, [tripId, isOwner, user, cloud.loaded])

  const run = async (fn: () => Promise<void>, fail: string) => {
    setWorking(true)
    setStatus('')
    try { await fn() } catch (e) {
      setStatus(e instanceof Error && /permission/i.test(e.message) ? `${fail} You may not have permission, or sharing is not set up yet.` : fail)
    } finally { setWorking(false) }
  }

  const localTrips = app.trips.filter((t) => !cloud.isCloud(t.id))

  return (
    <section className="card grid gap-3" aria-label="Shared trips">
      <h2 className="text-base font-semibold">Shared trips</h2>

      {!user ? (
        <>
          <p className="muted">
            Sign in to keep trips in your account and share them with others, who can view or edit them live.
            Without signing in, trips stay on this device as before.
          </p>
          <GoogleButton busy={cloud.busy} onClick={() => { cloud.enable(); void cloud.signIn() }} />
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              {user.photo && <img src={user.photo} alt="" className="h-8 w-8 shrink-0 rounded-full" referrerPolicy="no-referrer" />}
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{user.name || 'Signed in'}</p>
                <p className="muted truncate text-xs">{user.email}</p>
              </div>
            </div>
            <button type="button" className="btn shrink-0" onClick={() => void cloud.signOut()}>Sign out</button>
          </div>

          {trip && !cloudTrip && (
            <div className="grid gap-2 border-t border-stone-200 pt-3 dark:border-stone-800">
              <p className="text-sm">
                <span className="font-medium">“{trip.name}”</span> is saved on this device only.
              </p>
              <button
                type="button"
                className="btn btn-primary w-full"
                disabled={working}
                onClick={() => run(async () => {
                  await app.uploadTrip(trip.id)
                  setStatus('Trip moved to your account. You can now invite others.')
                }, 'Could not move this trip to your account.')}
              >
                Move to my account to share
              </button>
            </div>
          )}

          {cloudTrip && (
            <div className="grid gap-3 border-t border-stone-200 pt-3 dark:border-stone-800">
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-medium">“{cloudTrip.name}”</p>
                <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                  {tripRole !== 'local' ? ROLE_LABEL[tripRole] : ''}
                </span>
              </div>

              {members.length > 0 && (
                <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                  {[...members].sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : a.joinedAt - b.joinedAt)).map((m) => (
                    <div key={m.uid} className="flex items-center gap-2 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{m.name || m.email || 'Member'}{m.uid === user.uid ? ' (you)' : ''}</p>
                        {m.email && <p className="muted truncate text-xs">{m.email}</p>}
                      </div>
                      {isOwner && m.role !== 'owner' ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <select
                            aria-label={`Role for ${m.name || m.email}`}
                            className="field w-28 py-1.5 text-sm"
                            value={m.role}
                            onChange={(e) => run(async () => { await cloud.api()!.setMemberRole(tripId!, m.uid, e.target.value as InviteRole) }, 'Could not change the role.')}
                          >
                            <option value="editor">Can edit</option>
                            <option value="viewer">View only</option>
                          </select>
                          <button
                            type="button"
                            className="btn-ghost text-sm text-red-600 dark:text-red-400"
                            aria-label={`Remove ${m.name || m.email}`}
                            onClick={() => {
                              if (confirm(`Remove ${m.name || m.email} from this trip?`)) {
                                void run(async () => { await cloud.api()!.removeMember(tripId!, m.uid) }, 'Could not remove this person.')
                              }
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <span className="muted shrink-0 text-xs">{ROLE_LABEL[m.role]}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {isOwner && (
                <div className="grid gap-2">
                  <p className="muted text-xs font-medium uppercase tracking-wide">Invite link</p>
                  <SegmentedControl
                    label="Invite role"
                    compact
                    value={inviteRole}
                    onChange={setInviteRole}
                    options={[
                      { value: 'editor', label: 'Can edit' },
                      { value: 'viewer', label: 'View only' },
                    ]}
                  />
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    disabled={working}
                    onClick={() => run(async () => {
                      const token = await cloud.api()!.createInvite(user, tripId!, inviteRole)
                      const url = inviteLink(baseUrl(), { tripId: tripId!, token })
                      setLink(url)
                      const copied = await copyText(url)
                      if (navigator.share) {
                        try { await navigator.share({ title: cloudTrip.name, url }) } catch { /* cancelled */ }
                      }
                      setStatus(copied ? 'Invite link copied.' : 'Invite link created.')
                    }, 'Could not create an invite link.')}
                  >
                    Create invite link
                  </button>
                  {link && <input className="field text-xs" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />}

                  {invites.filter((i) => !i.revoked).length > 0 && (
                    <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                      {invites.filter((i) => !i.revoked).sort((a, b) => b.createdAt - a.createdAt).map((i) => (
                        <div key={i.token} className="flex items-center gap-2 px-3 py-1.5">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm">{i.role === 'editor' ? 'Can edit' : 'View only'} link</p>
                            <p className="muted text-xs">{new Date(i.createdAt).toLocaleDateString()}</p>
                          </div>
                          <button
                            type="button"
                            className="btn min-h-9 px-2.5 text-xs"
                            onClick={() => run(async () => {
                              const url = inviteLink(baseUrl(), { tripId: tripId!, token: i.token })
                              setLink(url)
                              setStatus((await copyText(url)) ? 'Invite link copied.' : 'Invite link shown below.')
                            }, 'Could not copy.')}
                          >
                            Copy
                          </button>
                          <button
                            type="button"
                            className="btn-ghost text-sm text-red-600 dark:text-red-400"
                            onClick={() => {
                              if (confirm('Revoke this link? People who already joined keep their access.')) {
                                void run(async () => { await cloud.api()!.revokeInvite(tripId!, i.token) }, 'Could not revoke the link.')
                              }
                            }}
                          >
                            Revoke
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!isOwner && (
                <button
                  type="button"
                  className="btn btn-danger w-full"
                  onClick={() => {
                    if (confirm(`Leave “${cloudTrip.name}”? You will need a new invite link to rejoin.`)) {
                      void run(async () => { await cloud.api()!.leaveTrip(user, tripId!) }, 'Could not leave the trip.')
                    }
                  }}
                >
                  Leave this trip
                </button>
              )}
            </div>
          )}

          {localTrips.length > 0 && (
            <p className="muted text-xs">
              {localTrips.length} trip{localTrips.length > 1 ? 's' : ''} on this device {localTrips.length > 1 ? 'are' : 'is'} not in your account. Switch to a trip to move it.
            </p>
          )}
        </>
      )}

      {(status || cloud.error) && <p role="status" className="text-sm font-medium">{status || cloud.error}</p>}
    </section>
  )
}

export function InviteDialog() {
  const { cloud, setTripId } = useApp()
  const p = cloud.pending
  const [joining, setJoining] = useState(false)
  const [err, setErr] = useState('')
  if (!p) return null

  const close = () => { setErr(''); cloud.clearPending() }
  const join = async () => {
    if (!cloud.user || !p.role) return
    setJoining(true)
    try {
      await cloud.api()!.joinTrip(cloud.user, p.ref, p.role)
      setTripId(p.ref.tripId)
      close()
    } catch (e) {
      setErr(e instanceof Error && /permission/i.test(e.message) ? 'This invite link is no longer valid.' : 'Could not join the trip. Try again.')
    } finally { setJoining(false) }
  }

  let body: React.ReactNode
  let footer: React.ReactNode
  if (!cloud.ready) {
    body = <p className="muted">Loading…</p>
  } else if (!cloud.user) {
    body = <p>Sign in with Google to join this shared trip.</p>
    footer = <GoogleButton busy={cloud.busy} onClick={() => void cloud.signIn()} />
  } else if (p.status === 'loading') {
    body = <p className="muted">Checking invite…</p>
  } else if (p.alreadyMember) {
    body = <p>You already have access to {p.tripName ? `“${p.tripName}”` : 'this trip'}.</p>
    footer = <button type="button" className="btn btn-primary w-full" onClick={() => { setTripId(p.ref.tripId); close() }}>Open trip</button>
  } else if (p.status === 'ready' && p.role) {
    body = (
      <p>
        You are invited to {p.tripName ? <span className="font-semibold">“{p.tripName}”</span> : 'a trip'} as{' '}
        <span className="font-semibold">{p.role === 'editor' ? 'an editor (can edit)' : 'a viewer (view only)'}</span>.
      </p>
    )
    footer = <button type="button" className="btn btn-primary w-full" disabled={joining} onClick={() => void join()}>{joining ? 'Joining…' : 'Join trip'}</button>
  } else if (p.status === 'revoked') {
    body = <p>This invite link was revoked. Ask the trip owner for a new link.</p>
  } else if (p.status === 'missing') {
    body = <p>This invite link is not valid. Ask the trip owner for a new link.</p>
  } else {
    body = <p>Could not check this invite. Check your connection and open the link again.</p>
  }

  return (
    <Sheet title="Shared trip invite" onClose={close} footer={footer}>
      <div className="grid gap-2">
        {body}
        {err && <p role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">{err}</p>}
      </div>
    </Sheet>
  )
}
