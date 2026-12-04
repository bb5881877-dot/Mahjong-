import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || '',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
    'sos-pro-cd66d.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL?.trim() ||
    'https://sos-pro-cd66d-default-rtdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || 'sos-pro-cd66d',
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || undefined,
};

export const ADELLATOTO_MAIN_URL =
  import.meta.env.VITE_ADELLATOTO_LOGIN_URL?.trim() ||
  'https://adellatoto.web1337.net';

export function isFirebaseClientConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Database | null = null;
let persistencePromise: Promise<void> | null = null;

export function ensureFirebasePersistence(auth: Auth): Promise<void> {
  if (!persistencePromise) {
    persistencePromise = setPersistence(auth, browserLocalPersistence).catch(
      () => {
        // Fallback gracefully if third-party storage is restricted in embedded iframe
      },
    );
  }
  return persistencePromise;
}

export function getFirebaseClient(): {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
} | null {
  if (!isFirebaseClientConfigured()) {
    return null;
  }

  if (!cachedApp) {
    cachedApp =
      getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    cachedAuth = getAuth(cachedApp);
    void ensureFirebasePersistence(cachedAuth);
    cachedDb = getDatabase(cachedApp);
  }

  return {
    app: cachedApp,
    auth: cachedAuth!,
    db: cachedDb!,
  };
}
