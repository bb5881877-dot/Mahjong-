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
  AlertCircle,
} from 'lucide-react';
import {
  ALLOWED_BETS,
  BASE_MULTIPLIER_TRAIL,
  DEFAULT_BET,
  FREE_SPIN_MULTIPLIER_TRAIL,
  REEL_COUNT,
  createInitialPreviewGrid,
  formatIDR,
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

function maskUid(uid: string): string {
  if (uid.length <= 10) return uid;
  return `${uid.slice(0, 6)}…${uid.slice(-4)}`;
}

export default function App() {
  const {
    status: authStatus,
    profile,
    authError,
    authErrorCode,
    getIdToken,
    refreshProfile,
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

  const [historyItems, setHistoryItems] = useState<SpinHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [crestImgError, setCrestImgError] = useState(false);

  const isAuthenticated = authStatus === 'AUTHENTICATED' && profile !== null;
  const betAmount = ALLOWED_BETS[betIndex] ?? DEFAULT_BET;

  const activeSaldo = isAuthenticated ? profile.saldo : 0;
  const activeFreeSpins = isAuthenticated ? profile.freeSpins : 0;

  const autoSpinRef = useRef(autoSpinRemaining);
  autoSpinRef.current = autoSpinRemaining;

  const isSpinningRef = useRef(isSpinning);
  isSpinningRef.current = isSpinning;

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

    if (!isAuthenticated) {
      setAutoSpinRemaining(0);
      if (authStatus === 'UNAUTHENTICATED' && !authError) {
        redirectToAdellatotoLogin();
      } else {
        setGameNotice(
          'Akun ADELLATOTO belum terhubung. Silakan login melalui website ADELLATOTO terlebih dahulu.',
        );
      }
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
      const idToken = await getIdToken();
      if (!idToken) {
        throw new Error('Sesi Firebase tidak aktif. Silakan masuk kembali melalui ADELLATOTO.');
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
    authError,
    authStatus,
    betAmount,
    fetchHistory,
    gameMode,
    getIdToken,
    isAuthenticated,
    playOutcomeAnimation,
    redirectToAdellatotoLogin,
    updateLocalSaldoFromServer,
  ]);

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
    if (!isAuthenticated) {
      redirectToAdellatotoLogin();
      return;
    }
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
    <div className="min-h-[100dvh] w-full overflow-x-hidden flex flex-col bg-[#05190F] text-[#F7F1E1]">
      {/* TOP NAVIGATION BAR */}
      <header className="sticky top-0 z-30 bg-[#1B0F09]/95 backdrop-blur-md border-b border-[#C9972C]/35 shrink-0">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-12 sm:h-14 lg:h-16 flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2 shrink-0 min-w-0">
            {!crestImgError ? (
              <img
                src={CREST_IMG_URL}
                alt="ADELLATOTO Crest"
                referrerPolicy="no-referrer"
                onError={() => setCrestImgError(true)}
                className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg object-cover border border-[#E5B84B]/60 shrink-0"
              />
            ) : (
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#0D3B26] border border-[#E5B84B]/60 flex items-center justify-center font-display font-bold text-[#FFE49E] shrink-0">
                A
              </div>
            )}
            <span className="font-display text-sm sm:text-lg lg:text-xl font-extrabold tracking-wider text-[#FFE49E] whitespace-nowrap shrink-0">
              ADELLATOTO
            </span>
          </div>

          {/* Zone 2: Desktop Navigation Links */}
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

          {/* Zone 3: Account / Redirect Action */}
          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="text-right leading-tight">
                  <div className="text-[10px] sm:text-[11px] text-[#D6C7A9] truncate max-w-[96px] sm:max-w-[180px]">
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
                  className="min-h-[38px] min-w-[38px] sm:min-h-[40px] sm:min-w-[40px] rounded-lg bg-[#2A1810] border border-[#C9972C]/40 text-[#D6C7A9] hover:text-[#FFE49E] hover:border-[#E5B84B] transition-colors flex items-center justify-center"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={redirectToAdellatotoLogin}
                className="min-h-[38px] sm:min-h-[42px] px-2.5 sm:px-4 py-1.5 rounded-lg bg-gradient-to-b from-[#F6D365] to-[#C9972C] text-[#1C0F0A] text-[11px] sm:text-sm font-bold tracking-wide shadow-md hover:brightness-105 active:scale-[0.98] transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>LOGIN ADELLATOTO</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* AUTHENTICATION DIAGNOSTIC / REDIRECT BANNER (NO LOGIN FORM INSIDE GAME) */}
      {(authStatus === 'AUTHENTICATING' ||
        authStatus === 'INITIALIZING' ||
        authStatus === 'UNAUTHENTICATED' ||
        authStatus === 'CONFIG_MISSING' ||
        authError ||
        gameNotice) && (
        <div className="w-full max-w-7xl mx-auto px-2.5 sm:px-6 pt-2 sm:pt-3 shrink-0">
          {authStatus === 'AUTHENTICATING' || authStatus === 'INITIALIZING' ? (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-xl bg-[#0B2B1C] border border-[#E5B84B]/50 flex items-center gap-2.5 text-xs sm:text-sm text-[#FFE49E]"
            >
              <RotateCw className="w-4 h-4 animate-spin text-[#F6D365] shrink-0" />
              <span>Memverifikasi sesi akun ADELLATOTO Anda secara otomatis...</span>
            </div>
          ) : (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-xl bg-[#2A1810] border border-[#E5B84B]/50 flex flex-wrap items-center justify-between gap-2.5 text-xs sm:text-sm text-[#FFE49E]"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-[#F6D365] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div>
                    {gameNotice ||
                      authError ||
                      'Anda belum login di website ADELLATOTO. Masuk melalui ADELLATOTO untuk bermain dengan saldo akun Anda.'}
                  </div>
                  {authErrorCode && !gameNotice && (
                    <div className="text-[11px] font-mono text-[#D6C7A9] mt-0.5">
                      Kode diagnosa: {authErrorCode}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => void refreshProfile()}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0B2B1C] border border-[#E5B84B]/50 text-[#FFE49E] font-bold text-xs whitespace-nowrap"
                  >
                    Sinkron Ulang
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={redirectToAdellatotoLogin}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#E5B84B] text-[#1C0F0A] font-bold text-xs whitespace-nowrap"
                  >
                    Ke Login ADELLATOTO
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MAIN GAME STAGE (MOBILE-FIRST FULL VIEWPORT + LANDSCAPE + DESKTOP 2-COL) */}
      <main className="mahjong-shell-main flex-1 w-full max-w-7xl mx-auto px-2.5 sm:px-6 py-2 sm:py-5 flex flex-col justify-between gap-2 lg:grid lg:grid-cols-[1fr_330px] lg:gap-6 lg:items-start">
        {/* GAME BOARD COLUMN */}
        <section className="flex-1 flex flex-col justify-between lg:justify-start gap-2 sm:gap-3.5 min-w-0 w-full">
          {/* Mode Selector + Multiplier Trail */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-4 py-2 sm:py-3 rounded-xl bg-[#0B2B1C] border border-[#C9972C]/30 shrink-0">
            <div className="flex items-center gap-1 p-0.5 sm:p-1 rounded-lg bg-[#05170E] border border-white/10">
              <button
                type="button"
                disabled={isSpinning}
                onClick={() => handleSwitchMode('mahjong-ways')}
                className={`min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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
                className={`min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  gameMode === '1024-cara'
                    ? 'bg-[#C9972C] text-[#1C0F0A]'
                    : 'text-[#D6C7A9] hover:text-[#FFE49E]'
                }`}
              >
                1024 Cara
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 font-mono tabular-nums">
              {activeFreeSpins > 0 && (
                <span className="text-[11px] font-sans font-semibold text-[#FFE49E] whitespace-nowrap">
                  Gratis · {activeFreeSpins}
                </span>
              )}
              <div className="flex items-center gap-1 sm:gap-1.5">
                {multiplierSteps.map((mult) => {
                  const isActive = activeMultiplier === mult;
                  return (
                    <span
                      key={mult}
                      className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-bold transition-all ${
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

          {/* MAHJONG 5x4 BOARD CONTAINER */}
          <div className="flex-1 flex items-center justify-center min-h-0 w-full">
            <div className="mahjong-board-frame relative w-full max-w-[440px] sm:max-w-[580px] lg:max-w-none rounded-2xl overflow-hidden border-[2px] sm:border-[3px] border-[#5C3422] shadow-[0_14px_38px_rgba(0,0,0,0.65)] bg-[#072617]">
              <img
                src={TABLE_BG_URL}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-50 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#04150D]/80 via-[#082919]/75 to-[#1C0F0A]/85 pointer-events-none" />

              <div className="relative z-10 p-2 sm:p-4 lg:p-5">
                <div className="rounded-xl border border-[#C9972C]/45 bg-[#061E12]/70 backdrop-blur-[2px] p-2 sm:p-3.5 lg:p-4">
                  {/* 5 Reels x 4 Rows Tile Grid */}
                  <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 lg:gap-3">
                    {grid.map((column, colIdx) => (
                      <div
                        key={colIdx}
                        className="flex flex-col gap-1.5 sm:gap-2 lg:gap-2.5"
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

                  {/* Board Status Bar */}
                  <div className="mt-2 sm:mt-3 pt-2 border-t border-[#C9972C]/25 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                    <div className="text-[#D6C7A9] truncate">
                      {gameMode === 'mahjong-ways'
                        ? '1024 Cara · Emas → Wild'
                        : '1024 Cara Menang'}
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-[#FFE49E] shrink-0">
                      {stepBannerWin !== null
                        ? `Runtuhan +${formatIDR(stepBannerWin)}`
                        : lastWin > 0
                          ? `Menang ${formatIDR(lastWin)}`
                          : 'Siap Diputar'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Celebratory Win Overlay */}
              {(winBannerTier !== 'NONE' || freeSpinsAwardedNotice > 0) && (
                <div
                  onClick={() => {
                    setWinBannerTier('NONE');
                    setFreeSpinsAwardedNotice(0);
                  }}
                  className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-[2px] cursor-pointer p-4"
                >
                  <div className="px-6 py-5 rounded-2xl bg-gradient-to-b from-[#2A1810] to-[#120A06] border-2 border-[#F6D365] text-center shadow-[0_0_50px_rgba(246,211,101,0.45)] max-w-xs sm:max-w-sm w-full">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-widest text-[#FFE49E] uppercase">
                      <Sparkles className="w-4 h-4 text-[#F6D365]" />
                      <span>
                        {freeSpinsAwardedNotice > 0
                          ? 'Scatter Hu Terpicu'
                          : `${winBannerTier} WIN`}
                      </span>
                    </div>
                    <div className="mt-2 font-display text-xl sm:text-3xl font-extrabold text-[#FFE49E]">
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
          </div>

          {/* DESKTOP CONTROL CONSOLE (lg+) */}
          <div className="hidden lg:flex flex-col gap-3 p-4 rounded-2xl bg-[#1D100A] border border-[#C9972C]/40 shadow-lg">
            <div className="grid grid-cols-3 gap-3 pb-3 border-b border-white/10">
              <div className="px-3 py-2 rounded-xl bg-[#071F13] border border-white/10">
                <div className="text-[11px] text-[#A7B8AD]">Saldo ADELLATOTO</div>
                <div className="font-mono text-base font-bold text-[#FFE49E] tabular-nums mt-0.5">
                  {isAuthenticated ? formatIDR(activeSaldo) : 'Belum Terhubung'}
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

            <div className="flex items-center justify-between gap-4">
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

        {/* MOBILE & TABLET THUMB-ZONE CONTROL DOCK (ALSO SIDE-BY-SIDE IN LANDSCAPE) */}
        <section className="lg:hidden mahjong-mobile-portrait-dock w-full max-w-[580px] mx-auto rounded-2xl bg-[#1D100A]/95 border border-[#C9972C]/45 p-2.5 sm:p-3.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] space-y-2.5 shrink-0 shadow-xl">
          {/* Row 1: Saldo / Menang + Quick Controls */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
            <div className="min-w-0 font-mono tabular-nums leading-tight">
              <div className="text-[10px] text-[#A7B8AD] font-sans">
                {isAuthenticated ? `Saldo (${maskUid(profile.uid)})` : 'Saldo ADELLATOTO'}
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#FFE49E] truncate">
                {isAuthenticated ? formatIDR(activeSaldo) : 'Belum Terhubung'}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={soundEnabled ? 'Matikan suara' : 'Nyalakan suara'}
                className={`min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center ${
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
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playTileClick();
                  setTurboMode((v) => !v);
                }}
                aria-label="Mode cepat"
                aria-pressed={turboMode}
                className={`min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center ${
                  turboMode
                    ? 'bg-[#C9972C] border-[#FFE49E] text-[#1C0F0A]'
                    : 'bg-[#0B2B1C] border-white/15 text-[#D6C7A9]'
                }`}
              >
                <Zap className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleAutoSpin}
                aria-label="Putar otomatis"
                className={`min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center ${
                  autoSpinRemaining > 0
                    ? 'bg-[#7C2D12] border-[#F6D365] text-[#FFE49E]'
                    : 'bg-[#0B2B1C] border-white/15 text-[#D6C7A9]'
                }`}
              >
                <RotateCw
                  className={`w-4 h-4 ${autoSpinRemaining > 0 ? 'animate-spin' : ''}`}
                />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playTileClick();
                  setPaytableOpen(true);
                }}
                aria-label="Panduan dan nilai ubin"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B2B1C] border border-white/15 flex items-center justify-center text-[#D6C7A9]"
              >
                <Info className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setMobileHistoryOpen(true)}
                aria-label="Riwayat putaran"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B2B1C] border border-white/15 flex items-center justify-center text-[#D6C7A9]"
              >
                <History className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Row 2: Generous Touch Bet Stepper + Primary PUTAR */}
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 bg-[#071F13] p-1 rounded-xl border border-[#C9972C]/35">
              <button
                type="button"
                disabled={isSpinning || betIndex === 0 || activeFreeSpins > 0}
                onClick={handleDecreaseBet}
                aria-label="Kurangi taruhan"
                className="min-h-[44px] min-w-[44px] rounded-lg bg-[#2A1810] text-[#FFE49E] disabled:opacity-40 flex items-center justify-center"
              >
                <Minus className="w-4 h-4" />
              </button>

              <div className="px-1.5 sm:px-2.5 text-center min-w-[74px]">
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
                className="min-h-[44px] min-w-[44px] rounded-lg bg-[#2A1810] text-[#FFE49E] disabled:opacity-40 flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={isSpinning}
              onClick={() => void handleSpin()}
              className="flex-1 min-h-[50px] px-4 rounded-xl bg-gradient-to-b from-[#FFE49E] via-[#E5B84B] to-[#B7821B] text-[#1C0F0A] font-display text-sm sm:text-base font-extrabold tracking-wider shadow-[0_4px_16px_rgba(229,184,75,0.35)] active:scale-[0.98] disabled:opacity-60 whitespace-nowrap"
            >
              {isSpinning
                ? 'MEMUTAR...'
                : activeFreeSpins > 0
                  ? `GRATIS (${activeFreeSpins})`
                  : isAuthenticated
                    ? 'PUTAR'
                    : 'MASUK ADELLATOTO'}
            </button>
          </div>
        </section>

        {/* DESKTOP SIDEBAR (ACCOUNT SYNC & LEDGER) */}
        <aside className="hidden lg:block space-y-4">
          <div className="p-4 rounded-2xl bg-[#1D100A] border border-[#C9972C]/40 space-y-3.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#E5B84B]" />
              <h2 className="font-display text-sm font-bold text-[#FFE49E]">
                Status Akun ADELLATOTO
              </h2>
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
                  {authError ||
                    'Game Mahjong tidak menyediakan pendaftaran atau login terpisah. Masuk melalui website utama ADELLATOTO untuk bermain dengan saldo akun Anda.'}
                </div>

                <button
                  type="button"
                  onClick={redirectToAdellatotoLogin}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#F6D365] to-[#C9972C] text-[#1C0F0A] font-bold text-xs sm:text-sm tracking-wide flex items-center justify-center gap-2 hover:brightness-105 transition-all"
                >
                  <LogIn className="w-4 h-4" />
                  <span>LOGIN ADELLATOTO</span>
                </button>
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-[#1D100A] border border-[#C9972C]/40 space-y-3">
            <HistoryHeader />
            <HistoryPanel
              items={historyItems}
              loading={historyLoading}
              authenticated={isAuthenticated}
            />
          </div>
        </aside>
      </main>

      {/* MOBILE HISTORY & ACCOUNT SHEET */}
      {mobileHistoryOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/75 flex items-end">
          <div className="w-full bg-[#1D100A] border-t border-[#C9972C]/45 rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-3 max-h-[82dvh] flex flex-col">
            <div className="flex items-center justify-between">
              <HistoryHeader />
              <button
                type="button"
                aria-label="Tutup riwayat"
                onClick={() => setMobileHistoryOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#D6C7A9]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isAuthenticated && (
              <div className="p-3 rounded-xl bg-[#071F13] border border-[#145437] text-xs flex items-center justify-between">
                <span className="text-[#A7B8AD]">
                  Akun: <strong className="text-[#F7F1E1]">{profile.displayName}</strong>
                </span>
                <span className="font-mono text-[#FFE49E]">{maskUid(profile.uid)}</span>
              </div>
            )}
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
