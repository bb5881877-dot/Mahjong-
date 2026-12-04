import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import {
  createApiApp,
  parseSaldoStrict,
  parseSaldoValue,
  type AuthServiceAdapter,
  type DatabaseServiceAdapter,
  type ExchangeCodeRecord,
  type MahjongUserState,
  type SpinLedgerEntry,
} from '../server/app.ts';

function createInMemoryFirebaseTestHarness() {
  const usersSaldo = new Map<string, number | string>([
    ['uid_adella_001', 100_000],
    ['uid_string_saldo', '250.000'],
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
      'idtoken_missing_saldo',
      { uid: 'uid_missing_saldo', email: 'nosaldo@adellatoto.web1337.net', name: 'No Saldo' },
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
    async getUserSaldoRecord(uid) {
      if (!usersSaldo.has(uid)) {
        return { exists: false, saldo: null };
      }
      const parsed = parseSaldoStrict(usersSaldo.get(uid));
      if (parsed === null) {
        throw new Error(`Format saldo tidak valid pada users/${uid}/saldo`);
      }
      return { exists: true, saldo: parsed };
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

test('Multi-user SSO isolation: User A and User B each receive their own UID and saldo', async () => {
  const harness = createInMemoryFirebaseTestHarness();
  const srv = await startTestServer(harness);

  try {
    // User A flow
    const exA = await fetch(`${srv.baseUrl}/api/auth/exchange-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://adellatoto.web1337.net',
        Authorization: 'Bearer idtoken_user_001',
      },
    });
    assert.equal(exA.status, 200);
    const { code: codeA } = (await exA.json()) as { code: string };

    const redeemA = await fetch(`${srv.baseUrl}/api/auth/redeem-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: codeA }),
    });
    assert.equal(redeemA.status, 200);
    const redeemDataA = (await redeemA.json()) as { customToken: string; uid: string };
    assert.equal(redeemDataA.uid, 'uid_adella_001');
    assert.equal(redeemDataA.customToken, 'custom_token_for_uid_adella_001');

    // Replay with User A code rejected
    const replayA = await fetch(`${srv.baseUrl}/api/auth/redeem-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: codeA }),
    });
    assert.equal(replayA.status, 401);

    // User B flow
    const exB = await fetch(`${srv.baseUrl}/api/auth/exchange-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://adellatoto.web1337.net',
        Authorization: 'Bearer idtoken_string_user',
      },
    });
    assert.equal(exB.status, 200);
    const { code: codeB } = (await exB.json()) as { code: string };

    const redeemB = await fetch(`${srv.baseUrl}/api/auth/redeem-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: codeB }),
    });
    assert.equal(redeemB.status, 200);
    const redeemDataB = (await redeemB.json()) as { customToken: string; uid: string };
    assert.equal(redeemDataB.uid, 'uid_string_saldo');
    assert.equal(redeemDataB.customToken, 'custom_token_for_uid_string_saldo');

    // Verify User A profile & saldo (100,000)
    const profA = await fetch(`${srv.baseUrl}/api/user/profile`, {
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_user_001',
      },
    });
    assert.equal(profA.status, 200);
    const dataA = (await profA.json()) as {
      uid: string;
      saldo: number | null;
      saldoExists: boolean;
      saldoPath: string;
    };
    assert.equal(dataA.uid, 'uid_adella_001');
    assert.equal(dataA.saldoExists, true);
    assert.equal(dataA.saldoPath, 'users/uid_adella_001/saldo');
    assert.equal(dataA.saldo, 100_000);

    // Verify User B profile & formatted string saldo ("250.000" -> 250,000)
    const profB = await fetch(`${srv.baseUrl}/api/user/profile`, {
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_string_user',
      },
    });
    assert.equal(profB.status, 200);
    const dataB = (await profB.json()) as {
      uid: string;
      saldo: number | null;
      saldoExists: boolean;
      saldoPath: string;
    };
    assert.equal(dataB.uid, 'uid_string_saldo');
    assert.equal(dataB.saldoExists, true);
    assert.equal(dataB.saldoPath, 'users/uid_string_saldo/saldo');
    assert.equal(dataB.saldo, 250_000);

    // Spin as User A: only User A's users/uid_adella_001/saldo changes, User B remains 250,000
    const spinA = await fetch(`${srv.baseUrl}/api/game/spin`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_user_001',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ gameMode: 'mahjong-ways', betAmount: 2000 }),
    });
    assert.equal(spinA.status, 200);
    const spinResA = (await spinA.json()) as {
      balanceBefore: number;
      balanceAfter: number;
      outcome: { totalWin: number };
    };
    assert.equal(spinResA.balanceBefore, 100_000);
    assert.equal(spinResA.balanceAfter, 100_000 - 2000 + spinResA.outcome.totalWin);
    assert.equal(harness.usersSaldo.get('uid_adella_001'), spinResA.balanceAfter);
    assert.equal(harness.usersSaldo.get('uid_string_saldo'), '250.000');

    // Spin as User B: only User B's users/uid_string_saldo/saldo changes
    const spinB = await fetch(`${srv.baseUrl}/api/game/spin`, {
      method: 'POST',
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_string_user',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ gameMode: '1024-cara', betAmount: 4000 }),
    });
    assert.equal(spinB.status, 200);
    const spinResB = (await spinB.json()) as {
      balanceBefore: number;
      balanceAfter: number;
      outcome: { totalWin: number };
    };
    assert.equal(spinResB.balanceBefore, 250_000);
    assert.equal(spinResB.balanceAfter, 250_000 - 4000 + spinResB.outcome.totalWin);
    assert.equal(harness.usersSaldo.get('uid_string_saldo'), spinResB.balanceAfter);
    assert.equal(harness.usersSaldo.get('uid_adella_001'), spinResA.balanceAfter);

    // Missing saldo path returns saldoExists: false and saldo: null (never silently 0)
    const profMissing = await fetch(`${srv.baseUrl}/api/user/profile`, {
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_missing_saldo',
      },
    });
    assert.equal(profMissing.status, 200);
    const missingData = (await profMissing.json()) as {
      uid: string;
      saldo: number | null;
      saldoExists: boolean;
      saldoPath: string;
    };
    assert.equal(missingData.uid, 'uid_missing_saldo');
    assert.equal(missingData.saldoExists, false);
    assert.equal(missingData.saldo, null);
    assert.equal(missingData.saldoPath, 'users/uid_missing_saldo/saldo');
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
    const unauthProfile = await fetch(`${srv.baseUrl}/api/user/profile`, {
      headers: { Origin: 'https://mahjong2-mauve.vercel.app' },
    });
    assert.equal(unauthProfile.status, 401);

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
    assert.equal(spinData.balanceBefore, 100_000);
    assert.equal(
      spinData.balanceAfter,
      100_000 - 2000 + spinData.outcome.totalWin,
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
