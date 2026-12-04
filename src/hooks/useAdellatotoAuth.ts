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

export interface AdellatotoUserProfile {
  uid: string;
  email: string | null;
  displayName: string;
  saldo: number;
  freeSpins: number;
  freeSpinBet: number;
}

export type AuthStatus =
  | 'INITIALIZING'
  | 'UNAUTHENTICATED'
  | 'AUTHENTICATING'
  | 'AUTHENTICATED'
  | 'CONFIG_MISSING';

function parseClientSaldo(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(0, Math.floor(val));
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val.trim());
    if (Number.isFinite(num)) {
      return Math.max(0, Math.floor(num));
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

export function useAdellatotoAuth() {
  const [status, setStatus] = useState<AuthStatus>(
    isFirebaseClientConfigured() ? 'INITIALIZING' : 'CONFIG_MISSING',
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AdellatotoUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const inFlightCodeRef = useRef<string | null>(null);

  const redeemOneTimeCode = useCallback(async (rawCode: string) => {
    const trimmedCode = rawCode.trim();
    if (!trimmedCode || inFlightCodeRef.current === trimmedCode) {
      return;
    }

    const client = getFirebaseClient();
    if (!client) {
      setAuthErrorCode('VITE_FIREBASE_API_KEY_MISSING');
      setAuthError(
        'Konfigurasi Firebase Client (VITE_FIREBASE_API_KEY) belum diisi di environment.',
      );
      setStatus('CONFIG_MISSING');
      return;
    }

    inFlightCodeRef.current = trimmedCode;
    setStatus('AUTHENTICATING');
    setAuthError(null);
    setAuthErrorCode(null);

    try {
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

      // Guarantee browserLocalPersistence is ready BEFORE signInWithCustomToken
      await ensureFirebasePersistence(client.auth);
      await signInWithCustomToken(client.auth, data.customToken);
    } catch (err) {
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
      setStatus((prev) =>
        client.auth.currentUser ? 'AUTHENTICATED' : prev === 'CONFIG_MISSING' ? 'CONFIG_MISSING' : 'UNAUTHENTICATED',
      );
    } finally {
      inFlightCodeRef.current = null;
    }
  }, []);

  const refreshProfile = useCallback(async (userOverride?: User | null) => {
    const client = getFirebaseClient();
    const user = userOverride ?? client?.auth.currentUser;
    if (!user) return;

    // Immediately reflect authenticated Firebase user even while saldo syncs
    setProfile((prev) =>
      prev && prev.uid === user.uid
        ? prev
        : {
            uid: user.uid,
            email: user.email ?? null,
            displayName:
              user.displayName ??
              user.email?.split('@')[0] ??
              'Member ADELLATOTO',
            saldo: 0,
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
      const data = (await res.json()) as AdellatotoUserProfile & {
        error?: string;
        errorCode?: string;
        detail?: string;
      };
      if (!res.ok) {
        setAuthErrorCode(data.errorCode || `HTTP_${res.status}`);
        throw new Error(
          data.detail
            ? `${data.error || 'Gagal memuat saldo pengguna.'} (${data.detail})`
            : data.error || 'Gagal memuat saldo pengguna.',
        );
      }

      setProfile({
        uid: data.uid,
        email: data.email,
        displayName: data.displayName,
        saldo: data.saldo,
        freeSpins: data.freeSpins,
        freeSpinBet: data.freeSpinBet,
      });
      setStatus('AUTHENTICATED');
      setAuthError(null);
      setAuthErrorCode(null);
    } catch (err) {
      // Keep user authenticated with their verified Firebase UID; surface sync diagnostic
      setStatus('AUTHENTICATED');
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan saldo ADELLATOTO.',
      );
    }
  }, []);

  // 1. Handle ?code= query/hash parameter & verified postMessage handoff from adellatoto.web1337.net
  useEffect(() => {
    const { code, cleanedUrl } = extractExchangeCodeFromLocation();

    if (code) {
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

    // If opened inside iframe or via window.open from ADELLATOTO without ?code=, request SSO handoff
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
            // ignore cross-origin postMessage restrictions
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
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setStatus((prev) =>
          prev === 'AUTHENTICATING' || inFlightCodeRef.current
            ? 'AUTHENTICATING'
            : 'UNAUTHENTICATED',
        );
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

    const saldoRef = ref(client.db, `users/${firebaseUser.uid}/saldo`);
    const unsubscribe = onValue(
      saldoRef,
      (snapshot) => {
        const parsed = parseClientSaldo(snapshot.val());
        if (parsed !== null) {
          setProfile((prev) => (prev ? { ...prev, saldo: parsed } : prev));
        }
      },
      () => {
        // Fallback smoothly to backend /api/user/profile polling if RTDB client rules restrict direct read
      },
    );

    return () => unsubscribe();
  }, [firebaseUser]);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    const user = firebaseUser ?? getFirebaseClient()?.auth.currentUser;
    if (!user) return null;
    return user.getIdToken();
  }, [firebaseUser]);

  const redirectToAdellatotoLogin = useCallback(() => {
    // If opened from ADELLATOTO opener/parent tab, attempt seamless postMessage handshake first
    const allowedOrigins = getAllowedParentOrigins();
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
          // ignore
        }
      }
    }

    const returnUrl = `${window.location.origin}${window.location.pathname}`;
    const target = new URL(ADELLATOTO_MAIN_URL);
    target.searchParams.set('game_redirect', returnUrl);
    window.location.assign(target.toString());
  }, []);

  const logoutSession = useCallback(async () => {
    const client = getFirebaseClient();
    if (!client) return;
    await signOut(client.auth);
    setProfile(null);
    setAuthError(null);
    setAuthErrorCode(null);
    setStatus('UNAUTHENTICATED');
  }, []);

  const updateLocalSaldoFromServer = useCallback(
    (nextSaldo: number, nextFreeSpins?: number, nextFreeSpinBet?: number) => {
      setProfile((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          saldo: nextSaldo,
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
    redirectToAdellatotoLogin,
    logoutSession,
    updateLocalSaldoFromServer,
    redeemOneTimeCode,
  };
}
