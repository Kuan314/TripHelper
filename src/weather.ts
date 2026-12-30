// Free automatic weather using Open-Meteo (no API key required).
import { useEffect, useState } from 'react'
import type { Day, Stop, Trip } from './types'
import { today } from './utils'

export interface DayForecast {
  date: string
  maxTemp: number
  minTemp: number
  precipProb: number
  code: number
  place: string
}

export interface WeatherInfo {
  label: string
  icon: string
}

/** Map Open-Meteo WMO weather codes to short human labels and icons. */
export function weatherLabel(code: number): WeatherInfo {
  if (code === 0) return { label: 'Clear', icon: '☀️' }
  if (code === 1) return { label: 'Mainly clear', icon: '🌤️' }
  if (code === 2) return { label: 'Partly cloudy', icon: '⛅' }
  if (code === 3) return { label: 'Overcast', icon: '☁️' }
  if (code === 45 || code === 48) return { label: 'Fog', icon: '🌫️' }
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: '🌦️' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', icon: '🌧️' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Snow', icon: '❄️' }
  if (code >= 95 && code <= 99) return { label: 'Thunderstorm', icon: '⛈️' }
  return { label: 'Cloudy', icon: '☁️' }
}

/** Open-Meteo free forecast covers 16 days from today (days 0..15). */
export function isForecastable(dateIso: string, todayIso = today()): boolean {
  const diff = Math.round((new Date(dateIso + 'T00:00:00').getTime() - new Date(todayIso + 'T00:00:00').getTime()) / 86400000)
  return diff >= 0 && diff <= 15
}

export const needsRainHint = (precipProb: number | undefined): boolean =>
  typeof precipProb === 'number' && precipProb >= 60

/** Pick a place name to geocode for a day, falling back to the trip name. */
export function guessDayPlace(day: Day, stops: Stop[], trip: Trip): string {
  const dayStops = stops.filter((s) => s.dayId === day.id).sort((a, b) => a.order - b.order)
  for (const s of dayStops) {
    const p = s.place.trim()
    if (p) {
      // Take the city/area part if comma-separated (e.g. "Asakusa, Tokyo" -> "Tokyo", or keep full if short).
      const parts = p.split(',').map((x) => x.trim()).filter(Boolean)
      return parts.length >= 2 ? parts[parts.length - 1] : p
    }
  }
  // Clean common trip-name suffixes like "Tokyo 5-Day Escape" -> "Tokyo"
  const cleaned = trip.name.replace(/\b\d+[- ]?days?\b.*/i, '').replace(/\b(trip|escape|vacation|holiday|itinerary)\b/gi, '').trim()
  return cleaned || trip.name.trim()
}

export function parseForecastResponse(json: unknown, place: string): Record<string, DayForecast> {
  const daily = (json as { daily?: Record<string, unknown[]> })?.daily
  if (!daily || !Array.isArray(daily.time)) return {}
  const times = daily.time as string[]
  const maxes = (daily.temperature_2m_max ?? []) as number[]
  const mins = (daily.temperature_2m_min ?? []) as number[]
  const probs = (daily.precipitation_probability_max ?? []) as number[]
  const codes = (daily.weather_code ?? []) as number[]
  const out: Record<string, DayForecast> = {}
  for (let i = 0; i < times.length; i++) {
    const date = String(times[i])
    if (typeof maxes[i] !== 'number' || typeof mins[i] !== 'number') continue
    out[date] = {
      date,
      maxTemp: Math.round(maxes[i]),
      minTemp: Math.round(mins[i]),
      precipProb: typeof probs[i] === 'number' ? Math.round(probs[i]) : 0,
      code: typeof codes[i] === 'number' ? codes[i] : 3,
      place,
    }
  }
  return out
}

const GEO_CACHE_KEY = 'th.weather.geo'
const FC_CACHE_KEY = 'th.weather.fc'
const FC_TTL_MS = 3 * 3600_000 // refresh at most every 3 hours

interface GeoEntry { lat: number; lon: number; name: string; at: number }
interface FcEntry { fetchedAt: number; days: Record<string, DayForecast> }

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch { return fallback }
}

function writeJson(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* ignore */ }
}

async function geocodePlace(place: string): Promise<GeoEntry | null> {
  const key = place.toLowerCase().trim()
  if (!key) return null
  const cache = readJson<Record<string, GeoEntry | null>>(GEO_CACHE_KEY, {})
  if (key in cache) return cache[key]
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&format=json`)
  if (!res.ok) return null
  const json = (await res.json()) as { results?: { latitude: number; longitude: number; name: string }[] }
  const hit = json.results?.[0]
  const entry: GeoEntry | null = hit ? { lat: hit.latitude, lon: hit.longitude, name: hit.name, at: Date.now() } : null
  cache[key] = entry
  writeJson(GEO_CACHE_KEY, cache)
  return entry
}

async function fetchForecastForPlace(place: string): Promise<Record<string, DayForecast>> {
  const key = place.toLowerCase().trim()
  if (!key) return {}
  const cache = readJson<Record<string, FcEntry>>(FC_CACHE_KEY, {})
  const hit = cache[key]
  if (hit && Date.now() - hit.fetchedAt < FC_TTL_MS) return hit.days
  if (!navigator.onLine) return hit?.days ?? {}
  const geo = await geocodePlace(place)
  if (!geo) return hit?.days ?? {}
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=16`
  const res = await fetch(url)
  if (!res.ok) return hit?.days ?? {}
  const days = parseForecastResponse(await res.json(), geo.name)
  cache[key] = { fetchedAt: Date.now(), days }
  writeJson(FC_CACHE_KEY, cache)
  return days
}

/**
 * Fetch and cache Open-Meteo daily forecasts for forecastable days of the current trip.
 * Fails silently offline and returns any cached results.
 */
export function useTripWeather(trip: Trip | undefined, days: Day[], stops: Stop[]) {
  const [byDate, setByDate] = useState<Record<string, DayForecast>>({})
  const todayIso = today()

  // Compute a stable signature of (date -> place) for forecastable days.
  const targets = trip
    ? days
        .filter((d) => isForecastable(d.date, todayIso))
        .map((d) => ({ date: d.date, place: guessDayPlace(d, stops, trip) }))
        .filter((x) => x.place)
    : []
  const sig = targets.map((x) => `${x.date}:${x.place}`).join('|')

  useEffect(() => {
    if (!sig) { setByDate({}); return }
    let cancelled = false
    const places = [...new Set(targets.map((x) => x.place))]
    Promise.all(places.map(async (p) => [p, await fetchForecastForPlace(p).catch((): Record<string, DayForecast> => ({}))] as const))
      .then((results) => {
        if (cancelled) return
        const map = new Map(results)
        const next: Record<string, DayForecast> = {}
        for (const t of targets) {
          const fc = map.get(t.place)?.[t.date]
          if (fc) next[t.date] = fc
        }
        setByDate(next)
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [sig])

  return byDate
}
