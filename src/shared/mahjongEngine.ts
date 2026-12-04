export type GameMode = 'mahjong-ways' | '1024-cara';

export type TileSymbol =
  | 'fa'
  | 'zhong'
  | 'bai'
  | 'wan8'
  | 'tong5'
  | 'tiao5'
  | 'tong3'
  | 'tiao2'
  | 'wan2'
  | 'wild'
  | 'scatter';

export interface TileDefinition {
  symbol: TileSymbol;
  label: string;
  hanzi: string;
  tier: 'HIGH' | 'MID' | 'LOW' | 'SPECIAL';
  payouts: { 3: number; 4: number; 5: number };
}

export interface TileCell {
  id: string;
  symbol: TileSymbol;
  isGold: boolean;
}

export interface WinningWay {
  symbol: TileSymbol;
  reelsMatched: number;
  waysCount: number;
  basePayout: number;
  payout: number;
  positions: Array<{ col: number; row: number }>;
}

export interface SpinCascadeStep {
  stepIndex: number;
  grid: TileCell[][];
  multiplier: number;
  winningWays: WinningWay[];
  winningPositions: Array<{ col: number; row: number }>;
  transformedGoldPositions: Array<{ col: number; row: number }>;
  stepWin: number;
}

export type WinTier = 'NONE' | 'NORMAL' | 'BIG' | 'MEGA' | 'SUPER';

export interface SpinOutcome {
  gameMode: GameMode;
  betAmount: number;
  isFreeSpin: boolean;
  initialGrid: TileCell[][];
  cascades: SpinCascadeStep[];
  finalGrid: TileCell[][];
  scatterCount: number;
  scatterPositions: Array<{ col: number; row: number }>;
  freeSpinsAwarded: number;
  totalWin: number;
  maxMultiplierReached: number;
  winTier: WinTier;
}

export const REEL_COUNT = 5;
export const ROW_COUNT = 4;

export const ALLOWED_BETS: readonly number[] = [
  400, 800, 1000, 2000, 4000, 10000, 20000, 50000, 100000,
];

export const DEFAULT_BET = 2000;

export const TILE_DEFINITIONS: Record<TileSymbol, TileDefinition> = {
  fa: {
    symbol: 'fa',
    label: 'Naga Hijau (Fa)',
    hanzi: '發',
    tier: 'HIGH',
    payouts: { 3: 15, 4: 40, 5: 100 },
  },
  zhong: {
    symbol: 'zhong',
    label: 'Naga Merah (Zhong)',
    hanzi: '中',
    tier: 'HIGH',
    payouts: { 3: 12, 4: 30, 5: 80 },
  },
  bai: {
    symbol: 'bai',
    label: 'Naga Putih (Bai)',
    hanzi: '白',
    tier: 'HIGH',
    payouts: { 3: 10, 4: 25, 5: 60 },
  },
  wan8: {
    symbol: 'wan8',
    label: 'Delapan Karakter',
    hanzi: '八萬',
    tier: 'MID',
    payouts: { 3: 8, 4: 20, 5: 45 },
  },
  tong5: {
    symbol: 'tong5',
    label: 'Lima Lingkaran',
    hanzi: '五筒',
    tier: 'MID',
    payouts: { 3: 6, 4: 15, 5: 35 },
  },
  tiao5: {
    symbol: 'tiao5',
    label: 'Lima Bambu',
    hanzi: '五條',
    tier: 'MID',
    payouts: { 3: 5, 4: 12, 5: 30 },
  },
  tong3: {
    symbol: 'tong3',
    label: 'Tiga Lingkaran',
    hanzi: '三筒',
    tier: 'LOW',
    payouts: { 3: 4, 4: 10, 5: 20 },
  },
  tiao2: {
    symbol: 'tiao2',
    label: 'Dua Bambu',
    hanzi: '二條',
    tier: 'LOW',
    payouts: { 3: 3, 4: 8, 5: 15 },
  },
  wan2: {
    symbol: 'wan2',
    label: 'Dua Karakter',
    hanzi: '二萬',
    tier: 'LOW',
    payouts: { 3: 2, 4: 6, 5: 12 },
  },
  wild: {
    symbol: 'wild',
    label: 'Wild Emas (Bai Da)',
    hanzi: '百搭',
    tier: 'SPECIAL',
    payouts: { 3: 0, 4: 0, 5: 0 },
  },
  scatter: {
    symbol: 'scatter',
    label: 'Scatter Hu (Gratis Spin)',
    hanzi: '胡',
    tier: 'SPECIAL',
    payouts: { 3: 0, 4: 0, 5: 0 },
  },
};

export const REGULAR_SYMBOLS: readonly TileSymbol[] = [
  'fa',
  'zhong',
  'bai',
  'wan8',
  'tong5',
  'tiao5',
  'tong3',
  'tiao2',
  'wan2',
];

export const BASE_MULTIPLIER_TRAIL = [1, 2, 3, 5] as const;
export const FREE_SPIN_MULTIPLIER_TRAIL = [2, 4, 6, 10] as const;

type WeightedEntry = { symbol: TileSymbol; weight: number };

const REEL_WEIGHTS_MAHJONG_WAYS: readonly WeightedEntry[] = [
  { symbol: 'fa', weight: 6 },
  { symbol: 'zhong', weight: 7 },
  { symbol: 'bai', weight: 8 },
  { symbol: 'wan8', weight: 10 },
  { symbol: 'tong5', weight: 12 },
  { symbol: 'tiao5', weight: 13 },
  { symbol: 'tong3', weight: 15 },
  { symbol: 'tiao2', weight: 16 },
  { symbol: 'wan2', weight: 18 },
  { symbol: 'wild', weight: 3 },
  { symbol: 'scatter', weight: 4 },
];

const REEL_WEIGHTS_1024_CARA: readonly WeightedEntry[] = [
  { symbol: 'fa', weight: 7 },
  { symbol: 'zhong', weight: 8 },
  { symbol: 'bai', weight: 9 },
  { symbol: 'wan8', weight: 10 },
  { symbol: 'tong5', weight: 11 },
  { symbol: 'tiao5', weight: 12 },
  { symbol: 'tong3', weight: 14 },
  { symbol: 'tiao2', weight: 15 },
  { symbol: 'wan2', weight: 17 },
  { symbol: 'wild', weight: 4 },
  { symbol: 'scatter', weight: 4 },
];

export type RandomIntFn = (min: number, maxExclusive: number) => number;

let tileSeqCounter = 0;

function nextTileId(col: number, row: number): string {
  tileSeqCounter = (tileSeqCounter + 1) % 1_000_000;
  return `t-${col}-${row}-${tileSeqCounter}`;
}

function pickWeightedSymbol(
  col: number,
  gameMode: GameMode,
  randomInt: RandomIntFn,
  allowScatter: boolean,
): TileSymbol {
  const table =
    gameMode === 'mahjong-ways' ? REEL_WEIGHTS_MAHJONG_WAYS : REEL_WEIGHTS_1024_CARA;

  // Wilds only land on inner reels (columns 1, 2, 3)
  const filtered = table.filter((entry) => {
    if (entry.symbol === 'wild' && (col === 0 || col === REEL_COUNT - 1)) {
      return false;
    }
    if (entry.symbol === 'scatter' && !allowScatter) {
      return false;
    }
    return true;
  });

  const totalWeight = filtered.reduce((sum, item) => sum + item.weight, 0);
  let roll = randomInt(0, totalWeight);

  for (const item of filtered) {
    if (roll < item.weight) {
      return item.symbol;
    }
    roll -= item.weight;
  }

  return 'wan2';
}

function createTile(
  col: number,
  row: number,
  gameMode: GameMode,
  randomInt: RandomIntFn,
  allowScatter: boolean,
): TileCell {
  const symbol = pickWeightedSymbol(col, gameMode, randomInt, allowScatter);
  const canBeGold =
    gameMode === 'mahjong-ways' &&
    col >= 1 &&
    col <= 3 &&
    symbol !== 'wild' &&
    symbol !== 'scatter';

  const isGold = canBeGold && randomInt(0, 100) < 22;
  return {
    id: nextTileId(col, row),
    symbol,
    isGold,
  };
}

function cloneGrid(grid: TileCell[][]): TileCell[][] {
  return grid.map((col) => col.map((cell) => ({ ...cell })));
}

export function createInitialPreviewGrid(gameMode: GameMode): TileCell[][] {
  const preset: TileSymbol[][] = [
    ['fa', 'tong5', 'wan8', 'tiao2'],
    ['zhong', 'wild', 'tong3', 'fa'],
    ['bai', 'tiao5', 'fa', 'zhong'],
    ['wan8', 'tong5', 'scatter', 'bai'],
    ['fa', 'wan2', 'tiao5', 'zhong'],
  ];

  return preset.map((colSymbols, colIdx) =>
    colSymbols.map((symbol, rowIdx) => ({
      id: `preview-${colIdx}-${rowIdx}`,
      symbol,
      isGold:
        gameMode === 'mahjong-ways' &&
        colIdx >= 1 &&
        colIdx <= 3 &&
        (rowIdx === 1 || (colIdx === 2 && rowIdx === 2)) &&
        symbol !== 'wild' &&
        symbol !== 'scatter',
    })),
  );
}

function evaluateGridWays(
  grid: TileCell[][],
  betAmount: number,
  multiplier: number,
  gameMode: GameMode,
): {
  winningWays: WinningWay[];
  winningPositions: Array<{ col: number; row: number }>;
  stepWin: number;
} {
  const winningWays: WinningWay[] = [];
  const posKeySet = new Set<string>();
  const modeFactor = gameMode === '1024-cara' ? 1.15 : 1.0;

  for (const symbol of REGULAR_SYMBOLS) {
    const matchedPerCol: Array<Array<{ col: number; row: number }>> = [];

    for (let col = 0; col < REEL_COUNT; col++) {
      const colMatches: Array<{ col: number; row: number }> = [];
      for (let row = 0; row < ROW_COUNT; row++) {
        const cell = grid[col][row];
        if (cell.symbol === symbol || cell.symbol === 'wild') {
          colMatches.push({ col, row });
        }
      }
      if (colMatches.length === 0) {
        break;
      }
      matchedPerCol.push(colMatches);
    }

    const reelsMatched = matchedPerCol.length;
    if (reelsMatched >= 3) {
      const waysCount = matchedPerCol.reduce((prod, list) => prod * list.length, 1);
      const def = TILE_DEFINITIONS[symbol];
      const basePayout = def.payouts[reelsMatched as 3 | 4 | 5];
      const payout = Math.max(
        1,
        Math.round((basePayout / 20) * modeFactor * betAmount * waysCount * multiplier),
      );
      const positions = matchedPerCol.flat();
      positions.forEach((p) => posKeySet.add(`${p.col}:${p.row}`));

      winningWays.push({
        symbol,
        reelsMatched,
        waysCount,
        basePayout,
        payout,
        positions,
      });
    }
  }

  const winningPositions = Array.from(posKeySet).map((key) => {
    const [colStr, rowStr] = key.split(':');
    return { col: Number(colStr), row: Number(rowStr) };
  });

  const stepWin = winningWays.reduce((sum, w) => sum + w.payout, 0);
  return { winningWays, winningPositions, stepWin };
}

function getMultiplierForStep(
  stepIndex: number,
  isFreeSpin: boolean,
  gameMode: GameMode,
): number {
  if (gameMode === '1024-cara') {
    const caraTrail = isFreeSpin ? [2, 3, 5, 8] : [1, 2, 3, 4];
    return caraTrail[Math.min(stepIndex, caraTrail.length - 1)];
  }
  const trail = isFreeSpin ? FREE_SPIN_MULTIPLIER_TRAIL : BASE_MULTIPLIER_TRAIL;
  return trail[Math.min(stepIndex, trail.length - 1)];
}

export function classifyWinTier(totalWin: number, betAmount: number): WinTier {
  if (totalWin <= 0 || betAmount <= 0) return 'NONE';
  const ratio = totalWin / betAmount;
  if (ratio >= 25) return 'SUPER';
  if (ratio >= 10) return 'MEGA';
  if (ratio >= 4) return 'BIG';
  return 'NORMAL';
}

export function resolveSpinOutcome(params: {
  gameMode: GameMode;
  betAmount: number;
  isFreeSpin: boolean;
  randomInt: RandomIntFn;
}): SpinOutcome {
  const { gameMode, betAmount, isFreeSpin, randomInt } = params;

  // Generate 5x4 initial grid, capping scatters at max 1 per reel for authentic feel
  let currentGrid: TileCell[][] = [];
  for (let col = 0; col < REEL_COUNT; col++) {
    const reel: TileCell[] = [];
    let hasScatterOnReel = false;
    for (let row = 0; row < ROW_COUNT; row++) {
      const cell = createTile(col, row, gameMode, randomInt, !hasScatterOnReel);
      if (cell.symbol === 'scatter') {
        hasScatterOnReel = true;
      }
      reel.push(cell);
    }
    currentGrid.push(reel);
  }

  const initialGrid = cloneGrid(currentGrid);
  const cascades: SpinCascadeStep[] = [];
  let totalWin = 0;
  let maxMultiplierReached = getMultiplierForStep(0, isFreeSpin, gameMode);

  const MAX_CASCADES = 10;

  for (let stepIndex = 0; stepIndex < MAX_CASCADES; stepIndex++) {
    const multiplier = getMultiplierForStep(stepIndex, isFreeSpin, gameMode);
    maxMultiplierReached = Math.max(maxMultiplierReached, multiplier);

    const { winningWays, winningPositions, stepWin } = evaluateGridWays(
      currentGrid,
      betAmount,
      multiplier,
      gameMode,
    );

    if (winningPositions.length === 0) {
      break;
    }

    const winPosSet = new Set(winningPositions.map((p) => `${p.col}:${p.row}`));
    const transformedGoldPositions: Array<{ col: number; row: number }> = [];

    for (const pos of winningPositions) {
      if (currentGrid[pos.col][pos.row].isGold) {
        transformedGoldPositions.push(pos);
      }
    }

    cascades.push({
      stepIndex,
      grid: cloneGrid(currentGrid),
      multiplier,
      winningWays,
      winningPositions,
      transformedGoldPositions,
      stepWin,
    });

    totalWin += stepWin;

    // Build next tumbled grid:
    // 1. Gold winning tiles transform in-place into Wilds.
    // 2. Normal winning tiles are removed; surviving tiles drop down; new tiles fill from top.
    const nextGrid: TileCell[][] = [];
    for (let col = 0; col < REEL_COUNT; col++) {
      const survivors: TileCell[] = [];
      let scatterCountInCol = 0;

      for (let row = 0; row < ROW_COUNT; row++) {
        const key = `${col}:${row}`;
        const cell = currentGrid[col][row];
        if (winPosSet.has(key)) {
          if (cell.isGold) {
            survivors.push({
              id: nextTileId(col, row),
              symbol: 'wild',
              isGold: false,
            });
          }
          // Non-gold winning tile is cleared
        } else {
          if (cell.symbol === 'scatter') {
            scatterCountInCol++;
          }
          survivors.push({ ...cell });
        }
      }

      const missingCount = ROW_COUNT - survivors.length;
      const newTiles: TileCell[] = [];
      for (let i = 0; i < missingCount; i++) {
        const tile = createTile(
          col,
          i,
          gameMode,
          randomInt,
          scatterCountInCol === 0,
        );
        if (tile.symbol === 'scatter') {
          scatterCountInCol++;
        }
        newTiles.push(tile);
      }

      nextGrid.push([...newTiles, ...survivors]);
    }

    currentGrid = nextGrid;
  }

  // Evaluate Scatter symbols on the final settled grid
  const scatterPositions: Array<{ col: number; row: number }> = [];
  for (let col = 0; col < REEL_COUNT; col++) {
    for (let row = 0; row < ROW_COUNT; row++) {
      if (currentGrid[col][row].symbol === 'scatter') {
        scatterPositions.push({ col, row });
      }
    }
  }

  const scatterCount = scatterPositions.length;
  let freeSpinsAwarded = 0;
  if (scatterCount >= 3) {
    freeSpinsAwarded = 10 + (scatterCount - 3) * 2;
  }

  return {
    gameMode,
    betAmount,
    isFreeSpin,
    initialGrid,
    cascades,
    finalGrid: currentGrid,
    scatterCount,
    scatterPositions,
    freeSpinsAwarded,
    totalWin,
    maxMultiplierReached,
    winTier: classifyWinTier(totalWin, betAmount),
  };
}

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}
