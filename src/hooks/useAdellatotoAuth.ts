import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithCustomToken,
  signOut,
  type User,
} from 'firebase/auth';
import { onValue, ref } from 'firebase/database';
import {
  ADELLATOTO_MAIN_URL,
  ensureFirebasePersistence,
  getFirebaseClient,
  isFirebaseClientConfigured,
} from '../lib/firebase';

export type SaldoSyncStatus = 'LOADING' | 'SYNCED' | 'MISSING' | 'ERROR';

export interface AdellatotoUserProfile {
  uid: string;
  email: string | null;
  displayName: string;
  saldo: number | null;
  saldoStatus: SaldoSyncStatus;
  saldoError: string | null;
  saldoErrorCode: string | null;
  saldoPath: string;
  saldoSource: 'rtdb_listener' | 'backend_api' | null;
  freeSpins: number;
  freeSpinBet: number;
}

export type AuthStatus =
  | 'INITIALIZING'
  | 'UNAUTHENTICATED'
  | 'AUTHENTICATING'
  | 'AUTHENTICATED'
  | 'CONFIG_MISSING';

export function parseClientSaldo(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(0, Math.floor(val));
  }
  if (typeof val === 'string') {
    const raw = val.trim();
    if (!raw) return null;

    if (/^-?\d+(\.\d{1,2})?$/.test(raw)) {
      const num = Number(raw);
      return Number.isFinite(num) ? Math.max(0, Math.floor(num)) : null;
    }

    const cleaned = raw.replace(/^rp\.?\s*/i, '').replace(/\s+/g, '');
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(cleaned)) {
      const digitsOnly = cleaned.replace(/[.,]/g, '');
      const num = Number(digitsOnly);
      return Number.isFinite(num) ? Math.max(0, Math.floor(num)) : null;
    }

    const fallbackNum = Number(cleaned.replace(/,/g, ''));
    if (Number.isFinite(fallbackNum)) {
      return Math.max(0, Math.floor(fallbackNum));
    }
  }
  return null;
}

function extractExchangeCodeFromLocation(): {
  code: string | null;
  cleanedUrl: string | null;
} {
  const url = new URL(window.location.href);
  const searchCode =
    url.searchParams.get('code') ||
    url.searchParams.get('sso_code') ||
    url.searchParams.get('exchange_code');

  if (searchCode) {
    url.searchParams.delete('code');
    url.searchParams.delete('sso_code');
    url.searchParams.delete('exchange_code');
    return {
      code: searchCode.trim(),
      cleanedUrl: `${url.pathname}${url.search}${url.hash}`,
    };
  }

  if (url.hash && url.hash.includes('code=')) {
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
    const hashCode = hashParams.get('code');
    if (hashCode) {
      hashParams.delete('code');
      const nextHash = hashParams.toString();
      return {
        code: hashCode.trim(),
        cleanedUrl: `${url.pathname}${url.search}${nextHash ? `#${nextHash}` : ''}`,
      };
    }
  }

  return { code: null, cleanedUrl: null };
}

function getAllowedParentOrigins(): Set<string> {
  const origins = new Set<string>([
    'https://adellatoto.web1337.net',
    'https://www.adellatoto.web1337.net',
  ]);
  try {
    origins.add(new URL(ADELLATOTO_MAIN_URL).origin);
  } catch {
    // ignore invalid custom URL
  }
  return origins;
}

export function buildAdellatotoReturnUrl(): string {
  try {
    const returnUrl = `${window.location.origin}${window.location.pathname}`;
    const target = new URL(ADELLATOTO_MAIN_URL);
    target.searchParams.set('game_redirect', returnUrl);
    return target.toString();
  } catch {
    return 'https://adellatoto.web1337.net';
  }
}

export function useAdellatotoAuth() {
  const initialLocationExtract = useRef(extractExchangeCodeFromLocation());
  const pendingInitialExchangeRef = useRef<boolean>(
    Boolean(initialLocationExtract.current.code),
  );

  const [status, setStatus] = useState<AuthStatus>(() => {
    if (!isFirebaseClientConfigured()) return 'CONFIG_MISSING';
    return initialLocationExtract.current.code ? 'AUTHENTICATING' : 'INITIALIZING';
  });
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AdellatotoUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(
    isFirebaseClientConfigured()
      ? null
      : 'Konfigurasi Firebase Client (VITE_FIREBASE_API_KEY) belum tersedia.',
  );
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(
    isFirebaseClientConfigured() ? null : 'VITE_FIREBASE_API_KEY_MISSING',
  );
  const inFlightCodeRef = useRef<string | null>(null);
  const backendSaldoFailedRef = useRef<boolean>(false);

  const refreshProfile = useCallback(async (userOverride?: User | null) => {
    const client = getFirebaseClient();
    const user = userOverride ?? client?.auth.currentUser;
    if (!user) return;

    const uid = user.uid;
    const saldoPath = `users/${uid}/saldo`;
    backendSaldoFailedRef.current = false;

    setProfile((prev) =>
      prev && prev.uid === uid
        ? {
            ...prev,
            saldoStatus: prev.saldo !== null ? prev.saldoStatus : 'LOADING',
          }
        : {
            uid,
            email: user.email ?? null,
            displayName:
              user.displayName ??
              user.email?.split('@')[0] ??
              'Member ADELLATOTO',
            saldo: null,
            saldoStatus: 'LOADING',
            saldoError: null,
            saldoErrorCode: null,
            saldoPath,
            saldoSource: null,
            freeSpins: 0,
            freeSpinBet: 0,
          },
    );
    setStatus('AUTHENTICATED');

    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/user/profile', {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = (await res.json()) as {
        uid?: string;
        email?: string | null;
        displayName?: string;
        saldo?: number | null;
        saldoExists?: boolean;
        saldoPath?: string;
        freeSpins?: number;
        freeSpinBet?: number;
        error?: string;
        errorCode?: string;
        detail?: string;
      };

      if (!res.ok) {
        const errCode = data.errorCode || `HTTP_${res.status}`;
        const errMsg = data.detail
          ? `${data.error || 'Gagal memuat saldo pengguna.'} (${data.detail})`
          : data.error || 'Gagal memuat saldo pengguna.';
        backendSaldoFailedRef.current = true;
        setAuthErrorCode(errCode);
        setProfile((prev) => {
          if (prev && prev.uid === uid && prev.saldoSource === 'rtdb_listener' && prev.saldo !== null) {
            return prev;
          }
          return {
            uid,
            email: user.email ?? prev?.email ?? null,
            displayName:
              prev?.displayName ||
              user.displayName ||
              user.email?.split('@')[0] ||
              'Member ADELLATOTO',
            saldo: null,
            saldoStatus: 'ERROR',
            saldoError: errMsg,
            saldoErrorCode: errCode,
            saldoPath,
            saldoSource: null,
            freeSpins: prev?.freeSpins ?? 0,
            freeSpinBet: prev?.freeSpinBet ?? 0,
          };
        });
        return;
      }

      const hasServerSaldo =
        data.saldoExists !== false && typeof data.saldo === 'number' && Number.isFinite(data.saldo);

      setProfile((prev) => {
        // Keep real-time RTDB listener value if already synced for this exact UID unless server explicitly has fresh value
        const resolvedSaldo = hasServerSaldo
          ? data.saldo!
          : prev && prev.uid === uid && prev.saldoSource === 'rtdb_listener' && prev.saldo !== null
            ? prev.saldo
            : null;

        const resolvedStatus: SaldoSyncStatus =
          resolvedSaldo !== null
            ? 'SYNCED'
            : data.saldoExists === false
              ? 'MISSING'
              : 'ERROR';

        const missingError =
          resolvedStatus === 'MISSING'
            ? `Data saldo tidak ditemukan pada ${data.saldoPath || saldoPath} untuk akun ini.`
            : null;

        return {
          uid: data.uid || uid,
          email: data.email ?? user.email ?? null,
          displayName:
            data.displayName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'Member ADELLATOTO',
          saldo: resolvedSaldo,
          saldoStatus: resolvedStatus,
          saldoError: missingError,
          saldoErrorCode: resolvedStatus === 'MISSING' ? 'SALDO_PATH_MISSING' : null,
          saldoPath: data.saldoPath || saldoPath,
          saldoSource: hasServerSaldo
            ? prev?.saldoSource === 'rtdb_listener'
              ? 'rtdb_listener'
              : 'backend_api'
            : prev?.saldoSource ?? null,
          freeSpins: data.freeSpins ?? 0,
          freeSpinBet: data.freeSpinBet ?? 0,
        };
      });
      setStatus('AUTHENTICATED');
      setAuthError(null);
      setAuthErrorCode(null);
    } catch (err) {
      backendSaldoFailedRef.current = true;
      const message =
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan saldo ADELLATOTO.';
      setStatus('AUTHENTICATED');
      setProfile((prev) => {
        if (prev && prev.uid === uid && prev.saldoSource === 'rtdb_listener' && prev.saldo !== null) {
          return prev;
        }
        return {
          uid,
          email: user.email ?? prev?.email ?? null,
          displayName:
            prev?.displayName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            'Member ADELLATOTO',
          saldo: null,
          saldoStatus: 'ERROR',
          saldoError: message,
          saldoErrorCode: 'PROFILE_NETWORK_ERROR',
          saldoPath,
          saldoSource: null,
          freeSpins: prev?.freeSpins ?? 0,
          freeSpinBet: prev?.freeSpinBet ?? 0,
        };
      });
    }
  }, []);

  const redeemOneTimeCode = useCallback(
    async (rawCode: string) => {
      const trimmedCode = rawCode.trim();
      if (!trimmedCode || inFlightCodeRef.current === trimmedCode) {
        return;
      }

      const client = getFirebaseClient();
      if (!client) {
        pendingInitialExchangeRef.current = false;
        setAuthErrorCode('VITE_FIREBASE_API_KEY_MISSING');
        setAuthError(
          'Konfigurasi Firebase Client (VITE_FIREBASE_API_KEY) belum diisi di environment.',
        );
        setStatus('CONFIG_MISSING');
        return;
      }

      inFlightCodeRef.current = trimmedCode;
      pendingInitialExchangeRef.current = true;
      setStatus('AUTHENTICATING');
      setProfile(null);
      setAuthError(null);
      setAuthErrorCode(null);

      try {
        // Always sign out any previous cached user first so Account A can never bleed into Account B
        if (client.auth.currentUser) {
          await signOut(client.auth);
          setFirebaseUser(null);
        }

        const response = await fetch('/api/auth/redeem-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: trimmedCode }),
        });

        const data = (await response.json()) as {
          customToken?: string;
          uid?: string;
          error?: string;
          errorCode?: string;
          detail?: string;
        };

        if (!response.ok || !data.customToken) {
          setAuthErrorCode(data.errorCode || `HTTP_${response.status}`);
          throw new Error(
            data.detail
              ? `${data.error || 'Gagal menukar kode login.'} (${data.detail})`
              : data.error || 'Gagal menukar kode login ADELLATOTO.',
          );
        }

        await ensureFirebasePersistence(client.auth);
        const credential = await signInWithCustomToken(client.auth, data.customToken);
        pendingInitialExchangeRef.current = false;
        inFlightCodeRef.current = null;
        setFirebaseUser(credential.user);
        await refreshProfile(credential.user);
      } catch (err) {
        pendingInitialExchangeRef.current = false;
        inFlightCodeRef.current = null;
        const fbCode =
          err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
            ? err.code
            : null;
        if (fbCode) {
          setAuthErrorCode(fbCode);
        }
        setAuthError(
          err instanceof Error ? err.message : 'Autentikasi lintas domain gagal.',
        );
        setProfile(null);
        setFirebaseUser(null);
        setStatus('UNAUTHENTICATED');
      }
    },
    [refreshProfile],
  );

  // 1. Handle ?code= query/hash parameter & verified postMessage handoff from adellatoto.web1337.net
  useEffect(() => {
    const { code, cleanedUrl } = initialLocationExtract.current;

    if (code) {
      initialLocationExtract.current = { code: null, cleanedUrl: null };
      if (cleanedUrl) {
        window.history.replaceState({}, document.title, cleanedUrl);
      }
      void redeemOneTimeCode(code);
    }

    const allowedOrigins = getAllowedParentOrigins();

    const handleMessage = (event: MessageEvent) => {
      if (!allowedOrigins.has(event.origin)) return;
      const payload = event.data as { type?: unknown; code?: unknown } | null;
      if (
        payload &&
        payload.type === 'ADELLATOTO_AUTH_CODE' &&
        typeof payload.code === 'string'
      ) {
        void redeemOneTimeCode(payload.code);
      }
    };

    window.addEventListener('message', handleMessage);

    if (!code) {
      const targetWindow =
        window.opener && window.opener !== window
          ? window.opener
          : window.parent !== window
            ? window.parent
            : null;
      if (targetWindow) {
        for (const origin of allowedOrigins) {
          try {
            targetWindow.postMessage(
              { type: 'ADELLATOTO_REQUEST_AUTH_CODE' },
              origin,
            );
          } catch {
            // ignore cross-origin postMessage rejection
          }
        }
      }
    }

    return () => window.removeEventListener('message', handleMessage);
  }, [redeemOneTimeCode]);

  // 2. Listen to Firebase Auth state persistence across page refreshes
  useEffect(() => {
    const client = getFirebaseClient();
    if (!client) {
      setStatus('CONFIG_MISSING');
      return;
    }

    const unsubscribe = onAuthStateChanged(client.auth, async (user) => {
      // Ignore cached user events while a fresh ?code= exchange is actively switching accounts
      if (pendingInitialExchangeRef.current || inFlightCodeRef.current) {
        return;
      }

      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setStatus('UNAUTHENTICATED');
        return;
      }

      await refreshProfile(user);
    });

    return () => unsubscribe();
  }, [refreshProfile]);

  // 3. Real-time Firebase RTDB listener on users/{uid}/saldo when authenticated
  useEffect(() => {
    const client = getFirebaseClient();
    if (!client || !firebaseUser) return;

    const uid = firebaseUser.uid;
    const saldoPath = `users/${uid}/saldo`;
    const saldoRef = ref(client.db, saldoPath);

    const unsubscribe = onValue(
      saldoRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          setProfile((prev) => {
            if (!prev || prev.uid !== uid) return prev;
            if (prev.saldoSource === 'backend_api' && prev.saldo !== null) {
              return prev;
            }
            return {
              ...prev,
              saldo: null,
              saldoStatus: 'MISSING',
              saldoError: `Data saldo tidak ditemukan pada ${saldoPath}.`,
              saldoErrorCode: 'SALDO_PATH_MISSING',
            };
          });
          return;
        }

        const parsed = parseClientSaldo(snapshot.val());
        if (parsed === null) {
          setProfile((prev) => {
            if (!prev || prev.uid !== uid) return prev;
            return {
              ...prev,
              saldo: null,
              saldoStatus: 'ERROR',
              saldoError: `Format saldo pada ${saldoPath} tidak dapat dibaca.`,
              saldoErrorCode: 'INVALID_SALDO_FORMAT',
            };
          });
          return;
        }

        setProfile((prev) => {
          if (!prev || prev.uid !== uid) {
            return {
              uid,
              email: firebaseUser.email ?? null,
              displayName:
                firebaseUser.displayName ??
                firebaseUser.email?.split('@')[0] ??
                'Member ADELLATOTO',
              saldo: parsed,
              saldoStatus: 'SYNCED',
              saldoError: null,
              saldoErrorCode: null,
              saldoPath,
              saldoSource: 'rtdb_listener',
              freeSpins: 0,
              freeSpinBet: 0,
            };
          }
          return {
            ...prev,
            saldo: parsed,
            saldoStatus: 'SYNCED',
            saldoError: null,
            saldoErrorCode: null,
            saldoPath,
            saldoSource: 'rtdb_listener',
          };
        });
      },
      (err) => {
        const code =
          err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
            ? err.code
            : 'PERMISSION_DENIED';
        setProfile((prev) => {
          if (!prev || prev.uid !== uid) return prev;
          // If backend Admin SDK already returned verified saldo, keep working; otherwise show clear RTDB error
          if (!backendSaldoFailedRef.current && prev.saldoStatus === 'SYNCED' && prev.saldo !== null) {
            return prev;
          }
          return {
            ...prev,
            saldo: null,
            saldoStatus: 'ERROR',
            saldoError: `Gagal membaca ${saldoPath} dari Firebase Realtime Database (${code}).`,
            saldoErrorCode: code,
          };
        });
      },
    );

    return () => unsubscribe();
  }, [firebaseUser]);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    const user = firebaseUser ?? getFirebaseClient()?.auth.currentUser;
    if (!user) return null;
    return user.getIdToken();
  }, [firebaseUser]);

  const redirectToAdellatoto = useCallback(() => {
    window.location.replace(buildAdellatotoReturnUrl());
  }, []);

  const logoutToAdellatoto = useCallback(async () => {
    const client = getFirebaseClient();
    if (client) {
      await signOut(client.auth);
    }
    setFirebaseUser(null);
    setProfile(null);
    setAuthError(null);
    setAuthErrorCode(null);
    window.location.replace(ADELLATOTO_MAIN_URL);
  }, []);

  const updateLocalSaldoFromServer = useCallback(
    (nextSaldo: number, nextFreeSpins?: number, nextFreeSpinBet?: number) => {
      setProfile((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          saldo: nextSaldo,
          saldoStatus: 'SYNCED',
          saldoError: null,
          saldoErrorCode: null,
          freeSpins: nextFreeSpins ?? prev.freeSpins,
          freeSpinBet: nextFreeSpinBet ?? prev.freeSpinBet,
        };
      });
    },
    [],
  );

  return {
    status,
    firebaseUser,
    profile,
    authError,
    authErrorCode,
    getIdToken,
    refreshProfile,
    redirectToAdellatoto,
    logoutToAdellatoto,
    updateLocalSaldoFromServer,
    adellatotoReturnUrl: buildAdellatotoReturnUrl(),
  };
}
