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
let lastInitErrorReason: string | null = null;

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizePrivateKey(rawKey: string): string {
  return stripOuterQuotes(rawKey)
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

function tryParseServiceAccountJson(raw: string): {
  account: ServiceAccount | null;
  error: string | null;
} {
  let candidate = stripOuterQuotes(raw);

  // Support Base64-encoded service account JSON
  if (candidate && !candidate.startsWith('{')) {
    try {
      const decoded = Buffer.from(candidate, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        candidate = decoded;
      }
    } catch {
      // Keep original candidate for JSON parse error reporting
    }
  }

  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    // Handle JSON pasted with literal newlines in private_key
    try {
      const sanitized = candidate.replace(/\r?\n/g, '\\n');
      parsed = JSON.parse(sanitized) as Record<string, unknown>;
    } catch {
      return {
        account: null,
        error: 'FIREBASE_SERVICE_ACCOUNT_JSON gagal di-parse sebagai JSON.',
      };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      account: null,
      error: 'FIREBASE_SERVICE_ACCOUNT_JSON bukan objek JSON yang valid.',
    };
  }

  const projectId =
    (typeof parsed.project_id === 'string' && parsed.project_id.trim()) ||
    (typeof parsed.projectId === 'string' && parsed.projectId.trim()) ||
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    'sos-pro-cd66d';

  const clientEmail =
    (typeof parsed.client_email === 'string' && parsed.client_email.trim()) ||
    (typeof parsed.clientEmail === 'string' && parsed.clientEmail.trim()) ||
    '';

  const privateKeyRaw =
    (typeof parsed.private_key === 'string' && parsed.private_key) ||
    (typeof parsed.privateKey === 'string' && parsed.privateKey) ||
    '';

  if (!clientEmail || !privateKeyRaw) {
    return {
      account: null,
      error:
        'FIREBASE_SERVICE_ACCOUNT_JSON tidak memiliki client_email atau private_key yang valid.',
    };
  }

  return {
    account: {
      projectId,
      clientEmail,
      privateKey: normalizePrivateKey(privateKeyRaw),
    },
    error: null,
  };
}

function parseServiceAccount(): ServiceAccount | null {
  const errors: string[] = [];

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    const res = tryParseServiceAccountJson(rawJson);
    if (res.account) {
      lastInitErrorReason = null;
      return res.account;
    }
    if (res.error) errors.push(res.error);
  }

  const projectId =
    stripOuterQuotes(process.env.FIREBASE_PROJECT_ID || '') || 'sos-pro-cd66d';
  const clientEmail = stripOuterQuotes(process.env.FIREBASE_CLIENT_EMAIL || '');
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY?.trim() || '';

  if (clientEmail && privateKeyRaw) {
    lastInitErrorReason = null;
    return {
      projectId,
      clientEmail,
      privateKey: normalizePrivateKey(privateKeyRaw),
    };
  }

  if (errors.length === 0) {
    errors.push(
      'Kredensial Firebase Admin belum diatur. Isi FIREBASE_SERVICE_ACCOUNT_JSON atau pasangan FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.',
    );
  }

  lastInitErrorReason = errors.join(' ');
  return null;
}

export function getFirebaseAdminContext(): FirebaseAdminContext | null {
  if (cachedContext) {
    return cachedContext;
  }

  const databaseURL =
    stripOuterQuotes(process.env.FIREBASE_DATABASE_URL || '') ||
    'https://sos-pro-cd66d-default-rtdb.firebaseio.com';
  const projectId =
    stripOuterQuotes(process.env.FIREBASE_PROJECT_ID || '') || 'sos-pro-cd66d';

  const existingApps = getApps();
  if (existingApps.length > 0) {
    const app = existingApps[0];
    cachedContext = {
      auth: getAuth(app),
      db: getDatabase(app),
    };
    lastInitErrorReason = null;
    return cachedContext;
  }

  const serviceAccount = parseServiceAccount();
  if (!serviceAccount) {
    return null;
  }

  try {
    const app = initializeApp({
      credential: cert(serviceAccount),
      projectId,
      databaseURL,
    });

    cachedContext = {
      auth: getAuth(app),
      db: getDatabase(app),
    };
    lastInitErrorReason = null;
    return cachedContext;
  } catch (err) {
    lastInitErrorReason =
      err instanceof Error
        ? `Inisialisasi Firebase Admin SDK gagal: ${err.message}`
        : 'Inisialisasi Firebase Admin SDK gagal.';
    return null;
  }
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
    reason: ctx ? null : lastInitErrorReason,
    projectId:
      stripOuterQuotes(process.env.FIREBASE_PROJECT_ID || '') || 'sos-pro-cd66d',
    databaseURL:
      stripOuterQuotes(process.env.FIREBASE_DATABASE_URL || '') ||
      'https://sos-pro-cd66d-default-rtdb.firebaseio.com',
  };
}
