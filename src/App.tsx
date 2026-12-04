import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Minus,
  Plus,
  Zap,
  RotateCw,
  Info,
  LogIn,
  LogOut,
  History,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  ALLOWED_BETS,
  BASE_MULTIPLIER_TRAIL,
  DEFAULT_BET,
  FREE_SPIN_MULTIPLIER_TRAIL,
  REEL_COUNT,
  createInitialPreviewGrid,
  formatIDR,
  resolveSpinOutcome,
  type GameMode,
  type SpinOutcome,
  type TileCell,
  type WinTier,
} from './shared/mahjongEngine';
import { useAdellatotoAuth } from './hooks/useAdellatotoAuth';
import { soundEngine } from './lib/soundEffects';
import { MahjongTile } from './components/MahjongTile';
import { PaytableModal } from './components/PaytableModal';
import {
  HistoryHeader,
  HistoryPanel,
  type SpinHistoryItem,
} from './components/HistoryPanel';

const TABLE_BG_URL = '/src/assets/images/mahjong_table_felt_1796384290583.jpg';
const CREST_IMG_URL = '/src/assets/images/adellatoto_mahjong_emblem_1796384291108.jpg';

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function browserRandomInt(min: number, maxExclusive: number): number {
  const range = maxExclusive - min;
  if (range <= 0) return min;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return min + (buf[0] % range);
}

function maskUid(uid: string): string {
  if (uid.length <= 10) return uid;
  return `${uid.slice(0, 6)}…${uid.slice(-4)}`;
}

export default function App() {
  const {
    status: authStatus,
    profile,
    authError,
    getIdToken,
    redirectToAdellatotoLogin,
    logoutSession,
    updateLocalSaldoFromServer,
  } = useAdellatotoAuth();

  const [gameMode, setGameMode] = useState<GameMode>('mahjong-ways');
  const [betIndex, setBetIndex] = useState<number>(() =>
    Math.max(0, ALLOWED_BETS.indexOf(DEFAULT_BET)),
  );
  const [grid, setGrid] = useState<TileCell[][]>(() =>
    createInitialPreviewGrid('mahjong-ways'),
  );
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinningReels, setSpinningReels] = useState<boolean[]>([
    false,
    false,
    false,
    false,
    false,
  ]);
  const [activeMultiplier, setActiveMultiplier] = useState(1);
  const [winningKeys, setWinningKeys] = useState<Set<string>>(new Set());
  const [transformingKeys, setTransformingKeys] = useState<Set<string>>(new Set());
  const [scatterKeys, setScatterKeys] = useState<Set<string>>(new Set());
  const [lastWin, setLastWin] = useState(0);
  const [stepBannerWin, setStepBannerWin] = useState<number | null>(null);
  const [winBannerTier, setWinBannerTier] = useState<WinTier>('NONE');
  const [freeSpinsAwardedNotice, setFreeSpinsAwardedNotice] = useState(0);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [turboMode, setTurboMode] = useState(false);
  const [autoSpinRemaining, setAutoSpinRemaining] = useState(0);
  const [paytableOpen, setPaytableOpen] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [gameNotice, setGameNotice] = useState<string | null>(null);

  // Isolated local simulation toggle (only when not logged into ADELLATOTO)
  const [demoMode, setDemoMode] = useState(false);
  const [demoSaldo, setDemoSaldo] = useState(1_000_000);
  const [demoFreeSpins, setDemoFreeSpins] = useState(0);
  const [demoFreeSpinBet, setDemoFreeSpinBet] = useState(0);

  const [historyItems, setHistoryItems] = useState<SpinHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [crestImgError, setCrestImgError] = useState(false);

  const isAuthenticated = authStatus === 'AUTHENTICATED' && profile !== null;
  const betAmount = ALLOWED_BETS[betIndex] ?? DEFAULT_BET;

  const activeSaldo = isAuthenticated
    ? profile.saldo
    : demoMode
      ? demoSaldo
      : 0;
  const activeFreeSpins = isAuthenticated
    ? profile.freeSpins
    : demoMode
      ? demoFreeSpins
      : 0;

  const autoSpinRef = useRef(autoSpinRemaining);
  autoSpinRef.current = autoSpinRemaining;

  const isSpinningRef = useRef(isSpinning);
  isSpinningRef.current = isSpinning;

  // Disable demo simulation automatically once real ADELLATOTO user signs in
  useEffect(() => {
    if (isAuthenticated && demoMode) {
      setDemoMode(false);
    }
  }, [isAuthenticated, demoMode]);

  const fetchHistory = useCallback(async () => {
    if (!isAuthenticated) return;
    setHistoryLoading(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetch('/api/user/history', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { history?: SpinHistoryItem[] };
        setHistoryItems(data.history ?? []);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [getIdToken, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      void fetchHistory();
    } else {
      setHistoryItems([]);
    }
  }, [isAuthenticated, fetchHistory]);

  // Reset board preview when switching game mode while idle
  const handleSwitchMode = (nextMode: GameMode) => {
    if (isSpinning) return;
    soundEngine.playTileClick();
    setGameMode(nextMode);
    setGrid(createInitialPreviewGrid(nextMode));
    setWinningKeys(new Set());
    setTransformingKeys(new Set());
    setScatterKeys(new Set());
    setStepBannerWin(null);
    setWinBannerTier('NONE');
    setActiveMultiplier(1);
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundEngine.setEnabled(next);
    if (next) {
      soundEngine.playTileClick();
    }
  };

  const handleDecreaseBet = () => {
    if (isSpinning || activeFreeSpins > 0) return;
    soundEngine.playTileClick();
    setBetIndex((prev) => Math.max(0, prev - 1));
  };

  const handleIncreaseBet = () => {
    if (isSpinning || activeFreeSpins > 0) return;
    soundEngine.playTileClick();
    setBetIndex((prev) => Math.min(ALLOWED_BETS.length - 1, prev + 1));
  };

  const playOutcomeAnimation = useCallback(
    async (outcome: SpinOutcome) => {
      const speedFactor = turboMode ? 0.5 : 1;

      setSpinningReels([true, true, true, true, true]);
      setWinningKeys(new Set());
      setTransformingKeys(new Set());
      setScatterKeys(new Set());
      setStepBannerWin(null);
      setWinBannerTier('NONE');
      setFreeSpinsAwardedNotice(0);
      setActiveMultiplier(outcome.isFreeSpin ? 2 : 1);

      await sleep(Math.round(320 * speedFactor));

      // Reveal initial grid reel by reel left-to-right
      for (let col = 0; col < REEL_COUNT; col++) {
        setGrid((prev) => {
          const next = prev.map((c) => [...c]);
          next[col] = outcome.initialGrid[col];
          return next;
        });
        setSpinningReels((prev) => {
          const next = [...prev];
          next[col] = false;
          return next;
        });
        soundEngine.playReelStop(col);
        await sleep(Math.round(125 * speedFactor));
      }

      // Play each cascade step sequentially
      for (let i = 0; i < outcome.cascades.length; i++) {
        const step = outcome.cascades[i];
        setGrid(step.grid);
        setActiveMultiplier(step.multiplier);
        setWinningKeys(
          new Set(step.winningPositions.map((p) => `${p.col}:${p.row}`)),
        );
        setStepBannerWin(step.stepWin);
        soundEngine.playCascadeWin(step.stepIndex);

        await sleep(Math.round(680 * speedFactor));

        if (step.transformedGoldPositions.length > 0) {
          setTransformingKeys(
            new Set(
              step.transformedGoldPositions.map((p) => `${p.col}:${p.row}`),
            ),
          );
          soundEngine.playGoldTransform();
          await sleep(Math.round(420 * speedFactor));
          setTransformingKeys(new Set());
        }

        setWinningKeys(new Set());
      }

      // Settle on final grid
      setGrid(outcome.finalGrid);
      setLastWin(outcome.totalWin);
      setStepBannerWin(null);

      if (outcome.scatterCount >= 3) {
        setScatterKeys(
          new Set(outcome.scatterPositions.map((p) => `${p.col}:${p.row}`)),
        );
        setFreeSpinsAwardedNotice(outcome.freeSpinsAwarded);
        soundEngine.playBigWin();
        await sleep(Math.round(1400 * speedFactor));
      } else if (
        outcome.winTier === 'BIG' ||
        outcome.winTier === 'MEGA' ||
        outcome.winTier === 'SUPER'
      ) {
        setWinBannerTier(outcome.winTier);
        soundEngine.playBigWin();
        await sleep(Math.round(1500 * speedFactor));
        setWinBannerTier('NONE');
      }
    },
    [turboMode],
  );

  const handleSpin = useCallback(async () => {
    if (isSpinningRef.current) return;
    setGameNotice(null);

    // Require ADELLATOTO login unless user explicitly switched on local simulation
    if (!isAuthenticated && !demoMode) {
      setAutoSpinRemaining(0);
      setGameNotice(
        'Silakan masuk dengan akun ADELLATOTO untuk memutar menggunakan saldo akun Anda, atau aktifkan Simulasi Lokal.',
      );
      return;
    }

    if (activeFreeSpins <= 0 && activeSaldo < betAmount) {
      setAutoSpinRemaining(0);
      setGameNotice('Saldo Anda tidak mencukupi untuk nominal taruhan ini.');
      return;
    }

    setIsSpinning(true);
    setLastWin(0);
    soundEngine.playSpinStart();

    try {
      if (isAuthenticated) {
        const idToken = await getIdToken();
        if (!idToken) {
          throw new Error('Sesi Firebase tidak aktif. Silakan login kembali.');
        }

        const res = await fetch('/api/game/spin', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            gameMode,
            betAmount,
          }),
        });

        const payload = (await res.json()) as {
          outcome?: SpinOutcome;
          saldo?: number;
          freeSpins?: number;
          freeSpinBet?: number;
          error?: string;
        };

        if (!res.ok || !payload.outcome) {
          throw new Error(payload.error || 'Putaran gagal divalidasi server.');
        }

        // Show deducted state cleanly before payout celebration
        const pendingSaldo =
          payload.saldo !== undefined
            ? payload.saldo - payload.outcome.totalWin
            : activeSaldo;
        updateLocalSaldoFromServer(
          Math.max(0, pendingSaldo),
          payload.freeSpins,
          payload.freeSpinBet,
        );

        await playOutcomeAnimation(payload.outcome);

        if (payload.saldo !== undefined) {
          updateLocalSaldoFromServer(
            payload.saldo,
            payload.freeSpins,
            payload.freeSpinBet,
          );
        }
        void fetchHistory();
      } else {
        // Strictly isolated local simulation mode (no backend saldo touched)
        const usingFreeSpin = demoFreeSpins > 0;
        const effectiveBet = usingFreeSpin ? demoFreeSpinBet : betAmount;
        if (!usingFreeSpin) {
          setDemoSaldo((s) => Math.max(0, s - betAmount));
        } else {
          setDemoFreeSpins((n) => Math.max(0, n - 1));
        }

        const outcome = resolveSpinOutcome({
          gameMode,
          betAmount: effectiveBet,
          isFreeSpin: usingFreeSpin,
          randomInt: browserRandomInt,
        });

        await playOutcomeAnimation(outcome);

        if (outcome.totalWin > 0) {
          setDemoSaldo((s) => s + outcome.totalWin);
        }
        if (outcome.freeSpinsAwarded > 0) {
          setDemoFreeSpins((n) => n + outcome.freeSpinsAwarded);
          setDemoFreeSpinBet(effectiveBet);
        }
      }
    } catch (err) {
      setAutoSpinRemaining(0);
      setSpinningReels([false, false, false, false, false]);
      setGameNotice(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memutar.',
      );
    } finally {
      setIsSpinning(false);
    }
  }, [
    activeFreeSpins,
    activeSaldo,
    betAmount,
    demoFreeSpinBet,
    demoFreeSpins,
    demoMode,
    fetchHistory,
    gameMode,
    getIdToken,
    isAuthenticated,
    playOutcomeAnimation,
    updateLocalSaldoFromServer,
  ]);

  // Auto-spin scheduler
  useEffect(() => {
    if (isSpinning || autoSpinRemaining <= 0) return;

    const timer = setTimeout(() => {
      if (autoSpinRef.current <= 0 || isSpinningRef.current) return;
      setAutoSpinRemaining((n) => Math.max(0, n - 1));
      void handleSpin();
    }, turboMode ? 320 : 620);

    return () => clearTimeout(timer);
  }, [autoSpinRemaining, handleSpin, isSpinning, turboMode]);

  const toggleAutoSpin = () => {
    soundEngine.playTileClick();
    if (autoSpinRemaining > 0) {
      setAutoSpinRemaining(0);
    } else {
      setAutoSpinRemaining(10);
      if (!isSpinning) {
        setAutoSpinRemaining(9);
        void handleSpin();
      }
    }
  };

  const multiplierSteps =
    activeFreeSpins > 0
      ? gameMode === '1024-cara'
        ? [2, 3, 5, 8]
        : FREE_SPIN_MULTIPLIER_TRAIL
      : gameMode === '1024-cara'
        ? [1, 2, 3, 4]
        : BASE_MULTIPLIER_TRAIL;

  return (
    <div className="min-h-screen flex flex-col bg-[#05190F] text-[#F7F1E1]">
      {/* TOP NAVIGATION BAR (3-Zone Contract) */}
      <header className="sticky top-0 z-30 bg-[#1B0F09]/95 backdrop-blur-md border-b border-[#C9972C]/35">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            {!crestImgError ? (
              <img
                src={CREST_IMG_URL}
                alt="ADELLATOTO Crest"
                referrerPolicy="no-referrer"
                onError={() => setCrestImgError(true)}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover border border-[#E5B84B]/60"
              />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#0D3B26] border border-[#E5B84B]/60 flex items-center justify-center font-display font-bold text-[#FFE49E]">
                A
              </div>
            )}
            <span className="font-display text-lg sm:text-xl font-extrabold tracking-wider text-[#FFE49E] whitespace-nowrap shrink-0">
              ADELLATOTO
            </span>
          </div>

          {/* Zone 2: Clean Desktop Navigation Links */}
          <nav
            aria-label="Navigasi permainan"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#D6C7A9]"
          >
            <button
              type="button"
              onClick={() => handleSwitchMode('mahjong-ways')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                gameMode === 'mahjong-ways'
                  ? 'border-[#E5B84B] text-[#FFE49E]'
                  : 'border-transparent hover:text-[#FFE49E]'
              }`}
            >
              Mahjong Ways
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('1024-cara')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                gameMode === '1024-cara'
                  ? 'border-[#E5B84B] text-[#FFE49E]'
                  : 'border-transparent hover:text-[#FFE49E]'
              }`}
            >
              1024 Cara
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playTileClick();
                setPaytableOpen(true);
              }}
              className="py-1 border-b-2 border-transparent hover:text-[#FFE49E] transition-colors whitespace-nowrap shrink-0"
            >
              Nilai Ubin
            </button>
          </nav>

          {/* Zone 3: Account / Primary Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <div className="flex items-center gap-3">
                <div className="text-right leading-tight">
                  <div className="text-[11px] text-[#D6C7A9] truncate max-w-[130px] sm:max-w-[180px]">
                    {profile.displayName}
                  </div>
                  <div className="font-mono text-xs sm:text-sm font-bold text-[#FFE49E] tabular-nums">
                    {formatIDR(profile.saldo)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void logoutSession()}
                  aria-label="Keluar sesi ADELLATOTO"
                  className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg bg-[#2A1810] border border-[#C9972C]/40 text-[#D6C7A9] hover:text-[#FFE49E] hover:border-[#E5B84B] transition-colors flex items-center justify-center"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={redirectToAdellatotoLogin}
                className="min-h-[42px] px-3.5 sm:px-4 py-2 rounded-lg bg-gradient-to-b from-[#F6D365] to-[#C9972C] text-[#1C0F0A] text-xs sm:text-sm font-bold tracking-wide shadow-md hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>LOGIN ADELLATOTO</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MAIN ARENA & SIDEBAR */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-[1fr_330px] gap-5 items-start pb-28 sm:pb-8">
        {/* LEFT COLUMN: GAME BOARD + DESKTOP CONTROLS */}
        <section className="space-y-4">
          {/* Mode Selector + Multiplier Progression Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0B2B1C] border border-[#C9972C]/30">
            <div className="flex items-center gap-1.5 p-1 rounded-lg bg-[#05170E] border border-white/10 self-start">
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => handleSwitchMode('mahjong-ways')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  gameMode === 'mahjong-ways'
                    ? 'bg-[#C9972C] text-[#1C0F0A]'
                    : 'text-[#D6C7A9] hover:text-[#FFE49E]'
                }`}
              >
                Mahjong Ways
              </button>
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => handleSwitchMode('1024-cara')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  gameMode === '1024-cara'
                    ? 'bg-[#C9972C] text-[#1C0F0A]'
                    : 'text-[#D6C7A9] hover:text-[#FFE49E]'
                }`}
              >
                1024 Cara
              </button>
            </div>

            {/* Multiplier Trail */}
            <div className="flex items-center justify-between sm:justify-end gap-4">
              <span className="text-xs text-[#D6C7A9] whitespace-nowrap">
                {activeFreeSpins > 0
                  ? `Putaran Gratis · ${activeFreeSpins} tersisa`
                  : 'Pengganda Runtuhan'}
              </span>
              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                {multiplierSteps.map((mult) => {
                  const isActive = activeMultiplier === mult;
                  return (
                    <span
                      key={mult}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all ${
                        isActive
                          ? 'bg-gradient-to-b from-[#F6D365] to-[#C9972C] text-[#1C0F0A] shadow-[0_0_12px_rgba(246,211,101,0.5)] scale-105'
                          : 'bg-[#05170E] text-[#9AA89F] border border-white/10'
                      }`}
                    >
                      x{mult}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* MAHJONG FELT & MAHOGANY GAME BOARD */}
          <div className="relative rounded-2xl overflow-hidden border-[3px] border-[#5C3422] shadow-[0_18px_45px_rgba(0,0,0,0.65)] bg-[#072617]">
            {/* Generated Luxury Mahjong Table Texture with Contrast Scrim */}
            <img
              src={TABLE_BG_URL}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-50 pointer-events-none"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#04150D]/80 via-[#082919]/75 to-[#1C0F0A]/85 pointer-events-none" />

            {/* Inner Gold Frame */}
            <div className="relative z-10 p-3 sm:p-5">
              <div className="rounded-xl border border-[#C9972C]/45 bg-[#061E12]/70 backdrop-blur-[2px] p-2.5 sm:p-4">
                {/* 5 Reels x 4 Rows Grid */}
                <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
                  {grid.map((column, colIdx) => (
                    <div
                      key={colIdx}
                      className="flex flex-col gap-1.5 sm:gap-2.5"
                    >
                      {column.map((cell, rowIdx) => {
                        const key = `${colIdx}:${rowIdx}`;
                        const isWin = winningKeys.has(key);
                        const hasAnyWin = winningKeys.size > 0;
                        const isTransform = transformingKeys.has(key);
                        const isScatterHl = scatterKeys.has(key);

                        return (
                          <MahjongTile
                            key={cell.id}
                            cell={cell}
                            isWinning={isWin}
                            isDimmed={hasAnyWin && !isWin}
                            isTransforming={isTransform}
                            isScatterHighlight={isScatterHl}
                            isSpinning={spinningReels[colIdx]}
                            dropDelayMs={colIdx * 35 + rowIdx * 20}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Board Footer Readout */}
                <div className="mt-3 pt-2.5 border-t border-[#C9972C]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-[#D6C7A9]">
                    {gameMode === 'mahjong-ways'
                      ? '1024 Cara Menang · Ubin Emas → Wild'
                      : '1024 Cara Menang · Pengganda Berantai'}
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-[#FFE49E]">
                    {stepBannerWin !== null
                      ? `Runtuhan +${formatIDR(stepBannerWin)}`
                      : lastWin > 0
                        ? `Total Menang ${formatIDR(lastWin)}`
                        : 'Siap Diputar'}
                  </div>
                </div>
              </div>
            </div>

            {/* Celebratory Win / Free Spin Overlay */}
            {(winBannerTier !== 'NONE' || freeSpinsAwardedNotice > 0) && (
              <div
                onClick={() => {
                  setWinBannerTier('NONE');
                  setFreeSpinsAwardedNotice(0);
                }}
                className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-[2px] cursor-pointer p-4"
              >
                <div className="px-8 py-6 rounded-2xl bg-gradient-to-b from-[#2A1810] to-[#120A06] border-2 border-[#F6D365] text-center shadow-[0_0_50px_rgba(246,211,101,0.45)] max-w-sm w-full">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-widest text-[#FFE49E] uppercase">
                    <Sparkles className="w-4 h-4 text-[#F6D365]" />
                    <span>
                      {freeSpinsAwardedNotice > 0
                        ? 'Scatter Hu Terpicu'
                        : `${winBannerTier} WIN`}
                    </span>
                  </div>
                  <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-[#FFE49E]">
                    {freeSpinsAwardedNotice > 0
                      ? `+${freeSpinsAwardedNotice} Putaran Gratis`
                      : formatIDR(lastWin)}
                  </div>
                  <p className="mt-2 text-xs text-[#D6C7A9]">
                    Ketuk untuk melanjutkan
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Notices / Auth Error */}
          {(gameNotice || authError) && (
            <div
              role="status"
              className="px-4 py-3 rounded-xl bg-[#2A1810] border border-[#E5B84B]/50 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#FFE49E]"
            >
              <span>{gameNotice || authError}</span>
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={redirectToAdellatotoLogin}
                  className="px-3 py-1.5 rounded-lg bg-[#E5B84B] text-[#1C0F0A] font-bold text-xs whitespace-nowrap"
                >
                  LOGIN ADELLATOTO
                </button>
              )}
            </div>
          )}

          {/* DESKTOP & TABLET CONTROL CONSOLE */}
          <div className="hidden sm:flex flex-col gap-3 p-4 rounded-2xl bg-[#1D100A] border border-[#C9972C]/40 shadow-lg">
            {/* Balance / Bet / Win Summary Strip */}
            <div className="grid grid-cols-3 gap-3 pb-3 border-b border-white/10">
              <div className="px-3 py-2 rounded-xl bg-[#071F13] border border-white/10">
                <div className="text-[11px] text-[#A7B8AD]">
                  {isAuthenticated
                    ? 'Saldo ADELLATOTO'
                    : demoMode
                      ? 'Saldo Simulasi Lokal'
                      : 'Saldo Akun'}
                </div>
                <div className="font-mono text-base font-bold text-[#FFE49E] tabular-nums mt-0.5">
                  {isAuthenticated || demoMode ? formatIDR(activeSaldo) : 'Belum Masuk'}
                </div>
              </div>

              <div className="px-3 py-2 rounded-xl bg-[#071F13] border border-white/10">
                <div className="text-[11px] text-[#A7B8AD]">Taruhan Aktif</div>
                <div className="font-mono text-base font-bold text-[#F7F1E1] tabular-nums mt-0.5">
                  {activeFreeSpins > 0 ? 'Putaran Gratis' : formatIDR(betAmount)}
                </div>
              </div>

              <div className="px-3 py-2 rounded-xl bg-[#071F13] border border-white/10">
                <div className="text-[11px] text-[#A7B8AD]">Kemenangan Terakhir</div>
                <div className="font-mono text-base font-bold text-[#34D399] tabular-nums mt-0.5">
                  {formatIDR(lastWin)}
                </div>
              </div>
            </div>

            {/* Action Buttons Row */}
            <div className="flex items-center justify-between gap-4">
              {/* Utility Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleSound}
                  aria-label={soundEnabled ? 'Matikan suara' : 'Nyalakan suara'}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    soundEnabled
                      ? 'bg-[#0B2B1C] border-[#C9972C]/45 text-[#FFE49E]'
                      : 'bg-[#120A06] border-white/10 text-[#9AA89F]'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4" />
                  )}
                  <span>Suara</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTileClick();
                    setTurboMode((v) => !v);
                  }}
                  aria-pressed={turboMode}
                  className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    turboMode
                      ? 'bg-[#C9972C] border-[#FFE49E] text-[#1C0F0A]'
                      : 'bg-[#0B2B1C] border-white/15 text-[#D6C7A9] hover:text-[#FFE49E]'
                  }`}
                >
                  <Zap className="w-4 h-4" />
                  <span>Cepat</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playTileClick();
                    setPaytableOpen(true);
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-[#0B2B1C] border border-white/15 text-xs font-semibold text-[#D6C7A9] hover:text-[#FFE49E] flex items-center gap-1.5 transition-colors"
                >
                  <Info className="w-4 h-4" />
                  <span>Info</span>
                </button>
              </div>

              {/* Bet Stepper */}
              <div className="flex items-center gap-2 bg-[#071F13] p-1.5 rounded-xl border border-[#C9972C]/35">
                <button
                  type="button"
                  disabled={isSpinning || betIndex === 0 || activeFreeSpins > 0}
                  onClick={handleDecreaseBet}
                  aria-label="Kurangi taruhan"
                  className="min-h-[40px] min-w-[40px] rounded-lg bg-[#2A1810] text-[#FFE49E] hover:bg-[#3E2318] disabled:opacity-40 flex items-center justify-center transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-3 text-center min-w-[110px]">
                  <div className="text-[10px] text-[#A7B8AD]">Taruhan</div>
                  <div className="font-mono text-sm font-bold text-[#FFE49E] tabular-nums">
                    {formatIDR(betAmount)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={
                    isSpinning ||
                    betIndex === ALLOWED_BETS.length - 1 ||
                    activeFreeSpins > 0
                  }
                  onClick={handleIncreaseBet}
                  aria-label="Tambah taruhan"
                  className="min-h-[40px] min-w-[40px] rounded-lg bg-[#2A1810] text-[#FFE49E] hover:bg-[#3E2318] disabled:opacity-40 flex items-center justify-center transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {/* Spin & Auto Spin */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={toggleAutoSpin}
                  className={`min-h-[48px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    autoSpinRemaining > 0
                      ? 'bg-[#7C2D12] border-[#F6D365] text-[#FFE49E]'
                      : 'bg-[#0B2B1C] border-white/15 text-[#D6C7A9] hover:text-[#FFE49E]'
                  }`}
                >
                  <RotateCw
                    className={`w-4 h-4 ${autoSpinRemaining > 0 ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {autoSpinRemaining > 0
                      ? `Stop (${autoSpinRemaining})`
                      : 'Otomatis'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSpinning}
                  onClick={() => void handleSpin()}
                  className="min-h-[52px] px-8 rounded-xl bg-gradient-to-b from-[#FFE49E] via-[#E5B84B] to-[#B7821B] text-[#1C0F0A] font-display text-base font-extrabold tracking-wider shadow-[0_6px_20px_rgba(229,184,75,0.4)] hover:brightness-105 active:scale-[0.98] disabled:opacity-60 transition-all whitespace-nowrap shrink-0"
                >
                  {isSpinning
                    ? 'MEMUTAR...'
                    : activeFreeSpins > 0
                      ? `GRATIS (${activeFreeSpins})`
                      : 'PUTAR'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: ACCOUNT STATUS, CROSS-DOMAIN SYNC & LEDGER */}
        <aside className="space-y-4">
          {/* Account & Saldo Status Card */}
          <div className="p-4 rounded-2xl bg-[#1D100A] border border-[#C9972C]/40 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#E5B84B]" />
                <h2 className="font-display text-sm font-bold text-[#FFE49E]">
                  Status Akun ADELLATOTO
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPaytableOpen(true)}
                className="text-xs text-[#D6C7A9] hover:text-[#FFE49E] underline underline-offset-2 sm:hidden"
              >
                Info
              </button>
            </div>

            {authStatus === 'INITIALIZING' || authStatus === 'AUTHENTICATING' ? (
              <div className="p-3 rounded-xl bg-[#071F13] border border-white/10 text-xs text-[#D6C7A9]">
                Memverifikasi sesi ADELLATOTO...
              </div>
            ) : isAuthenticated ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#071F13] border border-[#145437] space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#A7B8AD]">Nama Akun</span>
                    <span className="font-semibold text-[#F7F1E1] truncate max-w-[160px]">
                      {profile.displayName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#A7B8AD]">Firebase UID</span>
                    <span className="font-mono text-[#FFE49E]">
                      {maskUid(profile.uid)}
                    </span>
                  </div>
                  <div className="pt-2 mt-1 border-t border-white/10 flex items-center justify-between">
                    <span className="text-xs text-[#A7B8AD] flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-[#E5B84B]" />
                      <span>Saldo</span>
                    </span>
                    <span className="font-mono text-base font-bold text-[#FFE49E] tabular-nums">
                      {formatIDR(profile.saldo)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-[#A7B8AD] leading-relaxed">
                  Tersinkronisasi langsung dengan{' '}
                  <span className="font-mono text-[#D6C7A9]">
                    users/{'{uid}'}/saldo
                  </span>{' '}
                  dan divalidasi oleh server pada setiap putaran.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#071F13] border border-white/10 text-xs text-[#D6C7A9] leading-relaxed">
                  {authStatus === 'CONFIG_MISSING'
                    ? 'Menunggu konfigurasi VITE_FIREBASE_API_KEY untuk mengaktifkan login Firebase sos-pro-cd66d.'
                    : 'Anda belum masuk. Login melalui website utama ADELLATOTO untuk bermain menggunakan saldo akun Anda tanpa membuat akun baru.'}
                </div>

                <button
                  type="button"
                  onClick={redirectToAdellatotoLogin}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#F6D365] to-[#C9972C] text-[#1C0F0A] font-bold text-xs sm:text-sm tracking-wide flex items-center justify-center gap-2 hover:brightness-105 transition-all"
                >
                  <LogIn className="w-4 h-4" />
                  <span>LOGIN ADELLATOTO</span>
                </button>

                {/* Clearly separated local simulation toggle */}
                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <div className="text-[11px] text-[#A7B8AD]">
                    Simulasi Papan Lokal (Tanpa Akun)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playTileClick();
                      setDemoMode((v) => !v);
                    }}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      demoMode
                        ? 'bg-[#145437] border-[#34D399]/50 text-[#FFE49E]'
                        : 'bg-[#071F13] border-white/15 text-[#D6C7A9]'
                    }`}
                  >
                    {demoMode ? 'Aktif' : 'Coba Demo'}
                  </button>
                </div>

                {demoMode && (
                  <div className="p-2.5 rounded-xl bg-[#071F13] border border-[#34D399]/30 flex items-center justify-between text-xs">
                    <span className="text-[#A7B8AD]">Saldo Simulasi</span>
                    <span className="font-mono font-bold text-[#34D399] tabular-nums">
                      {formatIDR(demoSaldo)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Desktop Spin Ledger */}
          <div className="hidden sm:block p-4 rounded-2xl bg-[#1D100A] border border-[#C9972C]/40 space-y-3">
            <HistoryHeader />
            <HistoryPanel
              items={historyItems}
              loading={historyLoading}
              authenticated={isAuthenticated}
            />
          </div>
        </aside>
      </main>

      {/* MOBILE THUMB-ZONE STICKY CONTROL BAR (<= 15% height friendly) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#1B0F09]/95 backdrop-blur-md border-t border-[#C9972C]/45 px-3 py-2">
        <div className="flex items-center justify-between gap-2 mb-2 text-[11px] font-mono tabular-nums">
          <div className="text-[#FFE49E] truncate">
            {isAuthenticated
              ? `Saldo: ${formatIDR(profile.saldo)}`
              : demoMode
                ? `Demo: ${formatIDR(demoSaldo)}`
                : 'Belum Login'}
          </div>
          <div className="text-[#34D399] shrink-0">
            Menang: {formatIDR(lastWin)}
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-label="Suara"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0B2B1C] border border-white/15 flex items-center justify-center text-[#FFE49E]"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            disabled={isSpinning || betIndex === 0 || activeFreeSpins > 0}
            onClick={handleDecreaseBet}
            aria-label="Kurangi taruhan"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#2A1810] border border-[#C9972C]/35 flex items-center justify-center text-[#FFE49E] disabled:opacity-40"
          >
            <Minus className="w-4 h-4" />
          </button>

          <div className="px-2 text-center min-w-[74px]">
            <div className="text-[9px] text-[#A7B8AD]">Taruhan</div>
            <div className="font-mono text-xs font-bold text-[#FFE49E] tabular-nums">
              {formatIDR(betAmount).replace('Rp', '').trim()}
            </div>
          </div>

          <button
            type="button"
            disabled={
              isSpinning ||
              betIndex === ALLOWED_BETS.length - 1 ||
              activeFreeSpins > 0
            }
            onClick={handleIncreaseBet}
            aria-label="Tambah taruhan"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#2A1810] border border-[#C9972C]/35 flex items-center justify-center text-[#FFE49E] disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={isSpinning}
            onClick={() => void handleSpin()}
            className="flex-1 min-h-[46px] px-3 rounded-xl bg-gradient-to-b from-[#FFE49E] via-[#E5B84B] to-[#B7821B] text-[#1C0F0A] font-display text-sm font-extrabold tracking-wider shadow-md active:scale-[0.97] disabled:opacity-60"
          >
            {isSpinning
              ? '...'
              : activeFreeSpins > 0
                ? `GRATIS (${activeFreeSpins})`
                : 'PUTAR'}
          </button>

          <button
            type="button"
            onClick={() => setMobileHistoryOpen(true)}
            aria-label="Riwayat putaran"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0B2B1C] border border-white/15 flex items-center justify-center text-[#D6C7A9]"
          >
            <History className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* MOBILE HISTORY DRAWER */}
      {mobileHistoryOpen && (
        <div className="sm:hidden fixed inset-0 z-50 bg-black/75 flex items-end">
          <div className="w-full bg-[#1D100A] border-t border-[#C9972C]/45 rounded-t-2xl p-4 space-y-3 max-h-[75vh] flex flex-col">
            <div className="flex items-center justify-between">
              <HistoryHeader />
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#D6C7A9]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto">
              <HistoryPanel
                items={historyItems}
                loading={historyLoading}
                authenticated={isAuthenticated}
              />
            </div>
          </div>
        </div>
      )}

      {/* PAYTABLE & RULES MODAL */}
      <PaytableModal
        open={paytableOpen}
        gameMode={gameMode}
        onClose={() => setPaytableOpen(false)}
      />
    </div>
  );
}
