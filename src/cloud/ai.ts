// In-app AI backed by Firebase AI Logic (GoogleAIBackend, free Spark tier) and App Check.
// Lazy-loaded only when the user actually triggers Ask AI, so local-only users pay zero cost.
import { getAI, getGenerativeModel, GoogleAIBackend } from 'firebase/ai'
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check'
import { getFirebase, RECAPTCHA_SITE_KEY } from './firebase'
import { AI_MODEL, buildAskPrompt, parseAiResponse, type AiMode, type ParsedAiResult } from './aiLogic'
import { packingPrompt, parsePackingResponse, type PackingParseResult } from '../packing'
import type { PackItem, Trip } from '../types'
import { parseReceipt, receiptPrompt, type ReceiptResult } from '../receipt'
import { batchPrompt, parseBatch, parsePhotoResult, parseTranslation, photoPrompt, translatePrompt, type PhotoResult, type Translation } from '../translator'

let appCheckInstance: AppCheck | undefined

function ensureAppCheck() {
  if (appCheckInstance) return appCheckInstance
  const { app } = getFirebase()
  const isLocalhost =
    typeof location !== 'undefined' &&
    (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  if (isLocalhost) {
    const g = self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string }
    if (g.FIREBASE_APPCHECK_DEBUG_TOKEN === undefined) {
      g.FIREBASE_APPCHECK_DEBUG_TOKEN = true
    }
  }
  appCheckInstance = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  })
  return appCheckInstance
}

export async function askTripAi(mode: AiMode, tripJson: string, userRequest: string): Promise<ParsedAiResult> {
  ensureAppCheck()
  const { app } = getFirebase()
  const ai = getAI(app, { backend: new GoogleAIBackend() })
  const model = getGenerativeModel(ai, {
    model: AI_MODEL,
    generationConfig: mode === 'change' ? { responseMimeType: 'application/json' } : undefined,
  })
  const prompt = buildAskPrompt(mode, tripJson, userRequest)
  const result = await model.generateContent(prompt)
  const text = result.response.text()
  return parseAiResponse(mode, text)
}

function jsonModel() {
  ensureAppCheck()
  const ai = getAI(getFirebase().app, { backend: new GoogleAIBackend() })
  return getGenerativeModel(ai, { model: AI_MODEL, generationConfig: { responseMimeType: 'application/json' } })
}

/** Translator: translate text, returning structured JSON (with romanization for CJK/Thai). */
export async function translateText(text: string, from: string, to: string): Promise<Translation> {
  const res = await jsonModel().generateContent(translatePrompt(text, from, to))
  const parsed = parseTranslation(res.response.text(), to)
  if (!parsed) throw new Error('The translator returned an unreadable answer. Try again.')
  return parsed
}

/** Translator: translate a downscaled photo (menus return items). */
export async function translatePhoto(image: { mime: string; data: string }, from: string, to: string): Promise<PhotoResult> {
  const res = await jsonModel().generateContent([
    { type: 'inlineData', inlineData: { mimeType: image.mime, data: image.data } },
    photoPrompt(from, to),
  ])
  const parsed = parsePhotoResult(res.response.text())
  if (!parsed) throw new Error('Could not read text in this photo. Try a clearer photo.')
  return parsed
}

/** Translator phrasebook: translate several phrases in one request. */
export async function translateBatch(texts: string[], from: string, to: string): Promise<Translation[]> {
  const res = await jsonModel().generateContent(batchPrompt(texts, from, to))
  const parsed = parseBatch(res.response.text(), texts.length, to)
  if (!parsed) throw new Error('Could not translate all phrases. Try again.')
  return parsed
}

/** Packing: suggest a category for each item. */
export async function groupPacking(items: PackItem[]): Promise<PackingParseResult> {
  const res = await jsonModel().generateContent(packingPrompt(items))
  return parsePackingResponse(res.response.text(), items)
}

/** Expenses: read a downscaled receipt photo. The result is only a draft for the user to review. */
export async function scanReceipt(image: { mime: string; data: string }, trip: Pick<Trip, 'start' | 'end' | 'home' | 'currencies'>): Promise<ReceiptResult> {
  const res = await jsonModel().generateContent([
    { type: 'inlineData', inlineData: { mimeType: image.mime, data: image.data } },
    receiptPrompt(trip),
  ])
  return parseReceipt(res.response.text(), trip)
}
