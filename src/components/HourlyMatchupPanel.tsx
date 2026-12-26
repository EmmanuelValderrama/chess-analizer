import React, { useState } from 'react';
import { Clock } from 'lucide-react';
import type { PsychologicalMetrics } from '../types/chess';
import { formatHour12h } from '../utils/repertoireCross';

interface HourlyMatchupPanelProps {
  playerUsername: string;
  hourlyActivity: PsychologicalMetrics['hourlyActivity'];
}

// Mismo mínimo que usa el plan de partida para señalar su franja más floja.
const MIN_HOUR_GAMES = 4;

type Verdict = 'good' | 'even' | 'bad';

const VERDICTS: Record<Verdict, { label: string; barClass: string; textClass: string }> = {
  good: { label: 'Buena hora para ti', barClass: 'bg-win', textClass: 'text-felt' },
  even: { label: 'Parejo', barClass: 'bg-draw', textClass: 'text-muted' },
  bad: { label: 'Hora difícil', barClass: 'bg-loss', textClass: 'text-flag' },
};

function getVerdict(concededPct: number): Verdict {
  if (concededPct >= 53) return 'good';
  if (concededPct < 47) return 'bad';
  return 'even';
}

export const HourlyMatchupPanel: React.FC<HourlyMatchupPanelProps> = ({
  playerUsername,
  hourlyActivity,
}) => {
  const [selectedHour, setSelectedHour] = useState<number>(() => new Date().getHours());

  const hours = hourlyActivity.map((h) => {
    const concededPct = 100 - h.scoreRate;
    return {
      ...h,
      label: formatHour12h(h.hour),
      concededPct,
      verdict: getVerdict(concededPct),
      reliable: h.games >= MIN_HOUR_GAMES,
    };
  });
  const ranked = hours
    .filter((h) => h.reliable)
    .sort((a, b) => b.concededPct - a.concededPct || b.games - a.games);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const active = hours.find((h) => h.hour === selectedHour) ?? hours[0];

  return (
    <section className="bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-felt" />
            <h3 className="text-base font-display font-semibold text-ink">
              ¿A qué hora conviene jugarle?
            </h3>
          </div>
          <p className="text-xs text-muted mt-0.5">
            Puntos que {playerUsername} deja a sus rivales en cada hora (local). Toca una barra para
            ver el detalle.
          </p>
        </div>
        <span className="text-xs text-muted font-mono">12 AM – 11 PM</span>
      </div>

      <div>
        <div className="relative h-36">
          <div
            className="absolute inset-x-0 bottom-1/2 border-t border-dashed border-line pointer-events-none"
            aria-hidden="true"
          />
          <div className="relative h-full flex items-end gap-0.5 sm:gap-1">
            {hours.map((h) => {
              const isSelected = h.hour === active.hour;
              const summary =
                h.games > 0
                  ? `${h.label}: ${h.concededPct.toFixed(0)}% para sus rivales en ${h.games} ${h.games === 1 ? 'partida' : 'partidas'}`
                  : `${h.label}: sin partidas`;
              return (
                <button
                  key={h.hour}
                  type="button"
                  onClick={() => setSelectedHour(h.hour)}
                  onMouseEnter={() => setSelectedHour(h.hour)}
                  aria-pressed={isSelected}
                  aria-label={summary}
                  title={summary}
                  className="flex-1 min-w-0 flex items-end h-full"
                >
                  <span
                    style={{ height: h.games > 0 ? `${Math.max(6, h.concededPct)}%` : '4%' }}
                    className={`block w-full rounded-t-sm ${
                      h.games > 0 ? VERDICTS[h.verdict].barClass : 'bg-line'
                    } ${h.games > 0 && !h.reliable ? 'opacity-45' : ''} ${
                      isSelected ? 'ring-2 ring-ink' : ''
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-1.5 flex justify-between text-xs font-mono text-muted" aria-hidden="true">
          <span>12 AM</span>
          <span>6 AM</span>
          <span>12 PM</span>
          <span>6 PM</span>
          <span>11 PM</span>
        </div>
      </div>

      <div className="bg-well border border-line rounded-lg px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono font-bold text-ink">{active.label}</span>
          {active.games === 0 ? (
            <span className="text-muted">Sin partidas a esta hora</span>
          ) : active.reliable ? (
            <span className={`font-semibold ${VERDICTS[active.verdict].textClass}`}>
              {VERDICTS[active.verdict].label}
            </span>
          ) : (
            <span className="text-muted">Pocas partidas para fiarse</span>
          )}
        </div>
        {active.games > 0 && (
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-muted">
            <span>
              Sus rivales: <strong className="text-ink">{active.concededPct.toFixed(0)}%</strong>
            </span>
            <span>
              {playerUsername}: <strong className="text-ink">{active.scoreRate.toFixed(0)}%</strong>
            </span>
            <span>
              {active.games} {active.games === 1 ? 'partida' : 'partidas'}
            </span>
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-win" />
            Te favorece (&ge;53%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-draw" />
            Parejo (47–52%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-loss" />
            Le favorece (&lt;47%)
          </span>
          <span>Barra tenue: menos de {MIN_HOUR_GAMES} partidas</span>
        </div>
        {ranked.length >= 2 && (
          <div className="font-mono tabular-nums">
            Mejor: <strong className="text-felt">{best.label}</strong> · Difícil:{' '}
            <strong className="text-flag">{worst.label}</strong>
          </div>
        )}
      </div>
    </section>
  );
};
