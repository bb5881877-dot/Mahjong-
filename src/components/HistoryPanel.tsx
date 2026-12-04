import React from 'react';
import { History, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { formatIDR } from '../shared/mahjongEngine';

export interface SpinHistoryItem {
  spinId: string;
  gameMode: string;
  betAmount: number;
  isFreeSpin: boolean;
  totalWin: number;
  balanceBefore: number;
  balanceAfter: number;
  maxMultiplier: number;
  timestamp: number;
}

interface HistoryPanelProps {
  items: SpinHistoryItem[];
  loading: boolean;
  authenticated: boolean;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  items,
  loading,
  authenticated,
}) => {
  if (!authenticated) {
    return (
      <div className="p-4 rounded-xl bg-[#071F13]/80 border border-white/10 text-xs text-[#D6C7A9] leading-relaxed">
        Masuk melalui akun <span className="font-semibold text-[#FFE49E]">ADELLATOTO</span> untuk melihat catatan transaksi putaran yang diverifikasi server.
      </div>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-[#071F13]/80 border border-white/10 text-xs text-[#D6C7A9]">
        Memuat riwayat transaksi...
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-[#071F13]/80 border border-white/10 text-xs text-[#D6C7A9]">
        Belum ada riwayat putaran tercatat pada sesi ini.
      </div>
    );
  }

  return (
    <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
      {items.map((item) => {
        const net = item.totalWin - item.betAmount;
        const isPositive = item.totalWin > 0;
        const timeStr = new Date(item.timestamp).toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

        return (
          <div
            key={item.spinId}
            className="p-2.5 rounded-xl bg-[#071F13]/90 border border-white/10 flex items-center justify-between gap-3 text-xs"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-[#F7F1E1]">
                {isPositive ? (
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
                ) : (
                  <ArrowDownRight className="w-3.5 h-3.5 text-[#D6C7A9]/70 shrink-0" />
                )}
                <span className="truncate">
                  {item.gameMode === 'mahjong-ways' ? 'Mahjong Ways' : '1024 Cara'}
                </span>
                {item.isFreeSpin && (
                  <span className="text-[10px] font-semibold text-[#FFE49E]">
                    · Gratis
                  </span>
                )}
              </div>
              <div className="text-[11px] text-[#A7B8AD] mt-0.5 tabular-nums">
                {timeStr} · Taruhan {item.isFreeSpin ? 'Gratis' : formatIDR(item.betAmount)} · x{item.maxMultiplier}
              </div>
            </div>

            <div className="text-right shrink-0 font-mono tabular-nums">
              <div
                className={
                  isPositive ? 'font-bold text-[#34D399]' : 'text-[#A7B8AD]'
                }
              >
                {isPositive ? `+${formatIDR(item.totalWin)}` : formatIDR(0)}
              </div>
              <div className="text-[10px] text-[#A7B8AD]">
                Net {net >= 0 ? `+${formatIDR(net)}` : formatIDR(net)}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const HistoryHeader: React.FC = () => (
  <div className="flex items-center gap-2 text-xs font-semibold text-[#FFE49E]">
    <History className="w-4 h-4 text-[#E5B84B]" />
    <span>Riwayat Transaksi Server</span>
  </div>
);
