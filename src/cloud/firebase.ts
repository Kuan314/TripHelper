// Firebase setup. This module (and the Firebase SDK) is only loaded when sharing is used:
// when the user signs in, was signed in before, or opens an invite link.
import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  GoogleAuthProvider, browserLocalPersistence, getAuth, getRedirectResult, onAuthStateChanged,
  setPersistence, signInWithPopup, signInWithRedirect, signOut, type Auth, type User,
} from 'firebase/auth'
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore,
} from 'firebase/firestore'
import type { CloudUser } from './model'

// Public web config (identifies the project; access is controlled by Firestore security rules).
// Public reCAPTCHA Enterprise site key for Firebase App Check (Fraud Defense).
export const RECAPTCHA_SITE_KEY = '6LfTrFQuAAAAAE-yY4t0Ma1eE7ene8C8CIBh54YT'

export const firebaseConfig = {
  apiKey: 'AIzaSyA_9IwYdWWvzDwc5TmC9Lxi-dCFQvMQdi4',
  authDomain: 'triphelper-b1fc3.firebaseapp.com',
  projectId: 'triphelper-b1fc3',
  storageBucket: 'triphelper-b1fc3.firebasestorage.app',
  messagingSenderId: '164463545578',
  appId: '1:164463545578:web:ee677363a6ade6f684db93',
}

let app: FirebaseApp | undefined
let auth: Auth | undefined
let db: Firestore | undefined

export function getFirebase() {
  if (!app || !auth || !db) {
    app = initializeApp(firebaseConfig)
    auth = getAuth(app)
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    })
  }
  return { app, auth, db }
}

export const toCloudUser = (u: User): CloudUser => ({
  uid: u.uid,
  name: u.displayName ?? '',
  email: u.email ?? '',
  photo: u.photoURL ?? '',
})

export function watchAuth(cb: (u: CloudUser | null) => void): () => void {
  const { auth } = getFirebase()
  // Finish a pending redirect sign-in (used when popups are blocked, e.g. iOS home-screen apps).
  getRedirectResult(auth).catch(() => undefined)
  return onAuthStateChanged(auth, (u) => cb(u ? toCloudUser(u) : null))
}

const REDIRECT_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
  'auth/cancelled-popup-request',
])

const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export async function signInGoogle(): Promise<void> {
  const { auth } = getFirebase()
  await setPersistence(auth, browserLocalPersistence)
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  // Popups are unreliable in iOS home-screen web apps, so go straight to redirect there.
  if (isStandalone() && isIOS()) return signInWithRedirect(auth, provider)
  try {
    await signInWithPopup(auth, provider)
  } catch (e) {
    const code = (e as { code?: string }).code ?? ''
    if (REDIRECT_CODES.has(code)) return signInWithRedirect(auth, provider)
    if (code === 'auth/popup-closed-by-user' || code === 'auth/user-cancelled') return
    throw e
  }
}

export async function signOutGoogle(): Promise<void> {
  await signOut(getFirebase().auth)
}
