import React, { useState } from 'react';
import type { GambitsByRole, GambitStat } from '../utils/gambitDetector';
import type { OpeningSummary } from '../types/chess';
import { INITIAL_FEN } from '../utils/chessAnalytics';

interface GambitsTrapsPanelProps {
  playerUsername: string;
  gambits: GambitsByRole;
  onExploreLine: (opening: OpeningSummary) => void;
}

function formatRelativeAgo(unixSeconds: number): string {
  if (!unixSeconds) return 'reciente';
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `hace ${Math.max(1, mins)} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `hace ${days} d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `hace ${months} m`;
  const years = Math.floor(months / 12);
  return `hace ${years} a`;
}

function computeDisplayPercentages(wins: number, draws: number, losses: number) {
  const total = wins + draws + losses;
  if (total === 0) return { w: 0, d: 0, l: 0 };
  const rawW = (wins / total) * 100;
  const rawD = (draws / total) * 100;
  const rawL = (losses / total) * 100;

  let w = wins > 0 ? Math.round(rawW) : 0;
  let d = draws > 0 ? Math.round(rawD) : 0;
  let l = losses > 0 ? Math.round(rawL) : 0;

  // Ensure sum is 100 across active buckets
  const diff = 100 - (w + d + l);
  if (diff !== 0) {
    if (l >= w && l >= d && losses > 0) l += diff;
    else if (w >= d && wins > 0) w += diff;
    else if (draws > 0) d += diff;
  }

  return { w, d, l };
}

export const GambitsTrapsPanel: React.FC<GambitsTrapsPanelProps> = ({
  playerUsername,
  gambits,
  onExploreLine,
}) => {
  const [colorView, setColorView] = useState<'white' | 'black'>('white');

  const usedList = colorView === 'white' ? gambits.usedAsWhite : gambits.usedAsBlack;
  const sufferedList = colorView === 'white' ? gambits.sufferedAsWhite : gambits.sufferedAsBlack;

  const colorLabel = colorView === 'white' ? 'con blancas' : 'con negras';

  const handleOpenInStudio = (item: GambitStat) => {
    onExploreLine({
      key: `gambit-${item.id}-${colorView}`,
      eco: item.eco,
      name: item.name,
      color: colorView,
      games: item.games,
      wins: item.wins,
      draws: item.draws,
      losses: item.losses,
      winRate: item.games > 0 ? (item.wins / item.games) * 100 : 0,
      scoreRate: item.scoreRate,
      avgOpponentRating: 0,
      sampleMoves: item.sampleMoves,
      firstFen: INITIAL_FEN,
    });
  };

  const renderColumn = (
    title: string,
    list: GambitStat[],
    mode: 'used' | 'suffered'
  ) => (
    <div className="p-5 flex flex-col">
      <div className="flex items-baseline gap-2 mb-3">
        <h3 className="text-lg font-display font-bold text-ink">{title}</h3>
        <span className="text-xs font-medium text-muted">
          {playerUsername} {colorLabel}
        </span>
      </div>

      {list.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted border-t border-line">
          {mode === 'used'
            ? `No se detectaron gambitos ni trampas lanzados por ${playerUsername} ${colorLabel}.`
            : `No se detectaron gambitos ni trampas jugados contra ${playerUsername} ${colorLabel}.`}
        </div>
      ) : (
        <div className="w-full">
          {/* Table Header matching reference layout */}
          <div className="grid grid-cols-[minmax(0,1fr)_52px_148px] sm:grid-cols-[minmax(0,1fr)_56px_172px] items-center gap-3 pb-2 border-b border-line text-xs font-medium text-muted">
            <span>Gambito / trampa</span>
            <span className="text-right">Veces</span>
            <span className="text-center">V · T · D después</span>
          </div>

          <div className="divide-y divide-line">
            {list.slice(0, 8).map((item) => {
              const pct = computeDisplayPercentages(item.wins, item.draws, item.losses);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenInStudio(item)}
                  title={`Abrir ${item.name} en Estudio (${item.wins}V - ${item.draws}T - ${item.losses}D)`}
                  className="w-full text-left grid grid-cols-[minmax(0,1fr)_52px_148px] sm:grid-cols-[minmax(0,1fr)_56px_172px] items-center gap-3 py-3 px-1 -mx-1 rounded-md hover:bg-well transition-colors group"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-ink truncate group-hover:text-felt transition-colors">
                        {item.name}
                      </span>
                    </div>
                    <div className="text-xs text-muted mt-0.5 truncate">
                      {item.kind} · {formatRelativeAgo(item.lastPlayedAt)}
                    </div>
                  </div>

                  <div className="text-right text-sm font-mono font-semibold tabular-nums text-ink">
                    {item.games}×
                  </div>

                  <div
                    className="h-6 w-full rounded-[4px] overflow-hidden flex bg-well border border-line font-mono text-xs font-bold tabular-nums select-none"
                    aria-label={`${pct.w}% victorias, ${pct.d}% tablas, ${pct.l}% derrotas`}
                  >
                    {item.wins > 0 && (
                      <div
                        style={{ width: `${pct.w}%` }}
                        className="h-full bg-win text-white flex items-center justify-center px-1"
                      >
                        {pct.w >= 22 ? `${pct.w}%` : ''}
                      </div>
                    )}
                    {item.draws > 0 && (
                      <div
                        style={{ width: `${pct.d}%` }}
                        className="h-full bg-draw text-white flex items-center justify-center px-1 border-x border-paper"
                      >
                        {pct.d >= 22 ? `${pct.d}%` : ''}
                      </div>
                    )}
                    {item.losses > 0 && (
                      <div
                        style={{ width: `${pct.l}%` }}
                        className="h-full bg-loss text-white flex items-center justify-center px-1"
                      >
                        {pct.l >= 22 ? `${pct.l}%` : ''}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <section className="bg-paper border border-line rounded-xl overflow-hidden">
      {/* Top Bar with Explicit White/Black Attribution */}
      <div className="px-5 py-3 bg-well border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-muted">
          Gambitos y trampas reales de{' '}
          <span className="font-semibold text-ink">{playerUsername}</span> · haz clic en cualquier fila para abrirla en Estudio
        </div>

        <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line">
          <button
            type="button"
            onClick={() => setColorView('white')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              colorView === 'white'
                ? 'bg-felt text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            {playerUsername} · Blancas
          </button>
          <button
            type="button"
            onClick={() => setColorView('black')}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              colorView === 'black'
                ? 'bg-felt text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            {playerUsername} · Negras
          </button>
        </div>
      </div>

      {/* Exact 2-column Split Matching User's Reference Image */}
      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-line">
        {renderColumn('Gambitos y trampas usados', usedList, 'used')}
        {renderColumn('Gambitos y trampas sufridos', sufferedList, 'suffered')}
      </div>
    </section>
  );
};
