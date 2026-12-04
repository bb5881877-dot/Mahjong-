import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  ALLOWED_BETS,
  resolveSpinOutcome,
  type GameMode,
  type SpinOutcome,
} from '../src/shared/mahjongEngine.ts';
import {
  getFirebaseAdminContext,
  getFirebaseAdminStatus,
} from './firebaseAdmin.ts';

export interface DecodedAuthUser {
  uid: string;
  email?: string;
  name?: string;
}

export interface AuthServiceAdapter {
  verifyIdToken(idToken: string): Promise<DecodedAuthUser>;
  createCustomToken(uid: string, claims?: Record<string, unknown>): Promise<string>;
  getUser(uid: string): Promise<{ uid: string; email?: string; displayName?: string }>;
}

export interface DatabaseServiceAdapter {
  createExchangeCode(
    codeHash: string,
    payload: ExchangeCodeRecord,
  ): Promise<void>;
  consumeExchangeCode(codeHash: string): Promise<ExchangeCodeRecord | null>;
  getUserSaldo(uid: string): Promise<number>;
  getMahjongState(uid: string): Promise<MahjongUserState>;
  deductSaldoAtomically(
    uid: string,
    amount: number,
  ): Promise<{ ok: true; balanceBefore: number; balanceAfter: number } | { ok: false; balance: number }>;
  creditSaldoAtomically(
    uid: string,
    amount: number,
  ): Promise<{ balanceBefore: number; balanceAfter: number }>;
  consumeFreeSpinAtomically(
    uid: string,
  ): Promise<{ ok: true; remainingFreeSpins: number; freeSpinBet: number } | { ok: false }>;
  addFreeSpinsAtomically(
    uid: string,
    addCount: number,
    betAmount: number,
  ): Promise<MahjongUserState>;
  recordSpinTransaction(uid: string, spinId: string, entry: SpinLedgerEntry): Promise<void>;
  getSpinHistory(uid: string, limit?: number): Promise<SpinLedgerEntry[]>;
}

export interface ExchangeCodeRecord {
  uid: string;
  email: string | null;
  createdAt: number;
  expiresAt: number;
  used: boolean;
  usedAt?: number;
  origin: string;
}

export interface MahjongUserState {
  freeSpins: number;
  freeSpinBet: number;
}

export interface SpinLedgerEntry {
  spinId: string;
  uid: string;
  gameMode: GameMode;
  betAmount: number;
  isFreeSpin: boolean;
  totalWin: number;
  balanceBefore: number;
  balanceAfter: number;
  maxMultiplier: number;
  freeSpinsAwarded: number;
  timestamp: number;
}

export interface AppDependencies {
  authAdapter?: AuthServiceAdapter;
  dbAdapter?: DatabaseServiceAdapter;
  allowedOrigins?: string[];
  now?: () => number;
  randomInt?: (min: number, maxExclusive: number) => number;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://adellatoto.web1337.net',
  'https://mahjong2-mauve.vercel.app',
];

const EXCHANGE_CODE_TTL_MS = 60_000; // 60 seconds short-lived one-time code

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function buildAllowedOrigins(extra?: string[]): Set<string> {
  const origins = new Set<string>(DEFAULT_ALLOWED_ORIGINS);

  const envList = process.env.ALLOWED_ORIGINS?.split(',') || [];
  for (const item of envList) {
    const normalized = normalizeOrigin(item.trim());
    if (normalized) origins.add(normalized);
  }

  if (process.env.APP_URL) {
    const normalized = normalizeOrigin(process.env.APP_URL.trim());
    if (normalized) origins.add(normalized);
  }

  if (extra) {
    for (const item of extra) {
      const normalized = normalizeOrigin(item.trim());
      if (normalized) origins.add(normalized);
    }
  }

  return origins;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function createFirebaseAdapters(): {
  authAdapter: AuthServiceAdapter;
  dbAdapter: DatabaseServiceAdapter;
} | null {
  const ctx = getFirebaseAdminContext();
  if (!ctx) return null;

  const authAdapter: AuthServiceAdapter = {
    async verifyIdToken(idToken: string) {
      const decoded = await ctx.auth.verifyIdToken(idToken, true);
      return {
        uid: decoded.uid,
        email: decoded.email,
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
      };
    },
    async createCustomToken(uid: string, claims?: Record<string, unknown>) {
      return ctx.auth.createCustomToken(uid, claims);
    },
    async getUser(uid: string) {
      const user = await ctx.auth.getUser(uid);
      return {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
      };
    },
  };

  const dbAdapter: DatabaseServiceAdapter = {
    async createExchangeCode(codeHash, payload) {
      await ctx.db.ref(`_game_auth_codes/${codeHash}`).set(payload);
    },

    async consumeExchangeCode(codeHash) {
      const ref = ctx.db.ref(`_game_auth_codes/${codeHash}`);
      const now = Date.now();
      let consumedRecord: ExchangeCodeRecord | null = null;

      const result = await ref.transaction((current: unknown) => {
        if (!current || typeof current !== 'object') {
          return; // abort
        }
        const rec = current as ExchangeCodeRecord;
        if (rec.used || typeof rec.expiresAt !== 'number' || now > rec.expiresAt) {
          return; // abort
        }
        consumedRecord = { ...rec, used: true, usedAt: now };
        return consumedRecord;
      });

      if (!result.committed || !consumedRecord) {
        return null;
      }
      return consumedRecord;
    },

    async getUserSaldo(uid) {
      const snap = await ctx.db.ref(`users/${uid}/saldo`).once('value');
      const val = snap.val();
      if (typeof val === 'number' && Number.isFinite(val)) {
        return Math.max(0, Math.floor(val));
      }
      return 0;
    },

    async getMahjongState(uid) {
      const snap = await ctx.db.ref(`users/${uid}/mahjong_state`).once('value');
      const val = snap.val() as Partial<MahjongUserState> | null;
      return {
        freeSpins:
          typeof val?.freeSpins === 'number' && Number.isFinite(val.freeSpins)
            ? Math.max(0, Math.floor(val.freeSpins))
            : 0,
        freeSpinBet:
          typeof val?.freeSpinBet === 'number' && Number.isFinite(val.freeSpinBet)
            ? Math.max(0, Math.floor(val.freeSpinBet))
            : 0,
      };
    },

    async deductSaldoAtomically(uid, amount) {
      const ref = ctx.db.ref(`users/${uid}/saldo`);
      let balanceBefore = 0;
      let balanceAfter = 0;

      const tx = await ref.transaction((current: unknown) => {
        const numeric =
          typeof current === 'number' && Number.isFinite(current)
            ? Math.floor(current)
            : 0;
        balanceBefore = numeric;
        if (numeric < amount) {
          return; // abort transaction
        }
        balanceAfter = numeric - amount;
        return balanceAfter;
      });

      if (!tx.committed) {
        const latest = await this.getUserSaldo(uid);
        return { ok: false, balance: latest };
      }
      return { ok: true, balanceBefore, balanceAfter };
    },

    async creditSaldoAtomically(uid, amount) {
      const ref = ctx.db.ref(`users/${uid}/saldo`);
      let balanceBefore = 0;
      let balanceAfter = 0;

      const tx = await ref.transaction((current: unknown) => {
        const numeric =
          typeof current === 'number' && Number.isFinite(current)
            ? Math.floor(current)
            : 0;
        balanceBefore = numeric;
        balanceAfter = numeric + amount;
        return balanceAfter;
      });

      if (!tx.committed) {
        throw new Error('Failed to credit user balance atomically');
      }
      return { balanceBefore, balanceAfter };
    },

    async consumeFreeSpinAtomically(uid) {
      const ref = ctx.db.ref(`users/${uid}/mahjong_state`);
      let remainingFreeSpins = 0;
      let freeSpinBet = 0;

      const tx = await ref.transaction((current: unknown) => {
        if (!current || typeof current !== 'object') {
          return; // abort
        }
        const state = current as Partial<MahjongUserState>;
        const count =
          typeof state.freeSpins === 'number' ? Math.floor(state.freeSpins) : 0;
        const bet =
          typeof state.freeSpinBet === 'number' ? Math.floor(state.freeSpinBet) : 0;
        if (count <= 0 || bet <= 0) {
          return; // abort
        }
        remainingFreeSpins = count - 1;
        freeSpinBet = bet;
        return {
          freeSpins: remainingFreeSpins,
          freeSpinBet: remainingFreeSpins > 0 ? bet : 0,
        };
      });

      if (!tx.committed) {
        return { ok: false };
      }
      return { ok: true, remainingFreeSpins, freeSpinBet };
    },

    async addFreeSpinsAtomically(uid, addCount, betAmount) {
      const ref = ctx.db.ref(`users/${uid}/mahjong_state`);
      let nextState: MahjongUserState = { freeSpins: addCount, freeSpinBet: betAmount };

      await ref.transaction((current: unknown) => {
        const cur = (current as Partial<MahjongUserState> | null) || {};
        const prevCount =
          typeof cur.freeSpins === 'number' && Number.isFinite(cur.freeSpins)
            ? Math.max(0, Math.floor(cur.freeSpins))
            : 0;
        nextState = {
          freeSpins: prevCount + addCount,
          freeSpinBet: cur.freeSpinBet && prevCount > 0 ? cur.freeSpinBet : betAmount,
        };
        return nextState;
      });

      return nextState;
    },

    async recordSpinTransaction(uid, spinId, entry) {
      await ctx.db.ref(`game_transactions/${uid}/${spinId}`).set(entry);
    },

    async getSpinHistory(uid, limit = 20) {
      const snap = await ctx.db
        .ref(`game_transactions/${uid}`)
        .orderByChild('timestamp')
        .limitToLast(limit)
        .once('value');
      const raw = snap.val() as Record<string, SpinLedgerEntry> | null;
      if (!raw) return [];
      return Object.values(raw).sort((a, b) => b.timestamp - a.timestamp);
    },
  };

  return { authAdapter, dbAdapter };
}

function isSameRequestHost(origin: string, req: Request): boolean {
  const host = req.get('x-forwarded-host') || req.get('host');
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

export function createApiApp(deps: AppDependencies = {}) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const allowedOrigins = buildAllowedOrigins(deps.allowedOrigins);
  const nowFn = deps.now ?? (() => Date.now());
  const randomIntFn = deps.randomInt ?? ((min, max) => crypto.randomInt(min, max));

  const getAdapters = (): {
    authAdapter: AuthServiceAdapter;
    dbAdapter: DatabaseServiceAdapter;
  } | null => {
    if (deps.authAdapter && deps.dbAdapter) {
      return { authAdapter: deps.authAdapter, dbAdapter: deps.dbAdapter };
    }
    return createFirebaseAdapters();
  };

  // Strict CORS & Origin verification middleware for /api/*
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const originHeader = req.get('origin');

    if (originHeader) {
      const normalized = normalizeOrigin(originHeader);
      const isAllowed =
        normalized !== null &&
        (allowedOrigins.has(normalized) || isSameRequestHost(normalized, req));

      if (isAllowed && normalized) {
        res.setHeader('Access-Control-Allow-Origin', normalized);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, X-Requested-With',
        );
        res.setHeader('Access-Control-Allow-Credentials', 'true');
      } else if (req.method !== 'GET' || req.path !== '/health') {
        res.status(403).json({
          error: 'Origin tidak diizinkan mengakses API ADELLATOTO Mahjong.',
        });
        return;
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    // For state-changing routes, validate Referer if Origin was omitted
    if (req.method !== 'GET' && !originHeader) {
      const referer = req.get('referer');
      if (referer) {
        const refOrigin = normalizeOrigin(referer);
        const refAllowed =
          refOrigin !== null &&
          (allowedOrigins.has(refOrigin) || isSameRequestHost(refOrigin, req));
        if (!refAllowed) {
          res.status(403).json({ error: 'Referer tidak diizinkan.' });
          return;
        }
      }
    }

    next();
  });

  // Helper to verify Bearer Firebase ID Token
  async function authenticateRequest(
    req: Request,
    res: Response,
  ): Promise<{
    user: DecodedAuthUser;
    authAdapter: AuthServiceAdapter;
    dbAdapter: DatabaseServiceAdapter;
  } | null> {
    const adapters = getAdapters();
    if (!adapters) {
      const status = getFirebaseAdminStatus();
      res.status(503).json({
        error: 'Layanan autentikasi backend belum dikonfigurasi.',
        detail: status.reason,
      });
      return null;
    }

    const authHeader = req.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Autentikasi diperlukan. Silakan login melalui ADELLATOTO.',
      });
      return null;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      res.status(401).json({ error: 'Token sesi tidak ditemukan.' });
      return null;
    }

    try {
      const user = await adapters.authAdapter.verifyIdToken(idToken);
      return { user, ...adapters };
    } catch {
      res.status(401).json({
        error: 'Sesi Firebase tidak valid atau telah kedaluwarsa.',
      });
      return null;
    }
  }

  // Health & config status (safe public info only, no secrets)
  app.get('/api/health', (_req: Request, res: Response) => {
    const adminStatus = getFirebaseAdminStatus();
    const hasCustomAdapters = Boolean(deps.authAdapter && deps.dbAdapter);
    res.json({
      status: 'ok',
      firebaseAdminConfigured: hasCustomAdapters || adminStatus.configured,
      projectId: adminStatus.projectId,
      databaseURL: adminStatus.databaseURL,
      allowedOrigins: Array.from(allowedOrigins),
    });
  });

  /**
   * 1. Exchange Firebase ID Token (from main website adellatoto.web1337.net)
   *    into a short-lived (60s) single-use exchange code.
   */
  app.post('/api/auth/exchange-code', async (req: Request, res: Response) => {
    const authCtx = await authenticateRequest(req, res);
    if (!authCtx) return;

    const originHeader = req.get('origin') || req.get('referer') || 'same-origin';
    const rawCode = crypto.randomBytes(32).toString('hex');
    const codeHash = sha256Hex(rawCode);
    const createdAt = nowFn();

    const payload: ExchangeCodeRecord = {
      uid: authCtx.user.uid,
      email: authCtx.user.email ?? null,
      createdAt,
      expiresAt: createdAt + EXCHANGE_CODE_TTL_MS,
      used: false,
      origin: originHeader,
    };

    try {
      await authCtx.dbAdapter.createExchangeCode(codeHash, payload);
      res.json({
        code: rawCode,
        expiresInSeconds: Math.floor(EXCHANGE_CODE_TTL_MS / 1000),
      });
    } catch {
      res.status(500).json({ error: 'Gagal membuat kode pertukaran sesi.' });
    }
  });

  /**
   * 2. Redeem single-use exchange code for a Firebase Custom Token
   *    bound to the exact same Firebase UID as ADELLATOTO.
   */
  app.post('/api/auth/redeem-code', async (req: Request, res: Response) => {
    const adapters = getAdapters();
    if (!adapters) {
      const status = getFirebaseAdminStatus();
      res.status(503).json({
        error: 'Layanan autentikasi backend belum dikonfigurasi.',
        detail: status.reason,
      });
      return;
    }

    const code = (req.body as { code?: unknown } | undefined)?.code;
    if (typeof code !== 'string' || !/^[a-f0-9]{64}$/i.test(code.trim())) {
      res.status(400).json({ error: 'Format kode pertukaran tidak valid.' });
      return;
    }

    const codeHash = sha256Hex(code.trim());
    try {
      const record = await adapters.dbAdapter.consumeExchangeCode(codeHash);
      if (!record || nowFn() > record.expiresAt) {
        res.status(401).json({
          error: 'Kode login sudah digunakan atau telah kedaluwarsa.',
        });
        return;
      }

      const customToken = await adapters.authAdapter.createCustomToken(record.uid, {
        ssoSource: 'adellatoto',
      });

      res.json({
        customToken,
        uid: record.uid,
      });
    } catch {
      res.status(500).json({ error: 'Gagal memproses kode login ADELLATOTO.' });
    }
  });

  /**
   * 3. Fetch authenticated user profile & live saldo from users/{uid}/saldo
   */
  app.get('/api/user/profile', async (req: Request, res: Response) => {
    const authCtx = await authenticateRequest(req, res);
    if (!authCtx) return;

    try {
      const [userRecord, saldo, mahjongState] = await Promise.all([
        authCtx.authAdapter.getUser(authCtx.user.uid),
        authCtx.dbAdapter.getUserSaldo(authCtx.user.uid),
        authCtx.dbAdapter.getMahjongState(authCtx.user.uid),
      ]);

      res.json({
        uid: userRecord.uid,
        email: userRecord.email ?? null,
        displayName: userRecord.displayName ?? userRecord.email?.split('@')[0] ?? 'Member ADELLATOTO',
        saldo,
        freeSpins: mahjongState.freeSpins,
        freeSpinBet: mahjongState.freeSpinBet,
      });
    } catch {
      res.status(500).json({ error: 'Gagal mengambil data akun dan saldo dari Firebase.' });
    }
  });

  /**
   * 4. Fetch spin transaction history for authenticated UID only
   */
  app.get('/api/user/history', async (req: Request, res: Response) => {
    const authCtx = await authenticateRequest(req, res);
    if (!authCtx) return;

    try {
      const history = await authCtx.dbAdapter.getSpinHistory(authCtx.user.uid, 20);
      res.json({ history });
    } catch {
      res.status(500).json({ error: 'Gagal mengambil riwayat permainan.' });
    }
  });

  /**
   * 5. Server-validated Spin & Atomic Balance Transaction
   *    Never trusts UID or saldo from browser!
   */
  app.post('/api/game/spin', async (req: Request, res: Response) => {
    const authCtx = await authenticateRequest(req, res);
    if (!authCtx) return;

    const body = (req.body || {}) as {
      gameMode?: unknown;
      betAmount?: unknown;
    };

    const gameMode: GameMode | null =
      body.gameMode === 'mahjong-ways' || body.gameMode === '1024-cara'
        ? body.gameMode
        : null;

    if (!gameMode) {
      res.status(400).json({ error: 'Mode permainan tidak valid.' });
      return;
    }

    const requestedBet =
      typeof body.betAmount === 'number' && Number.isFinite(body.betAmount)
        ? Math.floor(body.betAmount)
        : NaN;

    if (!ALLOWED_BETS.includes(requestedBet)) {
      res.status(400).json({
        error: 'Nominal taruhan tidak valid.',
        allowedBets: ALLOWED_BETS,
      });
      return;
    }

    const uid = authCtx.user.uid;

    try {
      // Check & consume Free Spin first if available
      const freeSpinTx = await authCtx.dbAdapter.consumeFreeSpinAtomically(uid);
      let isFreeSpin = false;
      let effectiveBet = requestedBet;
      let balanceBefore = 0;
      let balanceAfterBet = 0;

      if (freeSpinTx.ok) {
        isFreeSpin = true;
        effectiveBet = freeSpinTx.freeSpinBet;
        balanceBefore = await authCtx.dbAdapter.getUserSaldo(uid);
        balanceAfterBet = balanceBefore;
      } else {
        const deduct = await authCtx.dbAdapter.deductSaldoAtomically(uid, requestedBet);
        if (!deduct.ok) {
          res.status(400).json({
            error: 'Saldo Anda tidak mencukupi untuk taruhan ini.',
            saldo: deduct.balance,
          });
          return;
        }
        balanceBefore = deduct.balanceBefore;
        balanceAfterBet = deduct.balanceAfter;
      }

      // Compute authoritative server-side spin outcome using CSPRNG
      const outcome: SpinOutcome = resolveSpinOutcome({
        gameMode,
        betAmount: effectiveBet,
        isFreeSpin,
        randomInt: randomIntFn,
      });

      let balanceAfter = balanceAfterBet;
      if (outcome.totalWin > 0) {
        const credit = await authCtx.dbAdapter.creditSaldoAtomically(
          uid,
          outcome.totalWin,
        );
        balanceAfter = credit.balanceAfter;
      }

      if (outcome.freeSpinsAwarded > 0) {
        await authCtx.dbAdapter.addFreeSpinsAtomically(
          uid,
          outcome.freeSpinsAwarded,
          effectiveBet,
        );
      }

      const updatedState = await authCtx.dbAdapter.getMahjongState(uid);
      const spinId = `spin_${nowFn()}_${crypto.randomBytes(4).toString('hex')}`;

      const ledgerEntry: SpinLedgerEntry = {
        spinId,
        uid,
        gameMode,
        betAmount: isFreeSpin ? 0 : effectiveBet,
        isFreeSpin,
        totalWin: outcome.totalWin,
        balanceBefore,
        balanceAfter,
        maxMultiplier: outcome.maxMultiplierReached,
        freeSpinsAwarded: outcome.freeSpinsAwarded,
        timestamp: nowFn(),
      };

      await authCtx.dbAdapter.recordSpinTransaction(uid, spinId, ledgerEntry);

      res.json({
        spinId,
        outcome,
        saldo: balanceAfter,
        balanceBefore,
        balanceAfter,
        freeSpins: updatedState.freeSpins,
        freeSpinBet: updatedState.freeSpinBet,
      });
    } catch {
      res.status(500).json({ error: 'Transaksi putaran gagal diproses di server.' });
    }
  });

  return app;
}
