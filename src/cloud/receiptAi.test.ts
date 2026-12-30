import { describe, expect, it, vi } from 'vitest'

const generateContent = vi.hoisted(() => vi.fn())
const getGenerativeModel = vi.hoisted(() => vi.fn(() => ({ generateContent })))
vi.mock('firebase/ai', () => ({ getAI: vi.fn(), getGenerativeModel, GoogleAIBackend: class {} }))
vi.mock('firebase/app-check', () => ({ initializeAppCheck: vi.fn(() => ({})), ReCaptchaEnterpriseProvider: class {} }))
vi.mock('./firebase', () => ({ getFirebase: () => ({ app: {} }), RECAPTCHA_SITE_KEY: 'test' }))

import { scanReceipt } from './ai'
import { AI_MODEL } from './aiLogic'

describe('scanReceipt', () => {
  const trip = { start: '2027-01-01', end: '2027-01-05', home: 'MYR', currencies: ['THB'] }
  it('sends the compressed image with the receipt prompt to the existing model', async () => {
    generateContent.mockResolvedValueOnce({ response: { text: () => JSON.stringify({ merchant: 'Cafe', date: '2027-01-02', total: 80, currency: 'THB', lineItems: [] }) } })
    const r = await scanReceipt({ mime: 'image/webp', data: 'AAAA' }, trip)
    expect(getGenerativeModel).toHaveBeenCalledWith(undefined, { model: AI_MODEL, generationConfig: { responseMimeType: 'application/json' } })
    const [parts] = generateContent.mock.calls[0]
    expect(parts[0]).toEqual({ type: 'inlineData', inlineData: { mimeType: 'image/webp', data: 'AAAA' } })
    expect(parts[1]).toContain('local currency: THB')
    expect(r.ok && r.receipt.total).toBe(80)
  })
  it('returns an error for an unreadable response and propagates service errors', async () => {
    generateContent.mockResolvedValueOnce({ response: { text: () => 'oops' } })
    expect((await scanReceipt({ mime: 'image/jpeg', data: 'AAAA' }, trip)).ok).toBe(false)
    generateContent.mockRejectedValueOnce(new Error('429'))
    await expect(scanReceipt({ mime: 'image/jpeg', data: 'AAAA' }, trip)).rejects.toThrow('429')
  })
})
