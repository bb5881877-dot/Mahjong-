import React from 'react';
import { TILE_DEFINITIONS, type TileCell } from '../shared/mahjongEngine';

interface MahjongTileProps {
  cell: TileCell;
  isWinning?: boolean;
  isDimmed?: boolean;
  isTransforming?: boolean;
  isScatterHighlight?: boolean;
  isSpinning?: boolean;
  dropDelayMs?: number;
}

function TileArtwork({ symbol }: { symbol: TileCell['symbol'] }) {
  switch (symbol) {
    case 'fa':
      return (
        <div className="flex flex-col items-center justify-center leading-none select-none">
          <span
            className="text-xl sm:text-3xl md:text-[34px] font-bold text-[#0F6E3E] drop-shadow-[0_1px_0_rgba(255,255,255,0.65)]"
            style={{ fontFamily: 'serif' }}
          >
            發
          </span>
          <span className="mt-0.5 text-[8px] sm:text-[10px] font-bold tracking-wider text-[#145437]">
            FA
          </span>
        </div>
      );

    case 'zhong':
      return (
        <div className="flex flex-col items-center justify-center leading-none select-none">
          <span
            className="text-xl sm:text-3xl md:text-[34px] font-bold text-[#B91C1C] drop-shadow-[0_1px_0_rgba(255,255,255,0.65)]"
            style={{ fontFamily: 'serif' }}
          >
            中
          </span>
          <span className="mt-0.5 text-[8px] sm:text-[10px] font-bold tracking-wider text-[#991B1B]">
            ZHONG
          </span>
        </div>
      );

    case 'bai':
      return (
        <div className="flex flex-col items-center justify-center select-none">
          <div className="w-7 h-9 sm:w-9 sm:h-11 rounded border-[2.5px] border-[#1D4ED8] bg-[#EFF6FF]/70 flex items-center justify-center shadow-inner">
            <div className="w-4 h-6 sm:w-5 sm:h-7 rounded-[2px] border border-[#1E40AF]/60 flex items-center justify-center">
              <span className="text-xs sm:text-sm font-bold text-[#1E3A8A]" style={{ fontFamily: 'serif' }}>
                白
              </span>
            </div>
          </div>
        </div>
      );

    case 'wan8':
      return (
        <div className="flex flex-col items-center justify-center leading-none select-none">
          <span className="text-lg sm:text-xl md:text-2xl font-extrabold text-[#1E293B]" style={{ fontFamily: 'serif' }}>
            八
          </span>
          <span className="text-base sm:text-lg md:text-xl font-extrabold text-[#B91C1C]" style={{ fontFamily: 'serif' }}>
            萬
          </span>
        </div>
      );

    case 'wan2':
      return (
        <div className="flex flex-col items-center justify-center leading-none select-none">
          <span className="text-lg sm:text-xl md:text-2xl font-extrabold text-[#1E293B]" style={{ fontFamily: 'serif' }}>
            二
          </span>
          <span className="text-base sm:text-lg md:text-xl font-extrabold text-[#B91C1C]" style={{ fontFamily: 'serif' }}>
            萬
          </span>
        </div>
      );

    case 'tong5':
      return (
        <svg viewBox="0 0 48 56" className="w-8 h-10 sm:w-10 sm:h-12" aria-hidden="true">
          {[
            { cx: 13, cy: 13, color: '#0F6E3E' },
            { cx: 35, cy: 13, color: '#1E3A8A' },
            { cx: 24, cy: 28, color: '#B91C1C' },
            { cx: 13, cy: 43, color: '#1E3A8A' },
            { cx: 35, cy: 43, color: '#0F6E3E' },
          ].map((dot, idx) => (
            <g key={idx}>
              <circle cx={dot.cx} cy={dot.cy} r="6.5" fill={dot.color} />
              <circle cx={dot.cx} cy={dot.cy} r="3.6" fill="none" stroke="#F8F3E6" strokeWidth="1.2" />
              <circle cx={dot.cx} cy={dot.cy} r="1.4" fill="#F8F3E6" />
            </g>
          ))}
        </svg>
      );

    case 'tong3':
      return (
        <svg viewBox="0 0 48 56" className="w-8 h-10 sm:w-10 sm:h-12" aria-hidden="true">
          {[
            { cx: 13, cy: 13, color: '#1E3A8A' },
            { cx: 24, cy: 28, color: '#B91C1C' },
            { cx: 35, cy: 43, color: '#0F6E3E' },
          ].map((dot, idx) => (
            <g key={idx}>
              <circle cx={dot.cx} cy={dot.cy} r="6.8" fill={dot.color} />
              <circle cx={dot.cx} cy={dot.cy} r="3.8" fill="none" stroke="#F8F3E6" strokeWidth="1.2" />
              <circle cx={dot.cx} cy={dot.cy} r="1.5" fill="#F8F3E6" />
            </g>
          ))}
        </svg>
      );

    case 'tiao5':
      return (
        <svg viewBox="0 0 48 56" className="w-8 h-10 sm:w-10 sm:h-12" aria-hidden="true">
          {[
            { x: 11, y: 7, h: 17, color: '#0F6E3E' },
            { x: 31, y: 7, h: 17, color: '#0F6E3E' },
            { x: 21, y: 19, h: 18, color: '#B91C1C' },
            { x: 11, y: 32, h: 17, color: '#0F6E3E' },
            { x: 31, y: 32, h: 17, color: '#0F6E3E' },
          ].map((b, idx) => (
            <g key={idx}>
              <rect x={b.x} y={b.y} width="6" height={b.h} rx="2.5" fill={b.color} />
              <line x1={b.x} y1={b.y + b.h / 2} x2={b.x + 6} y2={b.y + b.h / 2} stroke="#F8F3E6" strokeWidth="1.3" />
            </g>
          ))}
        </svg>
      );

    case 'tiao2':
      return (
        <svg viewBox="0 0 48 56" className="w-8 h-10 sm:w-10 sm:h-12" aria-hidden="true">
          {[
            { x: 14, y: 9, h: 38, color: '#0F6E3E' },
            { x: 28, y: 9, h: 38, color: '#0F6E3E' },
          ].map((b, idx) => (
            <g key={idx}>
              <rect x={b.x} y={b.y} width="6.5" height={b.h} rx="3" fill={b.color} />
              <line x1={b.x} y1="21" x2={b.x + 6.5} y2="21" stroke="#F8F3E6" strokeWidth="1.4" />
              <line x1={b.x} y1="35" x2={b.x + 6.5} y2="35" stroke="#F8F3E6" strokeWidth="1.4" />
            </g>
          ))}
        </svg>
      );

    case 'wild':
      return (
        <div className="flex flex-col items-center justify-center leading-none select-none">
          <div className="px-1.5 py-0.5 rounded bg-gradient-to-b from-[#7C2D12] to-[#431407] border border-[#FFE49E]/70 shadow-sm">
            <span className="text-base sm:text-lg md:text-xl font-extrabold text-[#FFE49E]" style={{ fontFamily: 'serif' }}>
              百搭
            </span>
          </div>
          <span className="mt-1 text-[9px] sm:text-[10px] font-extrabold tracking-widest text-[#7C2D12]">
            WILD
          </span>
        </div>
      );

    case 'scatter':
      return (
        <div className="flex flex-col items-center justify-center leading-none select-none">
          <div className="w-7 h-7 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-[#DC2626] via-[#991B1B] to-[#450A0A] border-2 border-[#FFE49E] flex items-center justify-center shadow-md">
            <span className="text-base sm:text-2xl font-bold text-[#FFE49E]" style={{ fontFamily: 'serif' }}>
              胡
            </span>
          </div>
          <span className="mt-0.5 text-[7px] sm:text-[9px] font-extrabold tracking-wider text-[#991B1B]">
            SCATTER
          </span>
        </div>
      );
  }
}

export const MahjongTile: React.FC<MahjongTileProps> = ({
  cell,
  isWinning = false,
  isDimmed = false,
  isTransforming = false,
  isScatterHighlight = false,
  isSpinning = false,
  dropDelayMs = 0,
}) => {
  const def = TILE_DEFINITIONS[cell.symbol];
  const isWild = cell.symbol === 'wild';
  const isScatter = cell.symbol === 'scatter';

  const faceClass = isWild
    ? 'bg-gradient-to-b from-[#FFE8A3] via-[#F4C44E] to-[#C88E1B] border-[#FFF3C4]'
    : cell.isGold
      ? 'bg-gradient-to-b from-[#FFF4CC] via-[#F2C963] to-[#CFA033] border-[#FFE49E]'
      : isScatter
        ? 'bg-gradient-to-b from-[#FFF7E2] via-[#FBE7B2] to-[#E9C46A] border-[#F6D365]'
        : 'bg-gradient-to-b from-[#FCF9F0] via-[#F5EFE0] to-[#E6DCC6] border-[#FFFDF7]';

  const backingEdgeClass = isWild || cell.isGold
    ? 'bg-[#8A5A0B]'
    : isScatter
      ? 'bg-[#7C2D12]'
      : 'bg-[#0F5132]';

  return (
    <div
      title={def.label}
      style={{
        animationDelay: `${dropDelayMs}ms`,
      }}
      className={[
        'relative w-full aspect-[4/5] rounded-lg sm:rounded-xl p-[2px] select-none transition-all duration-150',
        backingEdgeClass,
        'shadow-[0_4px_0_rgba(12,8,5,0.72),0_6px_14px_rgba(0,0,0,0.45)]',
        isWinning ? 'animate-tile-win z-10' : '',
        isTransforming ? 'animate-gold-flip z-20' : '',
        isScatterHighlight ? 'ring-2 ring-[#F6D365] shadow-[0_0_22px_rgba(246,211,101,0.85)] z-10' : '',
        isDimmed ? 'opacity-45 brightness-75' : 'opacity-100',
        isSpinning ? 'animate-reel-spin blur-[0.4px]' : 'animate-tile-drop',
      ].join(' ')}
    >
      {/* Inner tactile tile face */}
      <div
        className={[
          'w-full h-full rounded-[6px] sm:rounded-[10px] border flex flex-col items-center justify-center relative overflow-hidden',
          faceClass,
        ].join(' ')}
      >
        {/* Top ivory highlight bevel */}
        <div className="pointer-events-none absolute inset-x-1 top-0.5 h-1 rounded-full bg-white/55" />

        {/* Gold-plated indicator corner */}
        {cell.isGold && !isWild && (
          <span
            aria-label="Ubin Emas"
            className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#92400E] ring-1 ring-[#FEF3C7]"
          />
        )}

        <TileArtwork symbol={cell.symbol} />
      </div>
    </div>
  );
};
