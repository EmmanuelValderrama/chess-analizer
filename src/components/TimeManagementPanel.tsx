import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Zap, Timer, BookOpen } from 'lucide-react';
import type { TimeClass } from '../types/chess';
import type { TimeManagementReport } from '../utils/timeAnalytics';

interface TimeManagementPanelProps {
  playerUsername: string;
  report: TimeManagementReport | null;
  analyzing: boolean;
}

const SPEED_LABELS: Record<TimeClass, string> = {
  all: 'Todos',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rápidas',
  classical: 'Clásicas',
};

export const TimeManagementPanel: React.FC<TimeManagementPanelProps> = ({
  playerUsername,
  report,
  analyzing,
}) => {
  const [expanded, setExpanded] = useState<boolean>(true);
  const [selectedSpeed, setSelectedSpeed] = useState<TimeClass>('all');
  const [openingColor, setOpeningColor] = useState<'white' | 'black'>('white');

  useEffect(() => {
    if (!report) return;
    if (report.bySpeed[selectedSpeed]?.clockGames) return;
    const preferredOrder: TimeClass[] = ['rapid', 'blitz', 'bullet', 'all', 'classical'];
    const firstValid = preferredOrder.find((sp) => (report.bySpeed[sp]?.clockGames ?? 0) > 0);
    if (firstValid) setSelectedSpeed(firstValid);
  }, [report, selectedSpeed]);

  if (!report && !analyzing) return null;

  const activeStats = report?.bySpeed[selectedSpeed] ?? report?.bySpeed.all ?? null;

  if (!activeStats || activeStats.clockGames === 0) {
    if (!analyzing) return null;
    return (
      <section className="bg-paper border border-line rounded-xl p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-display font-bold text-ink">Gestión del tiempo</h3>
            <p className="text-xs text-muted mt-0.5">
              Analizando marcas de reloj e impulsividad de {playerUsername}...
            </p>
          </div>
        </div>
      </section>
    );
  }

  const openingList =
    openingColor === 'white' ? activeStats.openingsWhite : activeStats.openingsBlack;
  const visibleOpenings = openingList.slice(0, 6);
  const colorLabel = openingColor === 'white' ? 'con blancas' : 'con negras';

  // Dynamic insight for Theory Exit
  const bestPrep = [...visibleOpenings].sort((a, b) => b.avgExitMove - a.avgExitMove)[0];
  const worstPrep = [...visibleOpenings].sort((a, b) => a.avgExitMove - b.avgExitMove)[0];

  return (
    <section className="bg-paper border border-line rounded-xl overflow-hidden">
      {/* Header Strip */}
      <div className="px-5 py-4 bg-well border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="text-lg font-display font-bold text-ink">Gestión del tiempo</h3>
            <span className="text-xs font-mono tabular-nums text-felt">
              {SPEED_LABELS[activeStats.speed]}
            </span>
          </div>
          <p className="text-xs text-muted font-mono tabular-nums mt-0.5">
            {activeStats.totalGames.toLocaleString('es-ES')} partidas · datos de reloj en{' '}
            {activeStats.clockCoveragePct}%
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {report && report.availableSpeeds.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line">
              {report.availableSpeeds.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSelectedSpeed(sp)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedSpeed === sp
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {SPEED_LABELS[sp]}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {expanded ? (
              <>
                Ver menos
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Ver más
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* Top 4 KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-line border-b border-line">
        <div className="p-4">
          <div className="text-xl font-mono font-bold tabular-nums text-ink">
            {activeStats.avgTheoryExitMove} jugadas
          </div>
          <div className="text-xs text-muted mt-0.5">sale de teoría (media)</div>
        </div>

        <div className="p-4">
          <div className="text-xl font-mono font-bold tabular-nums text-ink">
            {activeStats.lowClockRatePct}%
          </div>
          <div className="text-xs text-muted mt-0.5">partidas bajo 0:30</div>
        </div>

        <div className="p-4">
          <div
            className={`text-xl font-mono font-bold tabular-nums ${
              activeStats.errorMultiplier >= 1.3 ? 'text-flag' : 'text-felt'
            }`}
          >
            ×{activeStats.errorMultiplier.toFixed(1)}
          </div>
          <div className="text-xs text-muted mt-0.5">tasa de errores en apuros</div>
        </div>

        <div className="p-4">
          <div className="text-xl font-mono font-bold tabular-nums text-felt">
            {activeStats.instantOutOfTheoryPct}%
          </div>
          <div className="text-xs text-muted mt-0.5">jugadas instantáneas fuera de teoría</div>
        </div>
      </div>

      {expanded && (
        <div className="p-5 lg:columns-2 gap-5 space-y-5">
          {/* Card 1: Salida de teoría por apertura */}
          <div className="break-inside-avoid bg-well border border-line rounded-xl p-4 flex flex-col gap-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-felt" />
                  <h4 className="text-sm font-display font-bold text-ink">
                    Salida de teoría por apertura
                  </h4>
                </div>

                <div className="flex items-center gap-1 p-0.5 bg-well rounded-md border border-line">
                  <button
                    type="button"
                    onClick={() => setOpeningColor('white')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      openingColor === 'white'
                        ? 'bg-felt text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {playerUsername} · con blancas
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpeningColor('black')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      openingColor === 'black'
                        ? 'bg-felt text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {playerUsername} · con negras
                  </button>
                </div>
              </div>

              {visibleOpenings.length === 0 ? (
                <p className="py-6 text-xs text-muted text-center">
                  Sin datos suficientes de reloj {colorLabel}.
                </p>
              ) : (
                <div className="divide-y divide-line mt-1">
                  {visibleOpenings.map((op) => (
                    <div
                      key={`${op.eco}-${op.name}`}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink truncate">{op.name}</div>
                        <div className="text-xs text-muted font-mono">
                          {op.eco} · {op.games} {op.games === 1 ? 'partida' : 'partidas'}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-felt shrink-0">
                        jug. {op.avgExitMove}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {visibleOpenings.length > 0 && (
              <div className="pt-3 border-t border-line text-xs text-muted leading-relaxed">
                <div className="text-xs font-mono text-muted mb-1">
                  {openingList.length} {openingList.length === 1 ? 'apertura' : 'aperturas'} {colorLabel}
                </div>
                {bestPrep && worstPrep && bestPrep.name !== worstPrep.name ? (
                  <p>
                    En <span className="text-ink font-medium">{bestPrep.name}</span> juega de
                    memoria hasta la jugada{' '}
                    <span className="font-mono text-felt">{bestPrep.avgExitMove}</span>. En{' '}
                    <span className="text-ink font-medium">{worstPrep.name}</span> piensa desde la
                    jugada <span className="font-mono text-flag">{worstPrep.avgExitMove}</span>: su
                    terreno menos preparado.
                  </p>
                ) : (
                  <p>
                    En <span className="text-ink font-medium">{visibleOpenings[0].name}</span>{' '}
                    empieza a pensar en torno a la jugada{' '}
                    <span className="font-mono text-felt">{visibleOpenings[0].avgExitMove}</span>.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Card 2: Reloj por fase */}
          <div className="break-inside-avoid bg-well border border-line rounded-xl p-4 flex flex-col gap-4">
            <div>
              <div className="flex items-center gap-2 pb-3 border-b border-line">
                <Timer className="w-4 h-4 text-felt" />
                <h4 className="text-sm font-display font-bold text-ink">Reloj por fase</h4>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-paper border border-line">
                  <div className="text-xl font-mono font-bold tabular-nums text-ink">
                    {activeStats.phaseClockPct.opening}%
                  </div>
                  <div className="text-xs text-muted mt-0.5 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-felt/40" />
                    Apertura
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-paper border border-line">
                  <div className="text-xl font-mono font-bold tabular-nums text-felt">
                    {activeStats.phaseClockPct.middlegame}%
                  </div>
                  <div className="text-xs text-muted mt-0.5 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-felt" />
                    Medio juego
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-paper border border-line">
                  <div className="text-xl font-mono font-bold tabular-nums text-felt">
                    {activeStats.phaseClockPct.endgame}%
                  </div>
                  <div className="text-xs text-muted mt-0.5 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-brass" />
                    Final
                  </div>
                </div>
              </div>

              {/* Phase visual bar */}
              <div className="mt-4 h-3 w-full rounded-sm overflow-hidden flex bg-well border border-line">
                {activeStats.phaseClockPct.opening > 0 && (
                  <div
                    style={{ width: `${activeStats.phaseClockPct.opening}%` }}
                    className="bg-felt/40"
                    title={`Apertura: ${activeStats.phaseClockPct.opening}%`}
                  />
                )}
                {activeStats.phaseClockPct.middlegame > 0 && (
                  <div
                    style={{ width: `${activeStats.phaseClockPct.middlegame}%` }}
                    className="bg-felt"
                    title={`Medio juego: ${activeStats.phaseClockPct.middlegame}%`}
                  />
                )}
                {activeStats.phaseClockPct.endgame > 0 && (
                  <div
                    style={{ width: `${activeStats.phaseClockPct.endgame}%` }}
                    className="bg-brass"
                    title={`Final: ${activeStats.phaseClockPct.endgame}%`}
                  />
                )}
              </div>
            </div>

            <p className="pt-3 border-t border-line text-xs text-muted leading-relaxed">
              Quema el{' '}
              <span className="font-mono text-felt font-semibold">
                {activeStats.phaseClockPct.middlegame}%
              </span>{' '}
              del reloj en el medio juego
              {activeStats.avgEndgameEntryClockSec !== null
                ? ` y llega a los finales con ~${activeStats.avgEndgameEntryClockSec}s.`
                : '.'}{' '}
              {activeStats.phaseClockPct.middlegame >= 65
                ? 'Alargar la partida juega a tu favor.'
                : 'Dosifica su reloj de forma equilibrada entre fases.'}
            </p>
          </div>

          {/* Card 3: Bajo presión */}
          <div className="break-inside-avoid bg-well border border-line rounded-xl p-4 flex flex-col gap-4">
            <div>
              <div className="flex items-center gap-2 pb-3 border-b border-line">
                <Clock className="w-4 h-4 text-flag" />
                <h4 className="text-sm font-display font-bold text-ink">Bajo presión</h4>
              </div>

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-2.5 rounded-lg bg-paper border border-line">
                  <div className="text-base font-mono font-bold tabular-nums text-ink">
                    {activeStats.lowClockRatePct}%
                  </div>
                  <div className="text-xs text-muted mt-0.5">partidas bajo 0:30</div>
                </div>
                <div className="p-2.5 rounded-lg bg-paper border border-line">
                  <div className="text-base font-mono font-bold tabular-nums text-ink">
                    {activeStats.avgLowClockEntryMove !== null
                      ? `jug. ${activeStats.avgLowClockEntryMove}`
                      : '—'}
                  </div>
                  <div className="text-xs text-muted mt-0.5">entrada media en apuros</div>
                </div>
                <div className="p-2.5 rounded-lg bg-paper border border-line">
                  <div className="text-base font-mono font-bold tabular-nums text-felt">
                    {activeStats.normalClockErrorRatePct}%
                  </div>
                  <div className="text-xs text-muted mt-0.5">errores con tiempo</div>
                </div>
                <div className="p-2.5 rounded-lg bg-paper border border-line">
                  <div className="text-base font-mono font-bold tabular-nums text-flag">
                    {activeStats.lowClockErrorRatePct}%
                  </div>
                  <div className="text-xs text-muted mt-0.5">errores en apuros</div>
                </div>
              </div>

              <div className="mt-3 flex items-center gap-6 text-xs">
                <span className="text-muted">
                  Pierde por bandera{' '}
                  <strong className="font-mono text-flag">{activeStats.timeoutLosses}</strong>
                </span>
                <span className="text-muted">
                  Gana por bandera{' '}
                  <strong className="font-mono text-felt">{activeStats.timeoutWins}</strong>
                </span>
              </div>
            </div>

            <p className="pt-3 border-t border-line text-xs text-muted leading-relaxed">
              {activeStats.errorMultiplier <= 1.15 ? (
                <>
                  Aguanta bien la presión: por debajo de 0:30 su tasa de errores apenas cambia (
                  <span className="font-mono text-felt">×{activeStats.errorMultiplier.toFixed(1)}</span>
                  ). No cuentes con que el reloj le haga fallar.
                </>
              ) : (
                <>
                  Sufre bajo presión: por debajo de 0:30 sus errores se multiplican por{' '}
                  <span className="font-mono text-flag">×{activeStats.errorMultiplier.toFixed(1)}</span>
                  . Complicar la posición para gastar su reloj es muy efectivo.
                </>
              )}
            </p>
          </div>

          {/* Card 4: Impulsividad */}
          <div className="break-inside-avoid bg-well border border-line rounded-xl p-4 flex flex-col gap-4">
            <div>
              <div className="flex items-center gap-2 pb-3 border-b border-line">
                <Zap className="w-4 h-4 text-felt" />
                <h4 className="text-sm font-display font-bold text-ink">Impulsividad</h4>
              </div>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-paper border border-line">
                  <div className="text-xl font-mono font-bold tabular-nums text-felt">
                    {activeStats.instantOutOfTheoryPct}%
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    jugadas &lt;2s (fuera de teoría)
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-paper border border-line">
                  <div className="text-xl font-mono font-bold tabular-nums text-ink">
                    {activeStats.instantAfterOppThinkPct}%
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    respuestas instantáneas tras tu reflexión
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-paper border border-line">
                  <div className="text-xl font-mono font-bold tabular-nums text-flag">
                    {activeStats.errorsUnder5sPct}%
                  </div>
                  <div className="text-xs text-muted mt-0.5">
                    de sus errores en &lt;5s
                  </div>
                </div>
              </div>
            </div>

            <p className="pt-3 border-t border-line text-xs text-muted leading-relaxed">
              El{' '}
              <span className="font-mono text-felt font-semibold">
                {activeStats.instantOutOfTheoryPct}%
              </span>{' '}
              de sus jugadas fuera de teoría llegan en menos de 2 segundos, y ahí vive el{' '}
              <span className="font-mono text-flag font-semibold">
                {activeStats.errorsUnder5sPct}%
              </span>{' '}
              de sus errores graves.{' '}
              {activeStats.instantOutOfTheoryPct >= 20
                ? 'Provoca respuestas rápidas con jugadas inesperadas.'
                : 'Tiende a calcular antes de responder fuera de libro.'}
            </p>
          </div>
        </div>
      )}
    </section>
  );
};
