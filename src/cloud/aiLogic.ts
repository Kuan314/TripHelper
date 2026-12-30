// Pure logic for in-app Ask AI: model constant, prompt builders, response parsing, and error mapping.
// Kept free of Firebase SDK imports so it is fast to test and does not bloat the initial bundle.
import { updatePrompt } from '../aiPrompt'
import { parseTripText, type Issue } from '../tripFile'
import type { TripFile } from '../tripFileSchema'

/** Single constant for the free Gemini model used with Firebase AI Logic (GoogleAIBackend). */
export const AI_MODEL = 'gemini-3.5-flash-lite'

export type AiMode = 'change' | 'ask'

export function buildAskPrompt(mode: AiMode, tripJson: string, userRequest: string): string {
  const req = userRequest.trim()
  if (mode === 'change') {
    return updatePrompt(tripJson).replace(
      /<write what changed or what to add here[^>]*>/,
      req,
    )
  }
  return `You are a concise travel assistant for the TripHelper app. Answer the user's question using ONLY the trip JSON below.
- Be brief, direct, and easy to scan on a phone (short bullet points or 1-3 sentences).
- Include exact times, places, confirmation codes, and amounts when relevant.
- If the trip data does not contain the answer, say so plainly. Do not invent bookings or times.

CURRENT TRIP
${tripJson.trim()}

QUESTION
${req}
`
}

export type ParsedAiResult =
  | { ok: true; mode: 'ask'; answer: string }
  | { ok: true; mode: 'change'; file: TripFile; warnings: Issue[] }
  | { ok: false; errors: Issue[] }

export function parseAiResponse(mode: AiMode, rawText: string): ParsedAiResult {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return { ok: false, errors: [{ path: '', message: 'The AI returned an empty response. Try asking again.' }] }
  }
  if (mode === 'ask') {
    return { ok: true, mode: 'ask', answer: trimmed }
  }
  const parsed = parseTripText(trimmed)
  if (!parsed.ok) return { ok: false, errors: parsed.errors }
  if (parsed.trips.length !== 1) {
    return {
      ok: false,
      errors: [{ path: '', message: `Expected 1 updated trip, but the AI returned ${parsed.trips.length}.` }],
    }
  }
  return { ok: true, mode: 'change', file: parsed.trips[0].file, warnings: parsed.trips[0].warnings }
}

/** Map Firebase AI / network / App Check errors to plain-language messages. */
export function friendlyAiError(err: unknown, online = typeof navigator === 'undefined' ? true : navigator.onLine): string {
  if (!online) return 'You are offline. Reconnect to use Ask AI.'
  const msg = err instanceof Error ? err.message : String(err ?? '')
  const code = (err as { code?: string })?.code ?? ''
  const combined = `${code} ${msg}`.toLowerCase()

  if (combined.includes('network') || combined.includes('failed to fetch') || combined.includes('offline')) {
    return 'Could not reach the AI service. Check your connection and try again.'
  }
  if (
    combined.includes('429') ||
    combined.includes('quota') ||
    combined.includes('resource-exhausted') ||
    combined.includes('resource_exhausted') ||
    combined.includes('rate limit') ||
    combined.includes('too many requests')
  ) {
    return 'Free AI limit reached, try again later.'
  }
  if (combined.includes('app-check') || combined.includes('appcheck') || combined.includes('recaptcha')) {
    return 'App verification failed. Reload the page and try again.'
  }
  if (combined.includes('unauthenticated') || combined.includes('401')) {
    return 'Please sign in with Google to use Ask AI.'
  }
  if (combined.includes('403') || combined.includes('permission')) {
    return 'AI access was denied. Try signing out and back in, or use the copy-paste fallback.'
  }
  return 'Ask AI failed. Try again, or use the copy-paste fallback in More → Share and backup.'
}
