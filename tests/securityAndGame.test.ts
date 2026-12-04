import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import {
  createApiApp,
  parseSaldoValue,
  type AuthServiceAdapter,
  type DatabaseServiceAdapter,
  type ExchangeCodeRecord,
  type MahjongUserState,
  type SpinLedgerEntry,
} from '../server/app.ts';

function createInMemoryFirebaseTestHarness() {
  const usersSaldo = new Map<string, number | string>([
    ['uid_adella_001', 250_000],
    ['uid_string_saldo', '175000'],
    ['uid_other_999', 9_000_000],
  ]);
  const mahjongStates = new Map<string, MahjongUserState>();
  const exchangeCodes = new Map<string, ExchangeCodeRecord>();
  const ledger = new Map<string, SpinLedgerEntry[]>();
  let currentTime = 1_796_384_000_000;

  const validTokens = new Map<string, { uid: string; email: string; name: string }>([
    [
      'idtoken_user_001',
      { uid: 'uid_adella_001', email: 'player1@adellatoto.web1337.net', name: 'Player One' },
    ],
    [
      'idtoken_string_user',
      { uid: 'uid_string_saldo', email: 'player2@adellatoto.web1337.net', name: 'Player Two' },
    ],
    [
      'idtoken_other_999',
      { uid: 'uid_other_999', email: 'whale@adellatoto.web1337.net', name: 'Whale' },
    ],
  ]);

  const authAdapter: AuthServiceAdapter = {
    async verifyIdToken(token: string) {
      const user = validTokens.get(token);
      if (!user) {
        const err = new Error('Invalid Firebase ID token') as Error & { code?: string };
        err.code = 'auth/argument-error';
        throw err;
      }
      return user;
    },
    async createCustomToken(uid: string) {
      return `custom_token_for_${uid}`;
    },
    async getUser(uid: string) {
      const match = Array.from(validTokens.values()).find((u) => u.uid === uid);
      return {
        uid,
        email: match?.email,
        displayName: match?.name,
      };
    },
  };

  const dbAdapter: DatabaseServiceAdapter = {
    async createExchangeCode(codeHash, payload) {
      exchangeCodes.set(codeHash, payload);
    },
    async consumeExchangeCode(codeHash) {
      const rec = exchangeCodes.get(codeHash);
      if (!rec || rec.used || currentTime > rec.expiresAt) {
        return null;
      }
      const consumed: ExchangeCodeRecord = { ...rec, used: true, usedAt: currentTime };
      exchangeCodes.set(codeHash, consumed);
      return consumed;
    },
    async getUserSaldo(uid) {
      return parseSaldoValue(usersSaldo.get(uid));
    },
    async getMahjongState(uid) {
      return mahjongStates.get(uid) ?? { freeSpins: 0, freeSpinBet: 0 };
    },
    async deductSaldoAtomically(uid, amount) {
      const current = parseSaldoValue(usersSaldo.get(uid));
      if (current < amount) {
        return { ok: false, balance: current };
      }
      const after = current - amount;
      usersSaldo.set(uid, after);
      return { ok: true, balanceBefore: current, balanceAfter: after };
    },
    async creditSaldoAtomically(uid, amount) {
      const current = parseSaldoValue(usersSaldo.get(uid));
      const after = current + amount;
      usersSaldo.set(uid, after);
      return { balanceBefore: current, balanceAfter: after };
    },
    async consumeFreeSpinAtomically(uid) {
      const state = mahjongStates.get(uid);
      if (!state || state.freeSpins <= 0 || state.freeSpinBet <= 0) {
        return { ok: false };
      }
      const remainingFreeSpins = state.freeSpins - 1;
      const freeSpinBet = state.freeSpinBet;
      mahjongStates.set(uid, {
        freeSpins: remainingFreeSpins,
        freeSpinBet: remainingFreeSpins > 0 ? freeSpinBet : 0,
      });
      return { ok: true, remainingFreeSpins, freeSpinBet };
    },
    async addFreeSpinsAtomically(uid, addCount, betAmount) {
      const prev = mahjongStates.get(uid) ?? { freeSpins: 0, freeSpinBet: 0 };
      const next: MahjongUserState = {
        freeSpins: prev.freeSpins + addCount,
        freeSpinBet: prev.freeSpins > 0 ? prev.freeSpinBet : betAmount,
      };
      mahjongStates.set(uid, next);
      return next;
    },
    async recordSpinTransaction(uid, _spinId, entry) {
      const arr = ledger.get(uid) ?? [];
      arr.unshift(entry);
      ledger.set(uid, arr);
    },
    async getSpinHistory(uid, limit = 20) {
      return (ledger.get(uid) ?? []).slice(0, limit);
    },
  };

  return {
    authAdapter,
    dbAdapter,
    usersSaldo,
    advanceTime: (ms: number) => {
      currentTime += ms;
    },
    now: () => currentTime,
  };
}

async function startTestServer(harness?: ReturnType<typeof createInMemoryFirebaseTestHarness>) {
  const app = createApiApp(
    harness
      ? {
          authAdapter: harness.authAdapter,
          dbAdapter: harness.dbAdapter,
          now: harness.now,
          randomInt: (min, max) => crypto.randomInt(min, max),
        }
      : {},
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}

test('CORS preflight from adellatoto.web1337.net succeeds and blocks unknown origins', async () => {
  const harness = createInMemoryFirebaseTestHarness();
  const srv = await startTestServer(harness);

  try {
    const preflightAllowed = await fetch(`${srv.baseUrl}/api/auth/exchange-code`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://adellatoto.web1337.net',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Authorization, Content-Type',
      },
    });
    assert.equal(preflightAllowed.status, 204);
    assert.equal(
      preflightAllowed.headers.get('access-control-allow-origin'),
      'https://adellatoto.web1337.net',
    );
    assert.equal(
      preflightAllowed.headers.get('access-control-allow-credentials'),
      'true',
    );

    const preflightBlocked = await fetch(`${srv.baseUrl}/api/auth/exchange-code`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://unauthorized-domain.example',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(preflightBlocked.status, 403);
    const blockedJson = (await preflightBlocked.json()) as { errorCode: string };
    assert.equal(blockedJson.errorCode, 'ORIGIN_NOT_ALLOWED');
  } finally {
    await srv.close();
  }
});

test('Cross-domain SSO exchange, single-use code, UID recognition, and numeric/string saldo sync', async () => {
  const harness = createInMemoryFirebaseTestHarness();
  const srv = await startTestServer(harness);

  try {
    // 1. Main website (adellatoto.web1337.net) requests short-lived exchange code
    const exRes = await fetch(`${srv.baseUrl}/api/auth/exchange-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://adellatoto.web1337.net',
        Authorization: 'Bearer idtoken_user_001',
      },
    });
    assert.equal(exRes.status, 200);
    const exData = (await exRes.json()) as { code: string; expiresInSeconds: number };
    assert.match(exData.code, /^[a-f0-9]{64}$/);
    assert.equal(exData.expiresInSeconds, 60);

    // 2. Game domain (mahjong2-mauve.vercel.app) redeems code -> gets Firebase custom token for same UID
    const redeemRes = await fetch(`${srv.baseUrl}/api/auth/redeem-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: exData.code }),
    });
    assert.equal(redeemRes.status, 200);
    const redeemData = (await redeemRes.json()) as { customToken: string; uid: string };
    assert.equal(redeemData.uid, 'uid_adella_001');
    assert.equal(redeemData.customToken, 'custom_token_for_uid_adella_001');

    // 3. Replay attack with the same single-use code must fail (401)
    const replayRes = await fetch(`${srv.baseUrl}/api/auth/redeem-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: exData.code }),
    });
    assert.equal(replayRes.status, 401);
    const replayErr = (await replayRes.json()) as { errorCode: string };
    assert.equal(replayErr.errorCode, 'EXCHANGE_CODE_USED_OR_EXPIRED');

    // 4. Session & profile endpoints return exact UID and saldo
    const sessionRes = await fetch(`${srv.baseUrl}/api/auth/session`, {
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_user_001',
      },
    });
    assert.equal(sessionRes.status, 200);
    const sessionData = (await sessionRes.json()) as {
      authenticated: boolean;
      uid: string;
      saldo: number;
    };
    assert.equal(sessionData.authenticated, true);
    assert.equal(sessionData.uid, 'uid_adella_001');
    assert.equal(sessionData.saldo, 250_000);

    // 5. String-encoded saldo in RTDB ("175000") parses cleanly to 175000
    const strProfileRes = await fetch(`${srv.baseUrl}/api/user/profile`, {
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_string_user',
      },
    });
    assert.equal(strProfileRes.status, 200);
    const strProfile = (await strProfileRes.json()) as { saldo: number };
    assert.equal(strProfile.saldo, 175_000);
  } finally {
    await srv.close();
  }
});

test('Expired exchange code is rejected after 60s TTL', async () => {
  const harness = createInMemoryFirebaseTestHarness();
  const srv = await startTestServer(harness);

  try {
    const exRes = await fetch(`${srv.baseUrl}/api/auth/exchange-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://adellatoto.web1337.net',
        Authorization: 'Bearer idtoken_user_001',
      },
    });
    const { code } = (await exRes.json()) as { code: string };

    harness.advanceTime(61_000);

    const redeemRes = await fetch(`${srv.baseUrl}/api/auth/redeem-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code }),
    });
    assert.equal(redeemRes.status, 401);
  } finally {
    await srv.close();
  }
});

test('Unauthenticated users, disallowed origins, and forged UID/saldo payloads are blocked', async () => {
  const harness = createInMemoryFirebaseTestHarness();
  const srv = await startTestServer(harness);

  try {
    const unauthSpin = await fetch(`${srv.baseUrl}/api/game/spin`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        uid: 'uid_other_999',
        saldo: 999_999_999,
        gameMode: 'mahjong-ways',
        betAmount: 2000,
      }),
    });
    assert.equal(unauthSpin.status, 401);

    const spoofSpin = await fetch(`${srv.baseUrl}/api/game/spin`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_user_001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        uid: 'uid_other_999',
        saldo: 9_000_000,
        gameMode: 'mahjong-ways',
        betAmount: 2000,
      }),
    });
    assert.equal(spoofSpin.status, 200);
    const spinData = (await spoofSpin.json()) as {
      balanceBefore: number;
      balanceAfter: number;
      outcome: { totalWin: number };
    };
    assert.equal(harness.usersSaldo.get('uid_other_999'), 9_000_000);
    assert.equal(spinData.balanceBefore, 250_000);
    assert.equal(
      spinData.balanceAfter,
      250_000 - 2000 + spinData.outcome.totalWin,
    );
    assert.equal(harness.usersSaldo.get('uid_adella_001'), spinData.balanceAfter);
  } finally {
    await srv.close();
  }
});

test('Backend rejects invalid bet amounts and insufficient saldo cleanly', async () => {
  const harness = createInMemoryFirebaseTestHarness();
  harness.usersSaldo.set('uid_adella_001', 1000);
  const srv = await startTestServer(harness);

  try {
    const badBet = await fetch(`${srv.baseUrl}/api/game/spin`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_user_001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ gameMode: '1024-cara', betAmount: -5000 }),
    });
    assert.equal(badBet.status, 400);

    const lowSaldo = await fetch(`${srv.baseUrl}/api/game/spin`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_user_001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ gameMode: '1024-cara', betAmount: 2000 }),
    });
    assert.equal(lowSaldo.status, 400);
    assert.equal(harness.usersSaldo.get('uid_adella_001'), 1000);
  } finally {
    await srv.close();
  }
});
