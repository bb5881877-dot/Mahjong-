import {
  cert,
  getApps,
  initializeApp,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getDatabase, type Database } from 'firebase-admin/database';

export interface FirebaseAdminContext {
  auth: Auth;
  db: Database;
}

let cachedContext: FirebaseAdminContext | null = null;
let initErrorReason: string | null = null;

function parseServiceAccount(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (
        typeof parsed.project_id === 'string' &&
        typeof parsed.client_email === 'string' &&
        typeof parsed.private_key === 'string'
      ) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key.replace(/\\n/g, '\n'),
        };
      }
      initErrorReason =
        'FIREBASE_SERVICE_ACCOUNT_JSON tidak memiliki project_id, client_email, atau private_key yang valid.';
      return null;
    } catch {
      initErrorReason = 'FIREBASE_SERVICE_ACCOUNT_JSON gagal di-parse sebagai JSON.';
      return null;
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || 'sos-pro-cd66d';
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

  if (clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    };
  }

  initErrorReason =
    'Kredensial Firebase Admin belum diatur. Isi FIREBASE_SERVICE_ACCOUNT_JSON atau pasangan FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.';
  return null;
}

export function getFirebaseAdminContext(): FirebaseAdminContext | null {
  if (cachedContext) {
    return cachedContext;
  }

  const databaseURL =
    process.env.FIREBASE_DATABASE_URL?.trim() ||
    'https://sos-pro-cd66d-default-rtdb.firebaseio.com';
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || 'sos-pro-cd66d';

  const existingApps = getApps();
  if (existingApps.length > 0) {
    const app = existingApps[0];
    cachedContext = {
      auth: getAuth(app),
      db: getDatabase(app),
    };
    return cachedContext;
  }

  const serviceAccount = parseServiceAccount();
  if (!serviceAccount) {
    return null;
  }

  const app = initializeApp({
    credential: cert(serviceAccount),
    projectId,
    databaseURL,
  });

  cachedContext = {
    auth: getAuth(app),
    db: getDatabase(app),
  };
  initErrorReason = null;
  return cachedContext;
}

export function getFirebaseAdminStatus(): {
  configured: boolean;
  reason: string | null;
  projectId: string;
  databaseURL: string;
} {
  const ctx = getFirebaseAdminContext();
  return {
    configured: ctx !== null,
    reason: ctx ? null : initErrorReason,
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || 'sos-pro-cd66d',
    databaseURL:
      process.env.FIREBASE_DATABASE_URL?.trim() ||
      'https://sos-pro-cd66d-default-rtdb.firebaseio.com',
  };
}
