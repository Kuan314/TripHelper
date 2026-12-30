import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  applyCategoryPatches, packingPrompt, parsePackingResponse, planPackingApply, planPackingUndo,
  readPackingUndo, suggestPackingCategory, writePackingUndo, type PackingChange,
} from './packing'
import type { PackItem } from './types'

const generateContent = vi.hoisted(() => vi.fn())
vi.mock('firebase/ai', () => ({
  getAI: () => ({}),
  GoogleAIBackend: class {},
  getGenerativeModel: () => ({ generateContent }),
}))
vi.mock('firebase/app-check', () => ({
  initializeAppCheck: () => ({}),
  ReCaptchaEnterpriseProvider: class {},
}))
vi.mock('./cloud/firebase', () => ({ getFirebase: () => ({ app: {} }), RECAPTCHA_SITE_KEY: 'test' }))

const item = (id: string, name: string, category: string, packed = false, tripId = 't1'): PackItem =>
  ({ id, tripId, name, category, packed, updatedAt: 1 })

const items = [
  item('1', 'Passport', 'Other', true),
  item('2', 'Charger', 'Electronics'),
  item('3', 'Baby diapers', 'Baby'),
  item('4', 'Mystery thing', 'Other'),
  item('5', 'Socks', 'Other'),
]

function changes(data: unknown): PackingChange[] {
  const r = parsePackingResponse(JSON.stringify(data), items)
  if (!r.ok) throw new Error(r.error)
  return r.changes
}

describe('packing keyword suggestions', () => {
  it.each([
    ['Passport', 'Documents & money'],
    ['Phone charger', 'Electronics'],
    ['Power bank (cabin bag)', 'Electronics'],
    ['T-shirts', 'Clothes'],
    ['Walking shoes', 'Clothes'],
    ['Toothbrush', 'Toiletries'],
    ['Electric toothbrush', 'Toiletries'],
    ['Panadol', 'Health & medicine'],
    ['Umbrella', 'Travel gear'],
    ['Chocolate biscuits', 'Snacks'],
    ['护照', 'Documents & money'],
    ['充电器', 'Electronics'],
    ['kasut', 'Clothes'],
    ['ubat', 'Health & medicine'],
    ['payung', 'Travel gear'],
    ['パスポート', 'Documents & money'],
    ['souvenir', 'Other'],
    ['', 'Other'],
  ])('suggests a category for %s', (name, expected) => {
    expect(suggestPackingCategory(name)).toBe(expected)
  })

  it('does not match keywords inside unrelated words', () => {
    expect(suggestPackingCategory('wallpaper')).toBe('Other')
    expect(suggestPackingCategory('steak')).toBe('Other')
    expect(suggestPackingCategory('pencil case')).toBe('Other')
  })
})

describe('AI packing response', () => {
  it('sends names and existing categories as JSON', () => {
    const data = JSON.parse(packingPrompt(items).split('PACKING LIST\n')[1])
    expect(data.customCategories).toEqual(['Baby'])
    expect(data.items[0]).toEqual({ id: '1', name: 'Passport', category: 'Other' })
  })

  it('ignores unknown ids, accepts custom categories and maps invalid ones to Other', () => {
    const r = parsePackingResponse(JSON.stringify({
      items: [
        { id: '1', category: 'documents & money' },
        { id: '2', category: 'Electronics' },
        { id: '3', category: 'Clothes' },
        { id: '4', category: 'Baby' },
        { id: '5', category: 'Invented category' },
        { id: 'unknown', category: 'Clothes' },
        null,
      ],
    }), [...items.slice(0, 4), item('5', 'Socks', 'Misc')])
    expect(r).toEqual({
      ok: true,
      unchanged: 1,
      missing: 0,
      changes: [
        { id: '1', name: 'Passport', from: 'Other', to: 'Documents & money' },
        { id: '3', name: 'Baby diapers', from: 'Baby', to: 'Clothes' },
        { id: '4', name: 'Mystery thing', from: 'Other', to: 'Baby' },
        { id: '5', name: 'Socks', from: 'Misc', to: 'Other' },
      ],
    })
  })

  it('handles fenced JSON, missing items, non-string categories and duplicates', () => {
    const fence = String.fromCharCode(96).repeat(3)
    const body = JSON.stringify([{ id: '2', category: 42 }, { id: '2', category: 'Clothes' }])
    const r = parsePackingResponse(fence + 'json\n' + body + '\n' + fence, items)
    expect(r).toEqual({
      ok: true, unchanged: 0, missing: 4,
      changes: [{ id: '2', name: 'Charger', from: 'Electronics', to: 'Other' }],
    })
  })

  it.each(['', 'not json', '{"foo":1}', '{"items":[{"id":"unknown","category":"Clothes"}]}'])(
    'rejects unreadable response %s',
    (raw) => expect(parsePackingResponse(raw, items).ok).toBe(false),
  )
})

describe('applying and undoing packing groups', () => {
  const proposed = changes({ items: [
    { id: '1', category: 'Documents & money' },
    { id: '2', category: 'Travel gear' },
    { id: '5', category: 'Clothes' },
  ] })

  it('applies only selected categories and preserves ids, packed state and order', () => {
    const current = items.map((p) => p.id === '5' ? { ...p, packed: true } : p)
    const plan = planPackingApply(current, 't1', proposed, ['1', '5'])
    expect(plan.patches).toEqual([
      { id: '1', category: 'Documents & money' },
      { id: '5', category: 'Clothes' },
    ])
    const next = applyCategoryPatches(current, 't1', plan.patches, 2)
    expect(next.map((p) => p.id)).toEqual(current.map((p) => p.id))
    expect(next[0]).toEqual({ ...current[0], category: 'Documents & money', updatedAt: 2 })
    expect(next[4]).toEqual({ ...current[4], category: 'Clothes', updatedAt: 2 })
    expect(next[1]).toBe(current[1])
  })

  it('skips items deleted, renamed or moved since the preview, and items from other trips', () => {
    const current = [
      { ...items[0], deletedAt: 3 },
      { ...items[1], category: 'Baby' },
      { ...items[4], tripId: 't2' },
    ]
    expect(planPackingApply(current, 't1', proposed, ['1', '2', '5'])).toEqual({ patches: [], applied: [], skipped: 3 })
    expect(planPackingApply([{ ...items[0], name: 'Old passport' }], 't1', proposed, ['1']).patches).toEqual([])
  })

  it('does not apply or undo for viewers', () => {
    expect(planPackingApply(items, 't1', proposed, ['1'], false).patches).toEqual([])
    expect(planPackingUndo(items, 't1', proposed, false).patches).toEqual([])
  })

  it('undoes categories without changing packed state or overwriting later edits', () => {
    const plan = planPackingApply(items, 't1', proposed, ['1', '2', '5'])
    let next = applyCategoryPatches(items, 't1', plan.patches, 2)
    next = next.map((p) => p.id === '1' ? { ...p, packed: false } : p.id === '2' ? { ...p, category: 'Baby' } : p)
    next = next.map((p) => p.id === '5' ? { ...p, deletedAt: 4 } : p)
    const undo = planPackingUndo(next, 't1', plan.applied)
    expect(undo.patches).toEqual([{ id: '1', category: 'Other' }])
    expect(undo.skipped).toBe(2)
    expect(applyCategoryPatches(next, 't1', undo.patches, 5)[0]).toEqual({ ...items[0], packed: false, updatedAt: 5 })
  })

  it('stores and clears undo separately for each trip', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
    })
    try {
      writePackingUndo('t1', proposed)
      expect(readPackingUndo('t1')).toEqual(proposed)
      expect(readPackingUndo('t2')).toEqual([])
      writePackingUndo('t1', [])
      expect(readPackingUndo('t1')).toEqual([])
      store.set('th.packingUndo.t1', 'broken')
      expect(readPackingUndo('t1')).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('packing AI service', () => {
  beforeEach(() => generateContent.mockReset())

  it('uses the existing JSON model and parses its response', async () => {
    generateContent.mockResolvedValue({
      response: { text: () => JSON.stringify({ items: [{ id: '1', category: 'Documents & money' }] }) },
    })
    const { groupPacking } = await import('./cloud/ai')
    const r = await groupPacking(items)
    expect(generateContent).toHaveBeenCalledTimes(1)
    expect(generateContent.mock.calls[0][0]).toContain('Passport')
    expect(r.ok && r.changes).toEqual([{ id: '1', name: 'Passport', from: 'Other', to: 'Documents & money' }])
  })

  it('reports an unreadable model response', async () => {
    generateContent.mockResolvedValue({ response: { text: () => 'not json' } })
    const { groupPacking } = await import('./cloud/ai')
    expect((await groupPacking(items)).ok).toBe(false)
  })
})
