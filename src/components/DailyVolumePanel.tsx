import React from 'react';
import { Activity } from 'lucide-react';
import type { DailyVolumeStats, SpeedKey } from '../utils/dailyVolume';

interface DailyVolumePanelProps {
  playerUsername: string;
  stats: DailyVolumeStats;
}

const SPEED_META: Record<SpeedKey, { label: string; color: string }> = {
  bullet: { label: 'Bullet', color: 'var(--series-bullet)' },
  blitz: { label: 'Blitz', color: 'var(--series-blitz)' },
  rapid: { label: 'Rápidas', color: 'var(--series-rapid)' },
  classical: { label: 'Clásicas', color: 'var(--series-classical)' },
};

function fmtAvg(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 10) return value.toFixed(1).replace('.', ',');
  if (value >= 1) return value.toFixed(1).replace('.', ',');
  return value.toFixed(2).replace('.', ',');
}

function fmtMedian(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(1).replace('.', ',');
}

export const DailyVolumePanel: React.FC<DailyVolumePanelProps> = ({
  playerUsername,
  stats,
}) => {
  if (stats.totalGames === 0) return null;

  const maxMonthlyAvg = Math.max(
    0.01,
    ...stats.monthlyAverages.map((m) => m.avgPerCalendarDay)
  );

  return (
    <section
      id="partidas-por-dia"
      className="bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-5 scroll-mt-24"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-line">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-felt shrink-0" />
            <h3 className="text-sm font-display font-semibold text-ink">
              Partidas por día en promedio
            </h3>
          </div>
          <p className="text-xs text-muted mt-0.5">
            Frecuencia diaria de juego de{' '}
            <span className="text-ink font-medium">{playerUsername}</span> calculada sobre{' '}
            <span className="font-mono tabular-nums text-ink">
              {stats.totalGames.toLocaleString('es-ES')}
            </span>{' '}
            {stats.totalGames === 1 ? 'partida' : 'partidas'}
            {stats.firstDateLabel && stats.lastDateLabel
              ? ` (${stats.firstDateLabel} – ${stats.lastDateLabel} · ${stats.spanDays.toLocaleString('es-ES')} ${stats.spanDays === 1 ? 'día' : 'días'})`
              : ''}
            .
          </p>
        </div>

        {stats.lifetimeAvgPerDay && (
          <div className="shrink-0 bg-well border border-line rounded-lg px-3 py-1.5 text-xs">
            <span className="text-muted">Histórico total: </span>
            <span className="font-mono font-semibold tabular-nums text-ink">
              {fmtAvg(stats.lifetimeAvgPerDay.avg)}/día
            </span>
            <span className="text-muted font-mono tabular-nums">
              {' '}
              ({stats.lifetimeAvgPerDay.totalGames.toLocaleString('es-ES')} p. en{' '}
              {stats.lifetimeAvgPerDay.accountDays.toLocaleString('es-ES')} días)
            </span>
          </div>
        )}
      </div>

      {/* Primary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-well border border-line rounded-xl p-3.5">
          <div className="text-xs text-muted">Promedio diario (calendario)</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-bold tabular-nums text-felt">
              {fmtAvg(stats.avgPerCalendarDay)}
            </span>
            <span className="text-xs text-muted">partidas/día</span>
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-muted">
            ~{fmtAvg(stats.avgPerWeek)} / semana · ~{Math.round(stats.avgPerMonth).toLocaleString('es-ES')} / mes
          </div>
        </div>

        <div className="bg-well border border-line rounded-xl p-3.5">
          <div className="text-xs text-muted">Cuando juega (día activo)</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-bold tabular-nums text-ink">
              {fmtAvg(stats.avgPerActiveDay)}
            </span>
            <span className="text-xs text-muted">partidas/día</span>
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-muted">
            Mediana: {fmtMedian(stats.medianPerActiveDay)} · {stats.activeDays}/{stats.spanDays} días ({Math.round(stats.activeDaysPct)}%)
          </div>
        </div>

        <div className="bg-well border border-line rounded-xl p-3.5">
          <div className="text-xs text-muted">Día con más partidas</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-bold tabular-nums text-ink">
              {stats.peakDay ? stats.peakDay.games.toLocaleString('es-ES') : '—'}
            </span>
            <span className="text-xs text-muted">partidas</span>
          </div>
          <div className="mt-1 text-xs text-muted">
            {stats.peakDay ? stats.peakDay.label : 'Sin datos'}
          </div>
        </div>

        <div className="bg-well border border-line rounded-xl p-3.5">
          <div className="text-xs text-muted">Racha más larga activa</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-mono font-bold tabular-nums text-ink">
              {stats.maxActiveStreak}
            </span>
            <span className="text-xs text-muted">
              {stats.maxActiveStreak === 1 ? 'día seguido' : 'días seguidos'}
            </span>
          </div>
          <div className="mt-1 text-xs text-muted">
            {stats.avgPerActiveDay >= 10
              ? 'Sesiones muy intensas cada vez que entra'
              : stats.avgPerActiveDay >= 4
              ? 'Ritmo constante en sus días de juego'
              : 'Sesiones cortas y moderadas'}
          </div>
        </div>
      </div>

      {/* Recent Windows: 7 / 30 / 90 days */}
      <div>
        <div className="text-xs font-semibold text-ink mb-2">
          Ritmo reciente (últimos 7, 30 y 90 días)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {stats.recentWindows.map((w) => (
            <div
              key={w.windowDays}
              className="bg-well border border-line rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink">
                  Últimos {w.windowDays} días
                </div>
                <div className="text-xs font-mono tabular-nums text-muted mt-0.5">
                  {w.games.toLocaleString('es-ES')} p. · {w.activeDays}/{w.effectiveDays} d.
                  {w.isPartialSample ? ' (muestra)' : ''}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-mono font-bold tabular-nums text-felt">
                  {fmtAvg(w.avgPerCalendarDay)}/d
                </div>
                {w.activeDays > 0 && (
                  <div className="text-xs font-mono tabular-nums text-muted">
                    {fmtAvg(w.avgPerActiveDay)}/d act.
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom split: Monthly average chart + Speed breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-line">
        <div className="lg:col-span-7 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">
              Promedio diario por mes
            </span>
            <span className="text-xs text-muted">
              {stats.monthlyAverages.length > 1
                ? `Últimos ${stats.monthlyAverages.length} meses en la muestra`
                : 'Mes en la muestra'}
            </span>
          </div>

          <div className="grid gap-2 items-end h-28 pt-3" style={{ gridTemplateColumns: `repeat(${stats.monthlyAverages.length}, minmax(0, 1fr))` }}>
            {stats.monthlyAverages.map((m) => {
              const heightPct =
                m.avgPerCalendarDay > 0
                  ? Math.max(12, (m.avgPerCalendarDay / maxMonthlyAvg) * 100)
                  : 4;
              return (
                <div
                  key={m.monthKey}
                  className="flex flex-col items-center justify-end h-full gap-1 min-w-0"
                  title={`${m.fullLabel}: ${fmtAvg(m.avgPerCalendarDay)} partidas/día (${m.games} partidas en ${m.daysElapsed} días · ${m.activeDays} días activos)`}
                >
                  <span className="text-xs font-mono font-semibold tabular-nums text-ink truncate max-w-full">
                    {fmtAvg(m.avgPerCalendarDay)}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full max-w-[44px] rounded-t-sm bg-felt/85 hover:bg-felt transition-colors"
                    />
                  </div>
                  <span className="text-xs text-muted truncate max-w-full">
                    {m.shortLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-2.5 lg:border-l lg:border-line lg:pl-4">
          <div className="text-xs font-semibold text-ink">
            Promedio diario según el ritmo
          </div>

          <div className="h-3 w-full rounded-full overflow-hidden flex bg-well border border-line">
            {stats.bySpeed.map((sp) => (
              <div
                key={sp.key}
                style={{
                  width: `${sp.sharePct}%`,
                  backgroundColor: SPEED_META[sp.key].color,
                }}
                title={`${SPEED_META[sp.key].label}: ${fmtAvg(sp.avgPerCalendarDay)}/día (${Math.round(sp.sharePct)}%)`}
              />
            ))}
          </div>

          <div className="space-y-1.5 text-xs">
            {stats.bySpeed.map((sp) => (
              <div
                key={sp.key}
                className="flex items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: SPEED_META[sp.key].color }}
                  />
                  {SPEED_META[sp.key].label}
                </span>
                <span className="font-mono tabular-nums text-muted">
                  <strong className="text-ink">{fmtAvg(sp.avgPerCalendarDay)}</strong>/día ·{' '}
                  {Math.round(sp.sharePct)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
