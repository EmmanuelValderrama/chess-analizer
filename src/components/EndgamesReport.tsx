import React, { useMemo, useState } from 'react';
import { Clock, Crown, Flag, Hourglass, RotateCw } from 'lucide-react';
import type { NormalizedGame } from '../types/chess';
import {
  buildEndgameSummaryReport,
  type EndgameCategoryId,
  type EndgameGameRecord,
  type EndgameSummaryReport,
} from '../utils/endgameAnalytics';

interface EndgamesReportProps {
  playerUsername: string;
  report: EndgameSummaryReport | null;
  analyzing: boolean;
  progress: { processed: number; total: number } | null;
  onInspectEndgameInStudio: (game: NormalizedGame, entryPly: number) => void;
}

function computeDisplayPercentages(wins: number, draws: number, losses: number) {
  const total = wins + draws + losses;
  if (total === 0) return { w: 0, d: 0, l: 0 };
  let w = wins > 0 ? Math.round((wins / total) * 100) : 0;
  let d = draws > 0 ? Math.round((draws / total) * 100) : 0;
  let l = losses > 0 ? Math.round((losses / total) * 100) : 0;

  const diff = 100 - (w + d + l);
  if (diff !== 0) {
    if (l >= w && l >= d && losses > 0) l += diff;
    else if (w >= d && wins > 0) w += diff;
    else if (draws > 0) d += diff;
  }
  return { w, d, l };
}

function formatDateEs(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const EndgamesReport: React.FC<EndgamesReportProps> = ({
  playerUsername,
  report,
  analyzing,
  progress,
  onInspectEndgameInStudio,
}) => {
  const [colorFilter, setColorFilter] = useState<'all' | 'white' | 'black'>('all');
  const [selectedCategory, setSelectedCategory] = useState<EndgameCategoryId | 'all'>('all');
  const [resultFilter, setResultFilter] = useState<'all' | 'loss' | 'win' | 'draw'>('all');

  const colorScopedReport = useMemo(() => {
    if (!report) return null;
    if (colorFilter === 'all') return report;
    const filteredRecords = report.records.filter((r) => r.game.playerColor === colorFilter);
    return buildEndgameSummaryReport(filteredRecords, report.totalGamesAnalyzed);
  }, [report, colorFilter]);

  const filteredGames = useMemo<EndgameGameRecord[]>(() => {
    if (!colorScopedReport) return [];
    return colorScopedReport.records.filter((rec) => {
      if (selectedCategory !== 'all' && rec.category !== selectedCategory) return false;
      if (resultFilter !== 'all' && rec.game.result !== resultFilter) return false;
      return true;
    });
  }, [colorScopedReport, selectedCategory, resultFilter]);

  if (!report || !colorScopedReport) {
    return (
      <section className="bg-paper border border-line rounded-xl p-10 text-center">
        <RotateCw className="w-6 h-6 text-felt animate-spin mx-auto mb-3" />
        <p className="text-sm font-medium text-ink">
          Analizando fases finales de todas las partidas...
        </p>
        {progress && (
          <p className="mt-1 text-xs font-mono tabular-nums text-muted">
            {progress.processed.toLocaleString('es-ES')} / {progress.total.toLocaleString('es-ES')} partidas procesadas
          </p>
        )}
      </section>
    );
  }

  const bestCat =
    [...colorScopedReport.categories]
      .filter((c) => c.games >= 2)
      .sort((a, b) => b.scoreRate - a.scoreRate)[0] || null;
  const worstCat =
    [...colorScopedReport.categories]
      .filter((c) => c.games >= 2)
      .sort((a, b) => a.scoreRate - b.scoreRate)[0] || null;

  const activeColorLabel =
    colorFilter === 'all'
      ? `${playerUsername} (Blancas y Negras)`
      : colorFilter === 'white'
      ? `${playerUsername} con Blancas`
      : `${playerUsername} con Negras`;

  return (
    <div className="flex flex-col gap-6">
      {/* Live Scanning Progress Banner (if still scanning large history) */}
      {analyzing && progress && (
        <div className="bg-paper border border-felt/35 rounded-xl px-5 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-ink">
            <RotateCw className="w-3.5 h-3.5 text-felt animate-spin shrink-0" />
            <span>
              Analizando finales en segundo plano:{' '}
              <span className="font-mono font-semibold tabular-nums text-felt">
                {progress.processed.toLocaleString('es-ES')}
              </span>{' '}
              / {progress.total.toLocaleString('es-ES')} partidas
            </span>
          </div>
          <div className="w-40 h-1.5 rounded-full overflow-hidden bg-well shrink-0">
            <div
              style={{
                width: `${Math.min(100, Math.round((progress.processed / Math.max(1, progress.total)) * 100))}%`,
              }}
              className="h-full bg-felt transition-all duration-150"
            />
          </div>
        </div>
      )}

      {/* Top Filter Bar with Explicit Player Color Context */}
      <section className="bg-paper border border-line rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-display font-bold text-ink">
            Análisis de finales · {activeColorLabel}
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Detecta en qué tipos de final domina, dónde comete errores y si sufre simplificando con poco tiempo.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
          <button
            type="button"
            onClick={() => setColorFilter('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              colorFilter === 'all'
                ? 'bg-felt text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            Todos ({report.endgameGamesCount})
          </button>
          <button
            type="button"
            onClick={() => setColorFilter('white')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              colorFilter === 'white'
                ? 'bg-felt text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            Con Blancas ({report.whiteCount})
          </button>
          <button
            type="button"
            onClick={() => setColorFilter('black')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              colorFilter === 'black'
                ? 'bg-felt text-white'
                : 'text-muted hover:text-ink'
            }`}
          >
            Con Negras ({report.blackCount})
          </button>
        </div>
      </section>

      {/* 4 Endgame KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Frecuencia de finales</span>
            <Hourglass className="w-4 h-4 text-felt" />
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-mono font-bold tabular-nums text-ink">
                {report.endgameRate.toFixed(0)}%
              </span>
              <span className="text-xs font-mono tabular-nums text-muted">
                {colorScopedReport.endgameGamesCount} finales
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              Entra al final en la jugada{' '}
              <span className="font-mono text-ink">{colorScopedReport.avgEntryMove}</span>{' '}
              de media y juega{' '}
              <span className="font-mono text-ink">{colorScopedReport.avgEndgameMoves}</span>{' '}
              jugadas adicionales.
            </p>
          </div>
        </div>

        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Efectividad en finales</span>
            <Crown className="w-4 h-4 text-felt" />
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <span
                className={`text-2xl font-mono font-bold tabular-nums ${
                  colorScopedReport.scoreRate >= 55
                    ? 'text-felt'
                    : colorScopedReport.scoreRate < 45
                    ? 'text-flag'
                    : 'text-ink'
                }`}
              >
                {colorScopedReport.scoreRate.toFixed(1)}%
              </span>
              <span className="text-xs font-mono tabular-nums text-muted">
                {colorScopedReport.wins}V · {colorScopedReport.draws}T · {colorScopedReport.losses}D
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              {playerUsername} con Blancas:{' '}
              <span className="font-mono text-ink">{report.whiteScoreRate.toFixed(0)}%</span> ·
              con Negras:{' '}
              <span className="font-mono text-ink">{report.blackScoreRate.toFixed(0)}%</span>
            </p>
          </div>
        </div>

        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Finales bajo apuro (&le;15s)</span>
            <Clock className="w-4 h-4 text-felt" />
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-mono font-bold tabular-nums text-ink">
                {colorScopedReport.lowClockScoreRate !== null
                  ? `${colorScopedReport.lowClockScoreRate.toFixed(0)}%`
                  : '—'}
              </span>
              <span className="text-xs font-mono tabular-nums text-muted">
                {colorScopedReport.lowClockCount} en apuro
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              {colorScopedReport.normalClockScoreRate !== null
                ? `Con >15 s en el reloj puntúa ${colorScopedReport.normalClockScoreRate.toFixed(0)}%. Finales ganados/perdidos por tiempo: ${colorScopedReport.timeoutWinsInEndgame}V / ${colorScopedReport.timeoutLossesInEndgame}D.`
                : `Finales definidos por reloj: ${colorScopedReport.timeoutWinsInEndgame} victorias y ${colorScopedReport.timeoutLossesInEndgame} derrotas.`}
            </p>
          </div>
        </div>

        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Finales de peones y técnica</span>
            <Flag className="w-4 h-4 text-flag/80" />
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-mono font-bold tabular-nums text-ink">
                {colorScopedReport.pawnSimplificationsScoreRate !== null
                  ? `${colorScopedReport.pawnSimplificationsScoreRate.toFixed(0)}%`
                  : `${colorScopedReport.checkmateWinsInEndgame}V / ${colorScopedReport.checkmateLossesInEndgame}D`}
              </span>
              <span className="text-xs font-mono tabular-nums text-muted">
                {colorScopedReport.pawnSimplificationsCount} de peones
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              {worstCat && bestCat && worstCat.id !== bestCat.id
                ? `Mejor: ${bestCat.label} (${bestCat.scoreRate.toFixed(0)}%). Más débil: ${worstCat.label} (${worstCat.scoreRate.toFixed(0)}%).`
                : `Mates en final: ${colorScopedReport.checkmateWinsInEndgame} dados / ${colorScopedReport.checkmateLossesInEndgame} recibidos.`}
            </p>
          </div>
        </div>
      </section>

      {/* Breakdown by Endgame Category + Filterable Real Games List */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Breakdown by Endgame Type */}
        <div className="min-w-0 lg:col-span-5 bg-paper border border-line rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <div>
              <h3 className="text-base font-display font-bold text-ink">
                Rendimiento por tipo de final
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Haz clic en una categoría para filtrar sus partidas
              </p>
            </div>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="text-xs font-medium text-felt hover:text-ink transition-colors"
              >
                Ver todos
              </button>
            )}
          </div>

          {colorScopedReport.categories.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted">
              No se alcanzaron finales claros en esta selección de partidas.
            </div>
          ) : (
            <div className="mt-2">
              <div className="grid grid-cols-[minmax(0,1fr)_44px_96px] sm:grid-cols-[minmax(0,1fr)_48px_138px] items-center gap-2 pb-2 border-b border-line text-xs font-medium text-muted">
                <span>Tipo de final</span>
                <span className="text-right">Veces</span>
                <span className="text-center">V · T · D</span>
              </div>

              <div className="divide-y divide-line">
                {colorScopedReport.categories.map((cat) => {
                  const pct = computeDisplayPercentages(cat.wins, cat.draws, cat.losses);
                  const isActive = selectedCategory === cat.id;

                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        setSelectedCategory((prev) => (prev === cat.id ? 'all' : cat.id))
                      }
                      className={`w-full text-left grid grid-cols-[minmax(0,1fr)_44px_96px] sm:grid-cols-[minmax(0,1fr)_48px_138px] items-center gap-2 py-3 px-1.5 -mx-1.5 rounded-md transition-colors ${
                        isActive ? 'bg-well' : 'hover:bg-well'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-ink truncate">
                          {cat.label}
                        </div>
                        <div className="text-xs text-muted truncate">
                          {cat.scoreRate.toFixed(0)}% pts · ~{cat.avgEndgameMoves} jug.
                        </div>
                      </div>

                      <div className="text-right text-sm font-mono font-semibold tabular-nums text-ink">
                        {cat.games}×
                      </div>

                      <div className="h-6 w-full rounded-[4px] overflow-hidden flex bg-well border border-line font-mono text-xs font-bold tabular-nums select-none">
                        {cat.wins > 0 && (
                          <div
                            style={{ width: `${pct.w}%` }}
                            className="h-full bg-win text-white flex items-center justify-center px-1"
                          >
                            {pct.w >= 22 ? `${pct.w}%` : ''}
                          </div>
                        )}
                        {cat.draws > 0 && (
                          <div
                            style={{ width: `${pct.d}%` }}
                            className="h-full bg-draw text-white flex items-center justify-center px-1 border-x border-paper"
                          >
                            {pct.d >= 22 ? `${pct.d}%` : ''}
                          </div>
                        )}
                        {cat.losses > 0 && (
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

        {/* Right Column: Real Endgame Games List */}
        <div className="min-w-0 lg:col-span-7 bg-paper border border-line rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
            <div>
              <h3 className="text-base font-display font-bold text-ink">
                Partidas llegadas al final
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Abre cualquier partida directamente en el movimiento donde comenzó el final
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'loss', label: 'Derrotas' },
                  { id: 'win', label: 'Victorias' },
                  { id: 'draw', label: 'Tablas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResultFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    resultFilter === opt.id
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredGames.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted">
              Sin finales que coincidan con este filtro.
            </div>
          ) : (
            <div className="divide-y divide-line mt-1 max-h-[560px] overflow-y-auto pr-1">
              {filteredGames.slice(0, 80).map((rec) => {
                const g = rec.game;
                const whitePlayer =
                  g.playerColor === 'white'
                    ? `${playerUsername} (${g.playerRating})`
                    : `${g.opponentName} (${g.opponentRating})`;
                const blackPlayer =
                  g.playerColor === 'black'
                    ? `${playerUsername} (${g.playerRating})`
                    : `${g.opponentName} (${g.opponentRating})`;

                const resultLabel =
                  g.result === 'win'
                    ? `Victoria (${playerUsername})`
                    : g.result === 'draw'
                    ? 'Tablas'
                    : `Derrota (${playerUsername})`;

                const resultColor =
                  g.result === 'win'
                    ? 'text-felt'
                    : g.result === 'draw'
                    ? 'text-muted'
                    : 'text-flag';

                return (
                  <div
                    key={g.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold ${resultColor}`}>{resultLabel}</span>
                        <span aria-hidden="true" className="text-muted">
                          ·
                        </span>
                        <span className="font-mono text-felt">{rec.materialLabel}</span>
                        <span aria-hidden="true" className="text-muted">
                          ·
                        </span>
                        <span className="text-muted font-mono tabular-nums">
                          Jugada {rec.entryMoveNumber} de {rec.totalMoves}
                        </span>
                        {rec.lowClockInEndgame && (
                          <span className="text-flag font-mono text-xs">
                            · &le;15s reloj
                          </span>
                        )}
                      </div>

                      <div className="mt-1 text-xs text-ink truncate">
                        <span className="text-muted">Blancas:</span> {whitePlayer}{' '}
                        <span className="text-muted mx-1">vs</span>{' '}
                        <span className="text-muted">Negras:</span> {blackPlayer}
                      </div>

                      <div className="mt-0.5 text-xs text-muted truncate">
                        {rec.openingEs} ({g.eco}) · {formatDateEs(g.endTime)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectEndgameInStudio(g, rec.entryPly)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      Ver en tablero
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
