// "What's next" logic for the Today screen and date-sorted Bookings wallet.
import type { Booking, Day, Stop, Trip } from './types'
import { fmtDate, isoDate } from './utils'

/** Google Maps directions URL (works in iOS Safari / Google Maps app and desktop). */
export const directionsUrl = (place: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place)}`

export type TripPhase = 'before' | 'during' | 'after'

export interface NextStopInfo {
  stop: Stop
  day: Day
  booking?: Booking
  /** Minutes until the stop starts, or null when the stop has no time. */
  minutesUntil: number | null
  countdown: string
  isToday: boolean
}

export interface TripNow {
  phase: TripPhase
  todayIso: string
  /** 1-based day number during the trip, or 0 outside. */
  dayNumber: number
  totalDays: number
  todayDay?: Day
  /** True during the trip when today has no upcoming stops left and there is a future stop. */
  betweenDays: boolean
  next?: NextStopInfo
  /** Remaining stops for today (excluding the highlighted next stop). */
  restOfToday: Stop[]
  /** All stops for today, in order. */
  todayStops: Stop[]
}

function parseLocalDate(iso: string): Date {
  return new Date(iso + 'T00:00:00')
}

function parseStopDateTime(dateIso: string, time: string): Date | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null
  const [h, m] = time.split(':').map(Number)
  const d = parseLocalDate(dateIso)
  d.setHours(h, m, 0, 0)
  return d
}

/** Human-friendly countdown label for a stop. */
export function formatCountdown(minutesUntil: number | null, dateIso: string, todayIso: string, time: string): string {
  if (dateIso === todayIso) {
    if (minutesUntil === null) return 'Today'
    if (minutesUntil <= 1) return 'Starting now'
    if (minutesUntil < 60) return `In ${minutesUntil}m`
    const h = Math.floor(minutesUntil / 60)
    const m = minutesUntil % 60
    return m > 0 ? `In ${h}h ${m}m` : `In ${h}h`
  }
  const dayDiff = Math.round((parseLocalDate(dateIso).getTime() - parseLocalDate(todayIso).getTime()) / 86400000)
  if (dayDiff === 1) return time ? `Tomorrow at ${time}` : 'Tomorrow'
  if (dayDiff > 1) return `In ${dayDiff} days · ${fmtDate(dateIso)}`
  return fmtDate(dateIso)
}

/** Compute the Today screen state for a given timestamp. */
export function computeTripNow(
  trip: Trip,
  days: Day[],
  stops: Stop[],
  bookings: Booking[],
  now = new Date(),
): TripNow {
  const todayIso = isoDate(now)
  const sortedDays = [...days].sort((a, b) => a.date.localeCompare(b.date))
  const totalDays = sortedDays.length
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  const phase: TripPhase =
    todayIso < trip.start ? 'before' : todayIso > trip.end ? 'after' : 'during'

  const todayIdx = sortedDays.findIndex((d) => d.date === todayIso)
  const todayDay = todayIdx >= 0 ? sortedDays[todayIdx] : undefined
  const dayNumber = todayIdx >= 0 ? todayIdx + 1 : 0

  const stopsByDay = (dayId: string) =>
    stops.filter((s) => s.dayId === dayId).sort((a, b) => a.order - b.order)

  const todayStops = todayDay ? stopsByDay(todayDay.id) : []

  // Find the next upcoming stop across all days.
  let next: NextStopInfo | undefined
  if (phase !== 'after') {
    for (const d of sortedDays) {
      if (d.date < todayIso) continue
      const dayStops = stopsByDay(d.id)
      for (const s of dayStops) {
        const isToday = d.date === todayIso
        if (isToday && s.time && s.time < nowHHMM) continue
        const dt = parseStopDateTime(d.date, s.time)
        const minutesUntil = dt ? Math.max(0, Math.round((dt.getTime() - now.getTime()) / 60000)) : null
        const booking = s.bookingId ? bookings.find((b) => b.id === s.bookingId) : undefined
        next = {
          stop: s,
          day: d,
          booking,
          minutesUntil,
          countdown: formatCountdown(minutesUntil, d.date, todayIso, s.time),
          isToday,
        }
        break
      }
      if (next) break
    }
  }

  const betweenDays = phase === 'during' && (!next || !next.isToday)
  const restOfToday = todayStops.filter((s) => {
    if (next && next.isToday && s.id === next.stop.id) return false
    if (s.time && s.time < nowHHMM) return false
    return true
  })

  return { phase, todayIso, dayNumber, totalDays, todayDay, betweenDays, next, restOfToday, todayStops }
}

export interface WalletBooking {
  booking: Booking
  /** Earliest linked stop date (YYYY-MM-DD), if any. */
  date?: string
  /** Earliest linked stop time (HH:MM), if any. */
  time?: string
  isToday: boolean
}

/** Sort bookings chronologically by linked stop date; today's bookings are flagged, undated come last. */
export function sortBookingsByDate(
  bookings: Booking[],
  days: Day[],
  stops: Stop[],
  todayIso: string,
): WalletBooking[] {
  const dayDate = new Map(days.map((d) => [d.id, d.date]))
  const earliest = new Map<string, { date: string; time: string }>()
  for (const s of stops) {
    if (!s.bookingId) continue
    const date = dayDate.get(s.dayId)
    if (!date) continue
    const cur = earliest.get(s.bookingId)
    const time = s.time || ''
    if (!cur || date < cur.date || (date === cur.date && time < cur.time)) {
      earliest.set(s.bookingId, { date, time })
    }
  }
  return bookings
    .map((booking) => {
      const e = earliest.get(booking.id)
      return {
        booking,
        date: e?.date,
        time: e?.time,
        isToday: e?.date === todayIso,
      }
    })
    .sort((a, b) => {
      if (a.date && b.date) {
        const cmp = a.date.localeCompare(b.date)
        if (cmp !== 0) return cmp
        return (a.time ?? '').localeCompare(b.time ?? '')
      }
      if (a.date) return -1
      if (b.date) return 1
      return a.booking.title.localeCompare(b.booking.title)
    })
}
