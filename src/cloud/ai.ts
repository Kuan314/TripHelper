// In-app AI backed by Firebase AI Logic (GoogleAIBackend, free Spark tier) and App Check.
// Lazy-loaded only when the user actually triggers Ask AI, so local-only users pay zero cost.
import { getAI, getGenerativeModel, GoogleAIBackend } from 'firebase/ai'
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check'
import { getFirebase, RECAPTCHA_SITE_KEY } from './firebase'
import { AI_MODEL, buildAskPrompt, parseAiResponse, type AiMode, type ParsedAiResult } from './aiLogic'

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
