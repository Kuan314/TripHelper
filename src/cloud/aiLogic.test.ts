import { describe, expect, it } from 'vitest'
import { seed } from '../seed'
import { exportTripFile } from '../tripFile'
import { AI_MODEL, buildAskPrompt, friendlyAiError, parseAiResponse } from './aiLogic'

const data = seed()
const tripId = data.trips[0].id
const sampleJson = JSON.stringify(exportTripFile(data, tripId)!, null, 2)

describe('aiLogic', () => {
  it('uses a single constant for the free Gemini flash model', () => {
    expect(AI_MODEL).toBe('gemini-3.5-flash-lite')
  })

  it('builds prompts for change and ask modes', () => {
    const change = buildAskPrompt('change', sampleJson, 'Move flight to 10:00')
    expect(change).toContain('Move flight to 10:00')
    expect(change).toContain('Tokyo 5-Day Escape')
    const ask = buildAskPrompt('ask', sampleJson, 'What is my hotel code?')
    expect(ask).toContain('What is my hotel code?')
    expect(ask).toContain('DEMO-HOTEL')
  })

  it('parses ask-mode plain text answers', () => {
    const r = parseAiResponse('ask', 'Your hotel code is DEMO-HOTEL.')
    expect(r).toEqual({ ok: true, mode: 'ask', answer: 'Your hotel code is DEMO-HOTEL.' })
  })

  it('parses change-mode JSON (including code fences)', () => {
    const r = parseAiResponse('change', '```json\n' + sampleJson + '\n```')
    expect(r.ok).toBe(true)
    if (r.ok && r.mode === 'change') {
      expect(r.file.trip.name).toBe('Tokyo 5-Day Escape')
    }
  })

  it('returns field errors on invalid JSON in change mode', () => {
    const r = parseAiResponse('change', '{ "schemaVersion": 2, "trip": {} }')
    expect(r.ok).toBe(false)
  })

  it('maps quota, offline, and App Check errors to friendly messages', () => {
    expect(friendlyAiError(new Error('anything'), false)).toContain('offline')
    expect(friendlyAiError(new Error('429 RESOURCE_EXHAUSTED'), true)).toBe('Free AI limit reached, try again later.')
    expect(friendlyAiError({ code: 'appCheck/fetch-status-error', message: 'App Check failed' }, true)).toContain('verification')
    expect(friendlyAiError(new Error('unauthenticated'), true)).toContain('sign in')
  })
})
