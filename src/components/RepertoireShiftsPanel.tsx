import React, { useMemo, useState } from 'react';
import { Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import type { NormalizedGame, OpeningSummary } from '../types/chess';
import type { ParsedGameData } from '../utils/chessAnalytics';
import {
  computeRepertoireShifts,
  detectBestShiftWindow,
  shiftItemToOpeningSummary,
  type OpeningShiftItem,
  type ShiftWindowMode,
} from '../utils/repertoireShifts';

interface RepertoireShiftsPanelProps {
  playerUsername: string;
  games: NormalizedGame[];
  parsedMap: Map<string, ParsedGameData>;
  onExploreOpening: (opening: OpeningSummary) => void;
}

const WINDOW_LABELS: Record<ShiftWindowMode, string> = {
  '30d': 'Últimos 30 días',
  '90d': 'Últimos 3 meses',
  recent25: 'Último 25%',
};

export const RepertoireShiftsPanel: React.FC<RepertoireShiftsPanelProps> = ({
  playerUsername,
  games,
  parsedMap,
  onExploreOpening,
}) => {
  const defaultWindow = useMemo(() => detectBestShiftWindow(games), [games]);
  const [windowMode, setWindowMode] = useState<ShiftWindowMode>(defaultWindow);
  const [colorView, setColorView] = useState<'white' | 'black'>('white');

  const report = useMemo(
    () => computeRepertoireShifts(games, parsedMap, windowMode),
    [games, parsedMap, windowMode]
  );

  if (games.length < 16) return null;

  const incorporatedList =
    colorView === 'white' ? report.incorporatedWhite : report.incorporatedBlack;
  const droppedList = colorView === 'white' ? report.droppedWhite : report.droppedBlack;
  const playerColorLabel = colorView === 'white' ? 'con Blancas' : 'con Negras';
  const userCounterLabel = colorView === 'white' ? 'tú con Negras' : 'tú con Blancas';

  const renderShiftRow = (item: OpeningShiftItem, mode: 'inc' | 'drop') => (
    <div
      key={item.key}
      className="py-3 flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-mono text-felt">{item.eco}</span>
          {mode === 'inc' ? (
            <span
              className={`font-semibold ${
                item.kind === 'new' ? 'text-felt' : 'text-felt'
              }`}
            >
              {item.kind === 'new' ? 'Nueva incorporación' : 'En auge'}
            </span>
          ) : (
            <span className="font-semibold text-flag">
              {item.recentGames === 0 ? 'Dejó de jugarla' : 'En descenso'}
            </span>
          )}
          <span className="text-muted">({userCounterLabel})</span>
        </div>
        <div className="text-sm font-medium text-ink truncate mt-0.5">{item.name}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-muted">
          <span>
            Reciente: <strong className="text-ink">{item.recentSharePct.toFixed(0)}%</strong> (
            {item.recentGames} p.)
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Antes: <strong className="text-ink">{item.historicalSharePct.toFixed(0)}%</strong>{' '}
            ({item.historicalGames} p.)
          </span>
          {mode === 'inc' && item.recentGames > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-felt">
                {item.recentScoreRate.toFixed(0)}% pts recientes
              </span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span
          className={`text-sm font-mono font-bold tabular-nums ${
            item.shareDeltaPct >= 0 ? 'text-felt' : 'text-flag'
          }`}
        >
          {item.shareDeltaPct >= 0 ? `+${item.shareDeltaPct.toFixed(0)}%` : `${item.shareDeltaPct.toFixed(0)}%`}
        </span>
        <button
          type="button"
          onClick={() => onExploreOpening(shiftItemToOpeningSummary(item))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          Ver en tablero
        </button>
      </div>
    </div>
  );

  return (
    <section className="bg-paper border border-line rounded-xl overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 bg-well border-b border-line flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-felt" />
            <h3 className="text-base font-display font-bold text-ink">
              Detector de cambios recientes de repertorio
            </h3>
          </div>
          <p className="text-xs text-muted mt-0.5 font-mono tabular-nums">
            Comparando {report.recentGamesCount.toLocaleString('es-ES')} partidas recientes (
            {WINDOW_LABELS[windowMode].toLowerCase()}) frente a{' '}
            {report.historicalGamesCount.toLocaleString('es-ES')} anteriores
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line">
            {(['30d', '90d', 'recent25'] as ShiftWindowMode[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowMode(w)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  windowMode === w
                    ? 'bg-felt text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {WINDOW_LABELS[w]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line">
            <button
              type="button"
              onClick={() => setColorView('white')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                colorView === 'black'
                  ? 'bg-felt text-white'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {playerUsername} · Negras
            </button>
          </div>
        </div>
      </div>

      {report.recentGamesCount < 6 || report.historicalGamesCount < 8 ? (
        <div className="p-6 text-center text-xs text-muted">
          No hay suficientes partidas divididas entre el periodo reciente (
          {report.recentGamesCount}) y el histórico anterior ({report.historicalGamesCount}) para
          este rango. Prueba seleccionar <strong className="text-felt">Último 25%</strong> o
          ampliar la muestra.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-line">
          {/* Incorporated / Rising */}
          <div className="p-5">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-felt" />
                <h4 className="text-sm font-display font-bold text-ink">
                  Recién incorporadas o en auge ({playerUsername} {playerColorLabel})
                </h4>
              </div>
              <span className="text-xs font-mono text-felt">{incorporatedList.length}</span>
            </div>

            {incorporatedList.length === 0 ? (
              <p className="py-8 text-xs text-muted text-center">
                No se detectan aperturas nuevas o con subida marcada {playerColorLabel} en este periodo.
              </p>
            ) : (
              <div className="divide-y divide-line mt-1">
                {incorporatedList.slice(0, 6).map((item) => renderShiftRow(item, 'inc'))}
              </div>
            )}
          </div>

          {/* Dropped / Abandoned */}
          <div className="p-5">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <div className="flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-flag" />
                <h4 className="text-sm font-display font-bold text-ink">
                  Dejó de jugar recientemente ({playerUsername} {playerColorLabel})
                </h4>
              </div>
              <span className="text-xs font-mono text-flag">{droppedList.length}</span>
            </div>

            {droppedList.length === 0 ? (
              <p className="py-8 text-xs text-muted text-center">
                Mantiene activas sus aperturas habituales {playerColorLabel} respecto a su histórico.
              </p>
            ) : (
              <div className="divide-y divide-line mt-1">
                {droppedList.slice(0, 6).map((item) => renderShiftRow(item, 'drop'))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
