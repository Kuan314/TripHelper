import { describe, expect, it } from 'vitest'
import {
  PHRASES, batchPrompt, cacheKey, defaultTheirLanguage, getCached, isSaved, loadLangChoice, parseBatch,
  parsePhotoResult, parseTranslation, photoPrompt, pickVoice, putCached, readSaved, removeSaved, saveLangChoice,
  toggleSaved, translatePrompt, type StorageLike,
} from './translator'

function mem(): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = {}
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v }, removeItem: (k) => { delete data[k] } }
}

describe('destination language mapping', () => {
  const cases: [string, string][] = [
    ['JPY', 'ja'], ['KRW', 'ko'], ['THB', 'th'], ['TWD', 'zh-TW'], ['CNY', 'zh-CN'], ['HKD', 'zh-TW'],
    ['VND', 'vi'], ['IDR', 'id'], ['MYR', 'ms'], ['PHP', 'tl'],
  ]
  for (const [cur, lang] of cases) {
    it(`${cur} → ${lang}`, () => {
      const d = defaultTheirLanguage({ home: 'SGD', currencies: ['SGD', cur] })
      expect(d.code).toBe(lang)
      expect(d.pick).toBe(false)
    })
  }
  it('uses the first non-home currency', () => {
    expect(defaultTheirLanguage({ home: 'SGD', currencies: ['SGD', 'KRW', 'JPY'] }).code).toBe('ko')
  })
  it('EUR asks the user to pick', () => {
    const d = defaultTheirLanguage({ home: 'SGD', currencies: ['SGD', 'EUR'] })
    expect(d.pick).toBe(true)
    expect(d.options.length).toBeGreaterThan(1)
  })
  it('falls back to English for unknown or missing trips', () => {
    expect(defaultTheirLanguage({ home: 'SGD', currencies: ['SGD', 'XYZ'] }).code).toBe('en')
    expect(defaultTheirLanguage(undefined).code).toBe('en')
  })
})

describe('per-trip language choices', () => {
  it('defaults to English and the destination language', () => {
    expect(loadLangChoice('t1', { home: 'SGD', currencies: ['SGD', 'JPY'] }, mem())).toEqual({ mine: 'en', theirs: 'ja' })
  })
  it('saves and loads per trip', () => {
    const s = mem()
    saveLangChoice('t1', { mine: 'zh-CN', theirs: 'ko' }, s)
    expect(loadLangChoice('t1', { home: 'SGD', currencies: ['SGD', 'JPY'] }, s)).toEqual({ mine: 'zh-CN', theirs: 'ko' })
    expect(loadLangChoice('t2', { home: 'SGD', currencies: ['SGD', 'JPY'] }, s)).toEqual({ mine: 'en', theirs: 'ja' })
  })
  it('ignores invalid stored values', () => {
    const s = mem()
    s.setItem('th.translate.langs.t1', JSON.stringify({ mine: 'xx', theirs: 5 }))
    expect(loadLangChoice('t1', { home: 'SGD', currencies: ['SGD', 'THB'] }, s)).toEqual({ mine: 'en', theirs: 'th' })
    s.setItem('th.translate.langs.t1', 'not json')
    expect(loadLangChoice('t1', undefined, s).mine).toBe('en')
  })
})

describe('prompts', () => {
  it('asks for romanization only for CJK and Thai', () => {
    expect(translatePrompt('hi', 'en', 'ja')).toContain('romanization')
    expect(translatePrompt('hi', 'en', 'ja')).toContain('pronunciation')
    expect(translatePrompt('hi', 'en', 'fr')).toContain('Set "romanization" to ""')
    expect(photoPrompt('ja', 'en')).toContain('items')
    expect(batchPrompt(['a', 'b'], 'en', 'ko')).toContain('2. b')
  })
})

describe('parsing', () => {
  it('parses a translation with romanization', () => {
    expect(parseTranslation('{"translation":"ありがとう","romanization":"arigatō","target":"ja"}', 'ja'))
      .toEqual({ translation: 'ありがとう', romanization: 'arigatō', target: 'ja' })
  })
  it('tolerates code fences and surrounding text', () => {
    expect(parseTranslation('```json\n{"translation":"감사합니다","romanization":"gamsahamnida"}\n```', 'ko')?.translation).toBe('감사합니다')
    expect(parseTranslation('Here: {"translation":"Merci"} thanks', 'fr')).toEqual({ translation: 'Merci', romanization: '', target: 'fr' })
  })
  it('falls back to plain text but rejects broken JSON', () => {
    expect(parseTranslation('Bonjour', 'fr')?.translation).toBe('Bonjour')
    expect(parseTranslation('{"translation": ', 'fr')).toBeUndefined()
    expect(parseTranslation('', 'fr')).toBeUndefined()
  })
  it('parses photo results with menu items', () => {
    const r = parsePhotoResult(JSON.stringify({
      text: 'ラーメン 900円', translation: 'Ramen 900 yen', romanization: '',
      items: [{ original: 'ラーメン', translation: 'Ramen', description: 'Noodle soup', price: '900円' }, { original: '', translation: '' }, 'junk'],
    }))
    expect(r?.items).toEqual([{ original: 'ラーメン', translation: 'Ramen', description: 'Noodle soup', price: '900円' }])
    expect(r?.translation).toBe('Ramen 900 yen')
  })
  it('rejects empty photo results', () => {
    expect(parsePhotoResult('{"translation":"","items":[]}')).toBeUndefined()
    expect(parsePhotoResult('nope')).toBeUndefined()
  })
  it('parses batch results in order by index', () => {
    const r = parseBatch('{"items":[{"i":2,"translation":"B"},{"i":1,"translation":"A","romanization":"a"}]}', 2, 'ja')
    expect(r?.map((t) => t.translation)).toEqual(['A', 'B'])
    expect(r?.[0].romanization).toBe('a')
    expect(parseBatch('{"items":[{"i":1,"translation":"A"}]}', 2, 'ja')).toBeUndefined()
  })
})

describe('caching', () => {
  it('has about 15 built-in phrases including the essentials', () => {
    expect(PHRASES.length).toBeGreaterThanOrEqual(15)
    const all = PHRASES.map((p) => p.text.toLowerCase()).join('|')
    for (const k of ['thank you', 'how much', 'toilet', 'halal', 'pork', 'allergy', 'bill']) expect(all).toContain(k)
    expect(new Set(PHRASES.map((p) => p.id)).size).toBe(PHRASES.length)
  })
  it('caches translations by text and language pair', () => {
    const s = mem()
    putCached('Thank you ', 'en', 'ja', { translation: 'ありがとう', romanization: 'arigatō', target: 'ja' }, s)
    expect(getCached('Thank you', 'en', 'ja', s)?.translation).toBe('ありがとう')
    expect(getCached('Thank you', 'en', 'ko', s)).toBeUndefined()
    expect(getCached('Thank you', 'ja', 'en', s)).toBeUndefined()
    expect(cacheKey(' a', 'en', 'ja')).toBe('en>ja|a')
  })
  it('survives corrupt cache data', () => {
    const s = mem()
    s.setItem('th.translate.cache', '{bad')
    expect(getCached('x', 'en', 'ja', s)).toBeUndefined()
    putCached('x', 'en', 'ja', { translation: 'y', romanization: '', target: 'ja' }, s)
    expect(getCached('x', 'en', 'ja', s)?.translation).toBe('y')
  })
  it('stars and unstars saved translations', () => {
    const s = mem()
    const item = { source: 'Hello', translation: 'こんにちは', romanization: 'konnichiwa', from: 'en', to: 'ja' }
    let list = toggleSaved(item, s)
    expect(list).toHaveLength(1)
    expect(isSaved(list, 'Hello', 'こんにちは')).toBe(true)
    expect(readSaved(s)).toHaveLength(1)
    list = toggleSaved(item, s)
    expect(list).toHaveLength(0)
    toggleSaved(item, s)
    toggleSaved({ ...item, source: 'Bye', translation: 'さようなら' }, s)
    const id = readSaved(s).find((x) => x.source === 'Hello')!.id
    expect(removeSaved(id, s).map((x) => x.source)).toEqual(['Bye'])
  })
})

describe('voices', () => {
  const voices = [{ lang: 'en-US', name: 'A' }, { lang: 'ja_JP', name: 'Kyoko' }, { lang: 'zh-HK', name: 'Sinji' }, { lang: 'fr-CA', name: 'F' }]
  it('matches exact, underscore, and base language', () => {
    expect(pickVoice(voices, 'ja')?.name).toBe('Kyoko')
    expect(pickVoice(voices, 'fr')?.name).toBe('F')
    expect(pickVoice(voices, 'zh-TW')?.name).toBe('Sinji')
  })
  it('returns undefined when no voice matches', () => {
    expect(pickVoice(voices, 'th')).toBeUndefined()
  })
})
