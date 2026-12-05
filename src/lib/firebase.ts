
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

function cleanEnv(val: string | undefined): string {
  if (!val) return '';
  const trimmed = val.trim();

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }

  return trimmed;
}

const firebaseConfig = {
  apiKey:
    cleanEnv(import.meta.env.VITE_FIREBASE_API_KEY) ||
    'AIzaSyAU18VAqfQG4XeCxqbWVZWe6zxh9wnywmo',
  authDomain:
    cleanEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN) ||
    'sos-pro-cd66d.firebaseapp.com',
  databaseURL:
    cleanEnv(import.meta.env.VITE_FIREBASE_DATABASE_URL) ||
    'https://sos-pro-cd66d-default-rtdb.firebaseio.com',
  projectId:
    cleanEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID) ||
    'sos-pro-cd66d',
  storageBucket: 'sos-pro-cd66d.appspot.com',
  messagingSenderId: '879343847954',
  appId:
    cleanEnv(import.meta.env.VITE_FIREBASE_APP_ID) ||
    '1:879343847954:web:cc0b959202055fc252e6cb',
  measurementId: 'G-ZRX2DY3SJ5',
};

export const ADELLATOTO_MAIN_URL =
  cleanEnv(import.meta.env.VITE_ADELLATOTO_LOGIN_URL) ||
  'https://adellatoto.web1337.net';

export function isFirebaseClientConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Database | null = null;
let persistencePromise: Promise<void> | null = null;
let clientInitFailed = false;

export function ensureFirebasePersistence(auth: Auth): Promise<void> {
  if (!persistencePromise) {
    persistencePromise = setPersistence(
      auth,
      browserLocalPersistence,
    ).catch(() => {
      // Continue if browser storage is restricted.
    });
  }

  return persistencePromise;
}

export function getFirebaseClient(): {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
} | null {
  if (!isFirebaseClientConfigured() || clientInitFailed) {
    return null;
  }

  if (!cachedApp) {
    try {
      cachedApp =
        getApps().length > 0
          ? getApps()[0]
          : initializeApp(firebaseConfig);

      cachedAuth = getAuth(cachedApp);
      void ensureFirebasePersistence(cachedAuth);
      cachedDb = getDatabase(cachedApp);
    } catch (err) {
      console.error('Firebase client initialization failed:', err);
      clientInitFailed = true;
      return null;
    }
  }

  return {
    app: cachedApp,
    auth: cachedAuth!,
    db: cachedDb!,
  };
}
