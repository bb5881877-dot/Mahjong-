import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithCustomToken,
  signOut,
  type User,
} from 'firebase/auth';
import { onValue, ref } from 'firebase/database';
import {
  ADELLATOTO_MAIN_URL,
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

export function useAdellatotoAuth() {
  const [status, setStatus] = useState<AuthStatus>(
    isFirebaseClientConfigured() ? 'INITIALIZING' : 'CONFIG_MISSING',
  );
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AdellatotoUserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const redeemOneTimeCode = useCallback(async (rawCode: string) => {
    const client = getFirebaseClient();
    if (!client) {
      setAuthError('Konfigurasi Firebase Client (VITE_FIREBASE_API_KEY) belum diisi.');
      setStatus('CONFIG_MISSING');
      return;
    }

    setStatus('AUTHENTICATING');
    setAuthError(null);

    try {
      const response = await fetch('/api/auth/redeem-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: rawCode }),
      });

      const data = (await response.json()) as {
        customToken?: string;
        error?: string;
      };

      if (!response.ok || !data.customToken) {
        throw new Error(data.error || 'Gagal menukar kode login ADELLATOTO.');
      }

      await signInWithCustomToken(client.auth, data.customToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Autentikasi lintas domain gagal.',
      );
      setStatus('UNAUTHENTICATED');
    }
  }, []);

  const refreshProfile = useCallback(async (userOverride?: User | null) => {
    const client = getFirebaseClient();
    const user = userOverride ?? client?.auth.currentUser;
    if (!user) return;

    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/user/profile', {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = (await res.json()) as AdellatotoUserProfile & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat saldo pengguna.');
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
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Gagal menyinkronkan profil ADELLATOTO.',
      );
    }
  }, []);

  // 1. Handle ?code= query parameter & verified postMessage handoff from adellatoto.web1337.net
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');

    if (code) {
      // Strip one-time code from URL immediately to prevent leakage
      params.delete('code');
      const cleanedSearch = params.toString();
      const newUrl = `${window.location.pathname}${cleanedSearch ? `?${cleanedSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, document.title, newUrl);
      void redeemOneTimeCode(code);
    }

    const handleMessage = (event: MessageEvent) => {
      const allowedMainOrigin = new URL(ADELLATOTO_MAIN_URL).origin;
      if (event.origin !== allowedMainOrigin) return;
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
        setStatus((prev) => (prev === 'AUTHENTICATING' ? prev : 'UNAUTHENTICATED'));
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
        const val = snapshot.val();
        if (typeof val === 'number' && Number.isFinite(val)) {
          setProfile((prev) =>
            prev ? { ...prev, saldo: Math.max(0, Math.floor(val)) } : prev,
          );
        }
      },
      () => {
        // Ignore RTDB read listener error if rules restrict direct read; API still syncs saldo
      },
    );

    return () => unsubscribe();
  }, [firebaseUser]);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!firebaseUser) return null;
    return firebaseUser.getIdToken();
  }, [firebaseUser]);

  const redirectToAdellatotoLogin = useCallback(() => {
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
    getIdToken,
    refreshProfile,
    redirectToAdellatotoLogin,
    logoutSession,
    updateLocalSaldoFromServer,
    redeemOneTimeCode,
  };
}
