import React, { useState } from 'react';
import { X, ShieldCheck, BookOpen, Sparkles } from 'lucide-react';
import {
  REGULAR_SYMBOLS,
  TILE_DEFINITIONS,
  type GameMode,
} from '../shared/mahjongEngine';
import { MahjongTile } from './MahjongTile';

interface PaytableModalProps {
  open: boolean;
  gameMode: GameMode;
  onClose: () => void;
}

export const PaytableModal: React.FC<PaytableModalProps> = ({
  open,
  gameMode,
  onClose,
}) => {
  const [tab, setTab] = useState<'PAYTABLE' | 'RULES' | 'SSO'>('PAYTABLE');

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Informasi Permainan ADELLATOTO Mahjong"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full max-w-2xl max-h-[88vh] bg-[#0B2B1C] border border-[#C9972C]/50 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#F7F1E1]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-[#2A1810] border-b border-[#C9972C]/35">
          <div>
            <h2 className="font-display text-lg font-bold tracking-wide text-[#FFE49E]">
              Panduan &amp; Tabel Bayaran
            </h2>
            <p className="text-xs text-[#D6C7A9] mt-0.5">
              {gameMode === 'mahjong-ways'
                ? 'Mahjong Ways · 1024 Cara · Ubin Emas Menjadi Wild'
                : '1024 Cara · Pengganda Naga Emas'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#D6C7A9] hover:text-[#FFE49E] hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="flex items-center gap-2 px-5 pt-3 pb-2 bg-[#082215] border-b border-white/10">
          <button
            type="button"
            onClick={() => setTab('PAYTABLE')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              tab === 'PAYTABLE'
                ? 'bg-[#C9972C] text-[#1C0F0A]'
                : 'text-[#D6C7A9] hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Nilai Ubin</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('RULES')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              tab === 'RULES'
                ? 'bg-[#C9972C] text-[#1C0F0A]'
                : 'text-[#D6C7A9] hover:bg-white/5'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Aturan Main</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('SSO')}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              tab === 'SSO'
                ? 'bg-[#C9972C] text-[#1C0F0A]'
                : 'text-[#D6C7A9] hover:bg-white/5'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Integrasi Akun</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'PAYTABLE' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[#2A1810]/70 border border-[#C9972C]/35 flex items-center gap-3">
                  <div className="w-12 shrink-0">
                    <MahjongTile
                      cell={{ id: 'info-wild', symbol: 'wild', isGold: false }}
                    />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#FFE49E]">
                      Wild Emas (百搭)
                    </div>
                    <p className="text-xs text-[#D6C7A9] leading-relaxed mt-0.5">
                      Menggantikan semua ubin kecuali Scatter. Muncul di gulungan 2, 3, dan 4.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#2A1810]/70 border border-[#C9972C]/35 flex items-center gap-3">
                  <div className="w-12 shrink-0">
                    <MahjongTile
                      cell={{ id: 'info-scatter', symbol: 'scatter', isGold: false }}
                    />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#FFE49E]">
                      Scatter Hu (胡)
                    </div>
                    <p className="text-xs text-[#D6C7A9] leading-relaxed mt-0.5">
                      3+ Scatter memicu 10 Putaran Gratis dengan pengganda hingga x10.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {REGULAR_SYMBOLS.map((sym) => {
                  const def = TILE_DEFINITIONS[sym];
                  return (
                    <div
                      key={sym}
                      className="p-3 rounded-xl bg-[#071F13] border border-white/10 flex items-center gap-3"
                    >
                      <div className="w-11 shrink-0">
                        <MahjongTile
                          cell={{ id: `pay-${sym}`, symbol: sym, isGold: false }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#F7F1E1] truncate">
                          {def.label}
                        </div>
                        <div className="mt-1 space-y-0.5 text-[11px] font-mono tabular-nums text-[#E5B84B]">
                          <div>5x · {def.payouts[5]}</div>
                          <div>4x · {def.payouts[4]}</div>
                          <div>3x · {def.payouts[3]}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'RULES' && (
            <div className="space-y-4 text-sm text-[#E5DCC8] leading-relaxed">
              <div className="p-4 rounded-xl bg-[#071F13] border border-white/10 space-y-2">
                <h3 className="font-display font-bold text-[#FFE49E]">
                  Sistem 1024 Cara Menang
                </h3>
                <p>
                  Kombinasi menang terbentuk apabila 3, 4, atau 5 ubin identik (atau Wild) muncul berurutan dari gulungan paling kiri ke kanan pada papan 5×4 (4×4×4×4×4 = 1024 jalur).
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#071F13] border border-white/10 space-y-2">
                <h3 className="font-display font-bold text-[#FFE49E]">
                  Runtuhan &amp; Pengganda Progresif
                </h3>
                <p>
                  Setiap kemenangan memicu runtuhan berantai: ubin pemenang menghilang dan ubin baru jatuh dari atas. Pengganda meningkat bertahap x1 → x2 → x3 → x5 pada putaran normal, dan x2 → x4 → x6 → x10 pada Putaran Gratis.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#071F13] border border-white/10 space-y-2">
                <h3 className="font-display font-bold text-[#FFE49E]">
                  Ubin Berlapis Emas (Mahjong Ways)
                </h3>
                <p>
                  Pada mode Mahjong Ways, ubin berlapis emas di gulungan 2, 3, dan 4 yang ikut membentuk kombinasi menang akan berbalik menjadi ubin Wild Emas pada runtuhan berikutnya.
                </p>
              </div>
            </div>
          )}

          {tab === 'SSO' && (
            <div className="space-y-3 text-xs sm:text-sm text-[#E5DCC8] leading-relaxed">
              <div className="p-4 rounded-xl bg-[#071F13] border border-[#C9972C]/35 space-y-2">
                <h3 className="font-display font-bold text-[#FFE49E]">
                  Keamanan Lintas Domain ADELLATOTO
                </h3>
                <p>
                  Game terhubung langsung ke proyek Firebase <span className="font-mono text-[#FFE49E]">sos-pro-cd66d</span> menggunakan Firebase ID Token yang diverifikasi oleh backend dan ditukar menjadi kode sekali pakai berumur 60 detik.
                </p>
                <p>
                  Saldo selalu dibaca dan diperbarui secara atomik pada node{' '}
                  <span className="font-mono text-[#FFE49E]">users/{'{uid}'}/saldo</span> di server sehingga tidak dapat dimanipulasi dari browser.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
