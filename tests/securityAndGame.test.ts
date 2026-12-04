import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import {
  createApiApp,
  type AuthServiceAdapter,
  type DatabaseServiceAdapter,
  type ExchangeCodeRecord,
  type MahjongUserState,
  type SpinLedgerEntry,
} from '../server/app.ts';

function createInMemoryFirebaseTestHarness() {
  const usersSaldo = new Map<string, number>([
    ['uid_adella_001', 250_000],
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
      'idtoken_other_999',
      { uid: 'uid_other_999', email: 'whale@adellatoto.web1337.net', name: 'Whale' },
    ],
  ]);

  const authAdapter: AuthServiceAdapter = {
    async verifyIdToken(token: string) {
      const user = validTokens.get(token);
      if (!user) {
        throw new Error('Invalid Firebase ID token');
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
      return usersSaldo.get(uid) ?? 0;
    },
    async getMahjongState(uid) {
      return mahjongStates.get(uid) ?? { freeSpins: 0, freeSpinBet: 0 };
    },
    async deductSaldoAtomically(uid, amount) {
      const current = usersSaldo.get(uid) ?? 0;
      if (current < amount) {
        return { ok: false, balance: current };
      }
      const after = current - amount;
      usersSaldo.set(uid, after);
      return { ok: true, balanceBefore: current, balanceAfter: after };
    },
    async creditSaldoAtomically(uid, amount) {
      const current = usersSaldo.get(uid) ?? 0;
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

async function startTestServer(harness: ReturnType<typeof createInMemoryFirebaseTestHarness>) {
  const app = createApiApp({
    authAdapter: harness.authAdapter,
    dbAdapter: harness.dbAdapter,
    now: harness.now,
    randomInt: (min, max) => crypto.randomInt(min, max),
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('Cross-domain SSO exchange, single-use code, UID recognition, and balance sync', async () => {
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
    assert.equal(exRes.headers.get('access-control-allow-origin'), 'https://adellatoto.web1337.net');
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

    // 4. Profile & saldo match users/{uid}/saldo
    const profileRes = await fetch(`${srv.baseUrl}/api/user/profile`, {
      headers: {
        Origin: 'https://mahjong2-mauve.vercel.app',
        Authorization: 'Bearer idtoken_user_001',
      },
    });
    assert.equal(profileRes.status, 200);
    const profile = (await profileRes.json()) as { uid: string; saldo: number };
    assert.equal(profile.uid, 'uid_adella_001');
    assert.equal(profile.saldo, 250_000);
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

    // Advance clock past 60s TTL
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
    // Disallowed origin blocked with 403
    const evilRes = await fetch(`${srv.baseUrl}/api/auth/redeem-code`, {
      method: 'POST',
      headers: {
        Origin: 'https://evil-attacker.example',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: 'a'.repeat(64) }),
    });
    assert.equal(evilRes.status, 403);

    // Unauthenticated spin rejected with 401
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

    // Authenticated user attempting to spoof another uid or saldo in body cannot touch uid_other_999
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
    // Verify uid_other_999 balance was untouched and uid_adella_001 balance (250,000) was used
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
    // Arbitrary negative or non-denominated bet rejected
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

    // Bet exceeding saldo (2000 > 1000) rejected cleanly without altering saldo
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
