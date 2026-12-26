import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Clock,
  ShieldAlert,
  Target,
  Flame,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  Check,
} from 'lucide-react';
import type {
  NormalizedGame,
  OpeningSummary,
  Platform,
  PlayerProfile,
  PsychologicalMetrics,
} from '../types/chess';
import { PreMatchChecklist } from './PreMatchChecklist';
import { HourlyMatchupPanel } from './HourlyMatchupPanel';
import { GambitsTrapsPanel } from './GambitsTrapsPanel';
import { TimeManagementPanel } from './TimeManagementPanel';
import { FrequentOpponentsPanel } from './FrequentOpponentsPanel';
import { RepertoireShiftsPanel } from './RepertoireShiftsPanel';
import { DailyVolumePanel } from './DailyVolumePanel';
import type { PrepHandle } from '../utils/rivalPrep';
import type { GambitsByRole } from '../utils/gambitDetector';
import type { TimeManagementReport } from '../utils/timeAnalytics';
import type { ParsedGameData } from '../utils/chessAnalytics';
import { computeDailyVolume } from '../utils/dailyVolume';
import { downloadOpponentPgn } from '../utils/pgnExport';

function formatHour12h(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const period = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${h12} ${period}`;
}

const OVERVIEW_VIEWS = [
  { id: 'plan', label: 'Cómo ganarle' },
  { id: 'repertorio', label: 'Gambitos y cambios' },
  { id: 'reloj', label: 'Reloj' },
  { id: 'actividad', label: 'Elo y horarios' },
  { id: 'rivales', label: 'Sus rivales' },
] as const;

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAY_SHORT_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

interface DailyActivityStat {
  dateKey: string;
  day: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  scoreRate: number;
}

interface PlayerOverviewProps {
  profile: PlayerProfile;
  games: NormalizedGame[];
  parsedMap: Map<string, ParsedGameData>;
  metrics: PsychologicalMetrics;
  weaknesses: OpeningSummary[];
  strengths: OpeningSummary[];
  gambits: GambitsByRole;
  timeReport: TimeManagementReport | null;
  timeAnalyzing: boolean;
  analyzedCount: number;
  prepHandle: PrepHandle;
  onOpenSheet: () => void;
  onExploreOpening: (opening: OpeningSummary) => void;
  onWatchGame: (game: NormalizedGame) => void;
  onScoutOpponent: (username: string, platform: Platform) => void;
  onFilterGamesByOpponent: (opponentName: string) => void;
  onPlayTwin?: () => void;
  onOpenQuiz?: () => void;
}

function countryName(code: string): string {
  if (code === 'XX') return 'Internacional';
  try {
    return new Intl.DisplayNames(['es'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

function OpeningRow({
  op,
  tone,
  onOpen,
}: {
  op: OpeningSummary;
  tone: 'flag' | 'felt';
  onOpen: (op: OpeningSummary) => void;
}) {
  return (
    <div className="py-3 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-ink">{op.name}</div>
        <div className="mt-0.5 text-xs text-muted">
          Tú con {op.color === 'white' ? 'Negras' : 'Blancas'}, {op.games} partidas ({op.eco})
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right">
          <div
            className={`text-base font-bold tabular-nums ${
              tone === 'flag' ? 'text-flag' : 'text-felt'
            }`}
          >
            {op.scoreRate.toFixed(0)}%
          </div>
          <div className="text-xs tabular-nums text-muted">
            {op.wins}V {op.draws}T {op.losses}D
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpen(op)}
          className="px-2.5 py-1.5 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors whitespace-nowrap"
        >
          Ver en tablero
        </button>
      </div>
    </div>
  );
}

export const PlayerOverview: React.FC<PlayerOverviewProps> = ({
  profile,
  games,
  parsedMap,
  metrics,
  weaknesses,
  strengths,
  gambits,
  timeReport,
  timeAnalyzing,
  analyzedCount,
  prepHandle,
  onOpenSheet,
  onExploreOpening,
  onWatchGame,
  onScoutOpponent,
  onFilterGamesByOpponent,
  onPlayTwin,
  onOpenQuiz,
}) => {
  const [imgError, setImgError] = useState(false);
  const [pgnExportedCount, setPgnExportedCount] = useState<number | null>(null);
  const [eloSpeedView, setEloSpeedView] = useState<
    'all' | 'bullet' | 'blitz' | 'rapid' | 'classical'
  >('all');

  const monthlyCalendar = useMemo(() => {
    const dayMap = new Map<string, DailyActivityStat>();
    const monthSet = new Set<string>();

    for (const g of games) {
      if (!g.endTime) continue;
      const dt = new Date(g.endTime * 1000);
      const y = dt.getFullYear();
      const m = dt.getMonth() + 1;
      const d = dt.getDate();
      const monthKey = `${y}-${String(m).padStart(2, '0')}`;
      const dateKey = `${monthKey}-${String(d).padStart(2, '0')}`;
      monthSet.add(monthKey);

      let entry = dayMap.get(dateKey);
      if (!entry) {
        entry = {
          dateKey,
          day: d,
          games: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          points: 0,
          scoreRate: 0,
        };
        dayMap.set(dateKey, entry);
      }

      entry.games += 1;
      if (g.result === 'win') {
        entry.wins += 1;
        entry.points += 1;
      } else if (g.result === 'draw') {
        entry.draws += 1;
        entry.points += 0.5;
      } else {
        entry.losses += 1;
      }
      entry.scoreRate = (entry.points / entry.games) * 100;
    }

    const months = Array.from(monthSet).sort();
    if (months.length === 0) {
      const now = new Date();
      months.push(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    }

    return { dayMap, months };
  }, [games]);

  const dailyVolume = useMemo(
    () => computeDailyVolume(games, profile),
    [games, profile]
  );

  const [view, setView] = useState<(typeof OVERVIEW_VIEWS)[number]['id']>('plan');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(
    () => monthlyCalendar.months[monthlyCalendar.months.length - 1]
  );
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  useEffect(() => {
    const latest = monthlyCalendar.months[monthlyCalendar.months.length - 1];
    setSelectedMonthKey(latest);
    setSelectedDayKey(null);
  }, [profile.username, monthlyCalendar.months]);

  const activeMonthKey = monthlyCalendar.months.includes(selectedMonthKey)
    ? selectedMonthKey
    : monthlyCalendar.months[monthlyCalendar.months.length - 1];

  const activeMonthData = useMemo(() => {
    const [yearStr, monthStr] = activeMonthKey.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const startOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;

    const days: DailyActivityStat[] = [];
    let totalGames = 0;
    let totalWins = 0;
    let totalDraws = 0;
    let totalLosses = 0;
    let totalPoints = 0;
    let activeDays = 0;
    let maxDayGames = 0;
    let peakDay: DailyActivityStat | null = null;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${activeMonthKey}-${String(d).padStart(2, '0')}`;
      const existing = monthlyCalendar.dayMap.get(dateKey);
      const stat: DailyActivityStat = existing ?? {
        dateKey,
        day: d,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        scoreRate: 0,
      };
      days.push(stat);
      if (stat.games > 0) {
        activeDays += 1;
        totalGames += stat.games;
        totalWins += stat.wins;
        totalDraws += stat.draws;
        totalLosses += stat.losses;
        totalPoints += stat.points;
        if (stat.games > maxDayGames) {
          maxDayGames = stat.games;
          peakDay = stat;
        }
      }
    }

    return {
      year,
      monthIndex,
      label: `${MONTH_NAMES_ES[monthIndex]} ${year}`,
      startOffset,
      days,
      totalGames,
      totalWins,
      totalDraws,
      totalLosses,
      scoreRate: totalGames > 0 ? (totalPoints / totalGames) * 100 : 0,
      activeDays,
      maxDayGames,
      peakDay,
    };
  }, [activeMonthKey, monthlyCalendar.dayMap]);

  const ratingEntries = [
    { key: 'bullet', label: 'Bullet', data: profile.ratings.bullet },
    { key: 'blitz', label: 'Blitz', data: profile.ratings.blitz },
    { key: 'rapid', label: 'Rápidas', data: profile.ratings.rapid },
    { key: 'classical', label: 'Clásicas', data: profile.ratings.classical },
  ];

  const speedConfigs: Array<{
    key: 'bullet' | 'blitz' | 'rapid' | 'classical';
    label: string;
    color: string;
  }> = [
    { key: 'bullet', label: 'Bullet', color: 'var(--series-bullet)' },
    { key: 'blitz', label: 'Blitz', color: 'var(--series-blitz)' },
    { key: 'rapid', label: 'Rápidas', color: 'var(--series-rapid)' },
    { key: 'classical', label: 'Clásicas', color: 'var(--series-classical)' },
  ];

  const availableEloSpeeds = speedConfigs.filter(
    (sp) => (metrics.ratingTrendBySpeed?.[sp.key]?.length ?? 0) > 0
  );

  const activeEloView =
    eloSpeedView !== 'all' && (metrics.ratingTrendBySpeed?.[eloSpeedView]?.length ?? 0) === 0
      ? 'all'
      : eloSpeedView;

  const chartWidth = 520;
  const chartHeight = 136;

  const activeSpeedSeries =
    activeEloView === 'all'
      ? availableEloSpeeds.map((sp) => ({
          ...sp,
          points: metrics.ratingTrendBySpeed[sp.key],
        }))
      : speedConfigs
          .filter((sp) => sp.key === activeEloView)
          .map((sp) => ({
            ...sp,
            points: metrics.ratingTrendBySpeed[sp.key],
          }));

  const allDisplayedPoints = activeSpeedSeries.flatMap((s) => s.points);
  const ratingsOnly = allDisplayedPoints.map((p) => p.rating);
  const minR = ratingsOnly.length > 0 ? Math.min(...ratingsOnly) - 15 : 1000;
  const maxR = ratingsOnly.length > 0 ? Math.max(...ratingsOnly) + 15 : 2000;
  const spanR = Math.max(10, maxR - minR);

  const datesOnly = allDisplayedPoints.map((p) => p.date);
  const minDate = datesOnly.length > 0 ? Math.min(...datesOnly) : 0;
  const maxDate = datesOnly.length > 0 ? Math.max(...datesOnly) : 1;
  const spanDate = maxDate - minDate;

  const renderedSpeedSeries = activeSpeedSeries.map((series) => {
    const pts = series.points;
    const coords = pts.map((pt, idx) => {
      const x =
        activeEloView === 'all' && spanDate > 0
          ? ((pt.date - minDate) / spanDate) * (chartWidth - 24) + 12
          : pts.length > 1
          ? (idx / (pts.length - 1)) * (chartWidth - 24) + 12
          : chartWidth / 2;
      const y = chartHeight - 16 - ((pt.rating - minR) / spanR) * (chartHeight - 32);
      return { x, y, rating: pt.rating };
    });

    const firstRating = pts[0]?.rating ?? null;
    const lastRating = pts[pts.length - 1]?.rating ?? null;
    const delta =
      firstRating !== null && lastRating !== null ? lastRating - firstRating : 0;

    return {
      ...series,
      coords,
      polyline: coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' '),
      firstRating,
      lastRating,
      delta,
    };
  });

  const weakAsBlack = weaknesses.filter((w) => w.color === 'black');
  const weakAsWhite = weaknesses.filter((w) => w.color === 'white');

  const maxHourGames = Math.max(1, ...metrics.hourlyActivity.map((h) => h.games));
  const weekdayList = metrics.weekdayActivity || [];
  const maxWeekdayGames = Math.max(1, ...weekdayList.map((d) => d.games));
  const totalWeekdayGames = weekdayList.reduce((sum, d) => sum + d.games, 0);
  const mostActiveWeekday =
    [...weekdayList].sort((a, b) => b.games - a.games)[0] || null;
  const bestWeekday =
    [...weekdayList]
      .filter((d) => d.games >= 2)
      .sort((a, b) => b.scoreRate - a.scoreRate)[0] || null;
  const weekendGames = weekdayList
    .filter((d) => d.day >= 5)
    .reduce((sum, d) => sum + d.games, 0);
  const weekendPct =
    totalWeekdayGames > 0 ? Math.round((weekendGames / totalWeekdayGames) * 100) : 0;

  const term = metrics.terminationBreakdown;
  const totalWins = term.checkmateWins + term.resignWins + term.timeoutWins;
  const totalLosses = term.checkmateLosses + term.resignLosses + term.timeoutLosses;

  return (
    <div className="flex flex-col gap-6">
      {/* Player Identity & Ratings Strip */}
      <section className="bg-paper border border-line rounded-xl p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
            {profile.avatarUrl && !imgError ? (
              <img
                src={profile.avatarUrl}
                alt={`Avatar de ${profile.username}`}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl object-cover border border-line shrink-0 bg-well"
              />
            ) : (
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl bg-well border border-line flex items-center justify-center text-base sm:text-xl font-display font-bold text-felt shrink-0">
                {profile.username.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                {profile.title && (
                  <span className="font-mono text-xs font-semibold text-felt">
                    {profile.title}
                  </span>
                )}
                <h2 className="text-xl sm:text-2xl font-display font-bold text-ink truncate">
                  {profile.username}
                </h2>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <span>{profile.platform === 'chesscom' ? 'Chess.com' : 'Lichess'}</span>
                {profile.countryCode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{countryName(profile.countryCode)}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{analyzedCount} partidas analizadas</span>
                {dailyVolume.totalGames > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setView('plan');
                        window.setTimeout(() => {
                          document
                            .getElementById('partidas-por-dia')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 60);
                      }}
                      className="font-mono tabular-nums text-felt hover:text-ink underline-offset-2 hover:underline transition-colors"
                      title="Ver desglose detallado de partidas por día"
                    >
                      {(dailyVolume.avgPerCalendarDay >= 1
                        ? dailyVolume.avgPerCalendarDay.toFixed(1)
                        : dailyVolume.avgPerCalendarDay.toFixed(2)
                      ).replace('.', ',')}{' '}
                      partidas/día
                    </button>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <a
                  href={profile.profileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-felt hover:text-ink transition-colors"
                >
                  Perfil oficial
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              {(onPlayTwin || onOpenQuiz || games.length > 0) && (
                <div className="mt-3 grid grid-cols-2 [&>*:first-child]:col-span-2 sm:flex sm:flex-wrap sm:items-center gap-2">
                  {onPlayTwin && (
                    <button
                      type="button"
                      onClick={onPlayTwin}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Jugar contra su gemelo
                    </button>
                  )}
                  {onOpenQuiz && (
                    <button
                      type="button"
                      onClick={onOpenQuiz}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Hacer el quiz
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenSheet}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-ink bg-well hover:bg-line border border-line hover:border-felt/60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5 text-felt" />
                    Ficha para imprimir
                  </button>
                  {games.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const count = downloadOpponentPgn(games, profile.username, profile.platform);
                        if (count > 0) {
                          setPgnExportedCount(count);
                          window.setTimeout(() => setPgnExportedCount(null), 2500);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-ink bg-well hover:bg-line border border-line hover:border-felt/60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      title={`Descargar las ${games.length.toLocaleString('es-ES')} partidas cargadas de ${profile.username} en un archivo .pgn`}
                    >
                      {pgnExportedCount !== null ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-felt" />
                          PGN descargado
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5 text-felt" />
                          Descargar PGN
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 lg:pt-0 border-t lg:border-t-0 lg:border-l border-line lg:pl-5">
            {ratingEntries.map((entry) => (
              <div key={entry.key} className="min-w-[72px]">
                <div className="text-xs text-muted">{entry.label}</div>
                <div className="mt-0.5 text-xl font-mono font-semibold tabular-nums text-ink">
                  {entry.data?.rating ?? '—'}
                </div>
                {entry.data?.best ? (
                  <div className="text-xs font-mono tabular-nums text-muted">
                    Máx {entry.data.best}
                  </div>
                ) : entry.data?.games ? (
                  <div className="text-xs font-mono tabular-nums text-muted">
                    {entry.data.games.toLocaleString('es-ES')} p.
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      <div
        role="tablist"
        aria-label={`Informe de ${profile.username}`}
        className="flex gap-1 overflow-x-auto no-scrollbar border-b border-line"
      >
        {OVERVIEW_VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() => setView(v.id)}
            className={`px-3 sm:px-4 py-2.5 -mb-px text-sm font-semibold border-b-[3px] whitespace-nowrap transition-colors ${
              view === v.id
                ? 'border-felt text-felt'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {view === 'plan' && (
        <>
      {/* Pre-Match Tactical Checklist */}
      <PreMatchChecklist
        profile={profile}
        metrics={metrics}
        weaknesses={weaknesses}
        strengths={strengths}
        prepHandle={prepHandle}
        onExploreOpening={onExploreOpening}
        onPlayTwin={onPlayTwin}
      />

      {/* 4 Behavioral & Psychological Scouting Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>¿Es previsible?</span>
            <Target className="w-4 h-4 text-felt" />
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-mono font-bold tabular-nums text-ink">
                {metrics.predictabilityScore}%
              </span>
              <span
                className={`text-xs font-medium ${
                  metrics.predictabilityScore >= 62
                    ? 'text-felt'
                    : metrics.predictabilityScore >= 36
                    ? 'text-felt'
                    : 'text-ink'
                }`}
              >
                {metrics.predictabilityLabel}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              {metrics.predictabilityScore >= 62
                ? 'Repite casi siempre las mismas líneas iniciales. Muy fácil preparar variantes concretas.'
                : metrics.predictabilityScore >= 36
                ? 'Alterna un repertorio principal con algunas desviaciones secundarias.'
                : 'Repertorio amplio y difícil de encasillar en una sola apertura.'}
            </p>
          </div>
        </div>

        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>¿Se hunde tras perder?</span>
            <Flame className="w-4 h-4 text-felt" />
          </div>
          {(() => {
            const td = metrics.tiltDetails;
            const riskColor =
              metrics.tiltRisk === 'Alto'
                ? 'text-flag'
                : metrics.tiltRisk === 'Moderado'
                ? 'text-felt'
                : 'text-ink';
            const deltaColor =
              td.deltaPct === null
                ? 'text-muted'
                : td.deltaPct <= -3.5
                ? 'text-flag'
                : td.deltaPct >= 0.5
                ? 'text-felt'
                : 'text-muted';

            return (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`text-2xl font-mono font-bold tabular-nums ${riskColor}`}>
                    {metrics.tiltRisk}
                  </span>
                  {td.deltaPct !== null ? (
                    <span className={`text-xs font-mono font-medium tabular-nums ${deltaColor}`}>
                      {td.deltaPct >= 0 ? '+' : ''}
                      {td.deltaPct.toFixed(1)} pts vs. normal
                    </span>
                  ) : (
                    <span className="text-xs font-mono tabular-nums text-muted">
                      Muestra reducida ({td.postLossGames}p)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 bg-well border border-line rounded-lg px-2.5 py-1.5">
                  <div>
                    <div className="text-xs text-muted">Sin derrota previa</div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-ink">
                      {td.baselineNoPriorLossRate.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">
                      Tras perder ({td.scope === 'session' ? 'sesión' : 'sig.'} · {td.postLossGames}p)
                    </div>
                    <div className="text-xs font-mono font-semibold tabular-nums text-ink">
                      {td.postLossScoreRate !== null ? `${td.postLossScoreRate.toFixed(1)}%` : '—'}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-muted leading-relaxed">
                  {td.postLossGames > 0 ? (
                    <>
                      <span className="font-mono text-ink">
                        {td.postLossWins}V·{td.postLossDraws}T·{td.postLossLosses}D
                      </span>{' '}
                      · Racha máx:{' '}
                      <span className="font-mono text-ink">
                        {td.maxSessionLossStreak > 0
                          ? `${td.maxSessionLossStreak}D en sesión`
                          : `${metrics.maxLossStreak}D`}
                      </span>
                      {metrics.maxLossStreak > td.maxSessionLossStreak && td.maxSessionLossStreak > 0
                        ? ` (${metrics.maxLossStreak}D global)`
                        : ''}
                      .{' '}
                      {td.scope === 'insufficient'
                        ? 'Aún faltan partidas tras derrota para confirmarlo.'
                        : metrics.tiltRisk === 'Alto'
                        ? 'Empeora claramente en caliente; aprieta si le ganas.'
                        : metrics.tiltRisk === 'Moderado'
                        ? 'Cede algo de nivel tras perder en la misma sesión.'
                        : td.deltaPct !== null && td.deltaPct >= 1
                        ? 'Se recupera bien: no baja su nivel tras perder.'
                        : 'Mantiene casi intacto su rendimiento tras perder.'}
                    </>
                  ) : (
                    'Sin derrotas previas en esta muestra para evaluar tilt.'
                  )}
                </p>
              </div>
            );
          })()}
        </div>

        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Partidas con 15 s o menos</span>
            <Clock className="w-4 h-4 text-felt" />
          </div>
          <div>
            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl font-mono font-bold tabular-nums text-ink">
                {metrics.clockTroubleRate.toFixed(0)}%
              </span>
              <span className="text-xs text-muted font-mono tabular-nums">
                {metrics.timeoutLosses} caídas por tiempo
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              {metrics.clocksAnalyzedCount > 0
                ? `Mide con qué frecuencia baja a 15 s o menos (${metrics.lowClockGamesCount} de ${metrics.clocksAnalyzedCount} partidas). Un valor alto indica que sufre en apuros de tiempo.`
                : `Porcentaje de derrotas por tiempo (${metrics.timeoutLosses} perdidas y ${metrics.timeoutWins} ganadas así). Indica si suele quedarse sin segundos al final.`}
            </p>
          </div>
        </div>

        <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Puntos según su color</span>
            <ShieldAlert className="w-4 h-4 text-felt" />
          </div>
          <div>
            <div className="flex items-baseline gap-4">
              <div>
                <span className="text-xs text-muted">Blancas </span>
                <span className="text-xl font-mono font-bold tabular-nums text-ink">
                  {metrics.whiteScoreRate.toFixed(1)}%
                </span>
              </div>
              <div>
                <span className="text-xs text-muted">Negras </span>
                <span className="text-xl font-mono font-bold tabular-nums text-ink">
                  {metrics.blackScoreRate.toFixed(1)}%
                </span>
              </div>
            </div>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              Duración media de sus partidas:{' '}
              <span className="font-mono text-ink">{metrics.avgMovesPerGame}</span> jugadas ({metrics.whiteGames}B / {metrics.blackGames}N).
            </p>
          </div>
        </div>
      </section>

      {/* Strategic Preparation: Weaknesses to Exploit vs Strengths to Avoid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-paper border border-line rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <div>
              <h3 className="text-base font-display font-semibold text-ink">
                Donde más falla: búscalo
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Líneas donde <span className="text-ink font-medium">{profile.username}</span>{' '}
                puntúa peor. El porcentaje es suyo.
              </p>
            </div>
          </div>

          {weaknesses.length === 0 ? (
            <p className="py-8 text-sm text-muted text-center">
              Aún no hay suficientes repeticiones con &lt;50% de efectividad en esta muestra. Prueba ampliar a 150 partidas.
            </p>
          ) : (
            <div className="divide-y divide-line mt-1">
              {[...weakAsBlack.slice(0, 3), ...weakAsWhite.slice(0, 3)].slice(0, 5).map((op) => (
                <OpeningRow key={op.key} op={op} tone="flag" onOpen={onExploreOpening} />
              ))}
            </div>
          )}
        </div>

        <div className="bg-paper border border-line rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-line">
            <div>
              <h3 className="text-base font-display font-semibold text-ink">
                Lo que mejor juega: evítalo
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Aperturas donde <span className="text-ink font-medium">{profile.username}</span>{' '}
                domina
              </p>
            </div>
          </div>

          {strengths.length === 0 ? (
            <p className="py-8 text-sm text-muted text-center">
              Sin aperturas destacadas por encima del 52% con muestra mínima suficiente.
            </p>
          ) : (
            <div className="divide-y divide-line mt-1">
              {strengths.slice(0, 5).map((op) => (
                <OpeningRow key={op.key} op={op} tone="felt" onOpen={onExploreOpening} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Mejor hora para enfrentarlo */}
      <HourlyMatchupPanel
        playerUsername={profile.username}
        hourlyActivity={metrics.hourlyActivity}
      />

      {/* Partidas por día en promedio */}
      <DailyVolumePanel playerUsername={profile.username} stats={dailyVolume} />
        </>
      )}

      {view === 'repertorio' && (
        <>
      {/* Gambits & Traps Used / Suffered */}
      <GambitsTrapsPanel
        playerUsername={profile.username}
        gambits={gambits}
        onExploreLine={onExploreOpening}
      />

      {/* Recent Repertoire Shifts Detector */}
      <RepertoireShiftsPanel
        playerUsername={profile.username}
        games={games}
        parsedMap={parsedMap}
        onExploreOpening={onExploreOpening}
      />

        </>
      )}

      {view === 'reloj' && (
        <>
      {/* Detailed Time Management & Impulsivity */}
      <TimeManagementPanel
        playerUsername={profile.username}
        report={timeReport}
        analyzing={timeAnalyzing}
      />

        </>
      )}

      {view === 'rivales' && (
        <>
      {/* Frequent Opponents Head-to-Head */}
      <FrequentOpponentsPanel
        playerUsername={profile.username}
        platform={profile.platform}
        games={games}
        onWatchGame={onWatchGame}
        onScoutOpponent={onScoutOpponent}
        onFilterGamesByOpponent={onFilterGamesByOpponent}
      />

        </>
      )}

      {view === 'actividad' && (
        <>
      {/* Elo Trajectory & Terminations */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-paper border border-line rounded-xl p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-ink">
                Tendencia de Elo por velocidad
              </h3>
              <p className="text-xs text-muted mt-0.5">
                {activeEloView === 'all'
                  ? 'Comparativa de todos los ritmos en la muestra'
                  : `Evolución en ${speedConfigs.find((s) => s.key === activeEloView)?.label || ''}`}
              </p>
            </div>

            {availableEloSpeeds.length > 1 && (
              <div className="flex items-center gap-0.5 p-0.5 bg-well rounded-md border border-line">
                <button
                  type="button"
                  onClick={() => setEloSpeedView('all')}
                  className={`px-2 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                    activeEloView === 'all'
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Todas
                </button>
                {availableEloSpeeds.map((sp) => (
                  <button
                    key={sp.key}
                    type="button"
                    onClick={() => setEloSpeedView(sp.key)}
                    className={`px-2 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                      activeEloView === sp.key
                        ? 'bg-felt text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {allDisplayedPoints.length > 0 ? (
            <>
              <div className="relative">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="w-full h-36 overflow-visible"
                >
                  <line
                    x1="12"
                    y1={16}
                    x2={chartWidth - 12}
                    y2={16}
                    stroke="var(--color-line)"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1="12"
                    y1={chartHeight / 2}
                    x2={chartWidth - 12}
                    y2={chartHeight / 2}
                    stroke="var(--color-line)"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1="12"
                    y1={chartHeight - 16}
                    x2={chartWidth - 12}
                    y2={chartHeight - 16}
                    stroke="var(--color-line)"
                    strokeDasharray="3 3"
                  />

                  <text
                    x="12"
                    y="12"
                    fill="var(--color-muted)"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {Math.round(maxR)}
                  </text>
                  <text
                    x="12"
                    y={chartHeight - 3}
                    fill="var(--color-muted)"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {Math.round(minR)}
                  </text>

                  {renderedSpeedSeries.map((series) =>
                    series.coords.length > 1 ? (
                      <polyline
                        key={series.key}
                        fill="none"
                        stroke={series.color}
                        strokeWidth={activeEloView === 'all' ? '2.1' : '2.5'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={activeEloView === 'all' ? 0.92 : 1}
                        points={series.polyline}
                      />
                    ) : series.coords.length === 1 ? (
                      <circle
                        key={series.key}
                        cx={series.coords[0].x}
                        cy={series.coords[0].y}
                        r="3.5"
                        fill={series.color}
                      />
                    ) : null
                  )}
                </svg>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-line">
                {availableEloSpeeds.map((sp) => {
                  const pts = metrics.ratingTrendBySpeed[sp.key];
                  const first = pts[0]?.rating ?? 0;
                  const last = pts[pts.length - 1]?.rating ?? 0;
                  const diff = last - first;
                  const isFocused = activeEloView === sp.key;

                  return (
                    <button
                      key={sp.key}
                      type="button"
                      onClick={() =>
                        setEloSpeedView((prev) => (prev === sp.key ? 'all' : sp.key))
                      }
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                        isFocused
                          ? 'bg-well border-felt/45'
                          : 'bg-well border-line hover:border-line'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: sp.color }}
                        />
                        {sp.label}
                      </span>
                      <span className="font-mono text-xs tabular-nums shrink-0">
                        <span className="text-ink">{last}</span>
                        {pts.length > 1 && (
                          <span
                            className={`ml-1 ${
                              diff > 0
                                ? 'text-felt'
                                : diff < 0
                                ? 'text-flag'
                                : 'text-muted'
                            }`}
                          >
                            {diff > 0 ? `+${diff}` : diff}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="h-36 flex items-center justify-center text-xs text-muted">
              Datos de Elo insuficientes.
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-paper border border-line rounded-xl p-5 flex flex-col">
          <div>
            <h3 className="text-sm font-display font-semibold text-ink mb-1">
              Finalización de partidas
            </h3>
            <p className="text-xs text-muted mb-4">
              Desglose de victorias y derrotas de {profile.username} según el desenlace
            </p>
          </div>
          <div className="space-y-5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted">Mate (V / D)</span>
              <span className="font-mono tabular-nums text-ink">
                <span className="text-felt">{term.checkmateWins}</span> /{' '}
                <span className="text-flag">{term.checkmateLosses}</span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Abandono (V / D)</span>
              <span className="font-mono tabular-nums text-ink">
                <span className="text-felt">{term.resignWins}</span> /{' '}
                <span className="text-flag">{term.resignLosses}</span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Por tiempo (V / D)</span>
              <span className="font-mono tabular-nums text-ink">
                <span className="text-felt">{term.timeoutWins}</span> /{' '}
                <span className="text-flag">{term.timeoutLosses}</span>
              </span>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-line">
              <span className="text-muted">Total V / T / D</span>
              <span className="font-mono tabular-nums text-ink font-semibold">
                {totalWins} / {term.draws} / {totalLosses}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Weekday & Hourly Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-paper border border-line rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-ink">
                Actividad por día de la semana
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Días con mayor volumen de partidas y efectividad de {profile.username}
              </p>
            </div>
            {mostActiveWeekday && mostActiveWeekday.games > 0 && (
              <span className="text-xs font-mono tabular-nums text-felt">
                Pico: {mostActiveWeekday.fullLabel} ({mostActiveWeekday.games} p.)
              </span>
            )}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-2 items-end h-36 pt-5">
            {weekdayList.map((day) => {
              const heightPct =
                day.games > 0 ? Math.max(14, (day.games / maxWeekdayGames) * 100) : 4;
              const isPeak = mostActiveWeekday?.day === day.day && day.games > 0;
              const barColor =
                day.games === 0
                  ? 'bg-well'
                  : day.scoreRate >= 55
                  ? 'bg-felt'
                  : day.scoreRate < 45
                  ? 'bg-flag'
                  : 'bg-felt';

              return (
                <div
                  key={day.day}
                  className="flex flex-col items-center justify-end h-full gap-1.5"
                  title={`${day.fullLabel}: ${day.games} partidas (${day.wins}V-${day.draws}T-${day.losses}D · ${day.scoreRate.toFixed(0)}% pts)`}
                >
                  <span className="text-xs font-mono tabular-nums text-muted">
                    {day.games > 0 ? day.games : '0'}
                  </span>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-sm transition-all ${barColor} ${
                        isPeak ? 'ring-1 ring-line' : ''
                      }`}
                    />
                  </div>
                  <div className="text-center">
                    <div
                      className={`text-xs sm:text-xs font-medium ${
                        isPeak ? 'text-felt' : 'text-ink'
                      }`}
                    >
                      {day.label}
                    </div>
                    <div className="text-xs sm:text-xs font-mono tabular-nums text-muted">
                      {day.games > 0 ? `${Math.round(day.scoreRate)}%` : '—'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              Fin de semana (Sáb–Dom):{' '}
              <strong className="font-mono text-ink">{weekendPct}%</strong> de sus partidas
            </span>
            {bestWeekday && (
              <span>
                Mejor rendimiento:{' '}
                <strong className="text-felt">
                  {bestWeekday.fullLabel} ({bestWeekday.scoreRate.toFixed(0)}%)
                </strong>
              </span>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-semibold text-ink">
                Actividad por hora (local)
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Franjas horarias donde más juega y rinde {profile.username}
              </p>
            </div>
            <span className="text-xs text-muted font-mono shrink-0">12 AM – 11 PM</span>
          </div>
          <div>
            <div className="h-36 flex items-end gap-0.5 sm:gap-1 pt-4">
              {metrics.hourlyActivity.map((bucket) => {
                const heightPct =
                  bucket.games > 0 ? Math.max(12, (bucket.games / maxHourGames) * 100) : 4;
                const barColor =
                  bucket.games === 0
                    ? 'bg-well'
                    : bucket.scoreRate >= 55
                    ? 'bg-win'
                    : bucket.scoreRate < 45
                    ? 'bg-loss'
                    : 'bg-draw';

                return (
                  <div
                    key={bucket.hour}
                    className="flex-1 flex flex-col items-center justify-end h-full group relative"
                    title={`${formatHour12h(bucket.hour)} — ${bucket.games} partidas (${bucket.scoreRate.toFixed(0)}% efectividad)`}
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-sm transition-opacity ${barColor}`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 flex justify-between text-xs font-mono text-muted">
              <span>12 AM</span>
              <span>6 AM</span>
              <span>12 PM</span>
              <span>6 PM</span>
              <span>11 PM</span>
            </div>
          </div>

          <div className="pt-3 border-t border-line flex flex-wrap items-center gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-win" />
              &ge;55% pts
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-draw" />
              45–54% pts
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-loss" />
              &lt;45% pts
            </span>
          </div>
        </div>
      </section>

      {/* Monthly Daily Activity Squares Grid */}
      {(() => {
        const monthIdxInList = monthlyCalendar.months.indexOf(activeMonthKey);
        const canPrevMonth = monthIdxInList > 0;
        const canNextMonth =
          monthIdxInList >= 0 && monthIdxInList < monthlyCalendar.months.length - 1;

        const displayedDay =
          (selectedDayKey &&
            activeMonthData.days.find((d) => d.dateKey === selectedDayKey)) ||
          activeMonthData.peakDay ||
          activeMonthData.days[0];

        const getSquareClass = (day: DailyActivityStat) => {
          if (day.games === 0) {
            return 'bg-well border-line text-muted hover:border-line';
          }
          const ratio =
            activeMonthData.maxDayGames > 0 ? day.games / activeMonthData.maxDayGames : 0;
          if (ratio >= 0.75) {
            return 'bg-felt border-transparent text-white';
          }
          if (ratio >= 0.5) {
            return 'bg-felt/75 border-transparent text-white';
          }
          if (ratio >= 0.25) {
            return 'bg-felt/40 border-transparent text-ink';
          }
          return 'bg-felt/15 border-transparent text-ink';
        };

        return (
          <section className="bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
              <div>
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-felt" />
                  <h3 className="text-sm font-display font-semibold text-ink">
                    Actividad mensual día a día
                  </h3>
                </div>
                <p className="text-xs text-muted mt-0.5">
                  Cada cuadro muestra un día del mes de {profile.username}. Toca un día para ver su detalle.
                </p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-1.5">
                <button
                  type="button"
                  disabled={!canPrevMonth}
                  onClick={() => {
                    if (canPrevMonth) {
                      setSelectedMonthKey(monthlyCalendar.months[monthIdxInList - 1]);
                      setSelectedDayKey(null);
                    }
                  }}
                  aria-label="Mes anterior"
                  className="p-1.5 rounded-lg bg-well border border-line text-ink hover:border-felt/50 disabled:opacity-35 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <select
                  value={activeMonthKey}
                  onChange={(e) => {
                    setSelectedMonthKey(e.target.value);
                    setSelectedDayKey(null);
                  }}
                  aria-label="Seleccionar mes"
                  className="px-3 py-1.5 text-xs font-semibold bg-well border border-line rounded-lg text-ink focus:outline-none focus:border-felt"
                >
                  {[...monthlyCalendar.months].reverse().map((mk) => {
                    const [yy, mm] = mk.split('-');
                    return (
                      <option key={mk} value={mk}>
                        {MONTH_NAMES_ES[Number(mm) - 1]} {yy}
                      </option>
                    );
                  })}
                </select>

                <button
                  type="button"
                  disabled={!canNextMonth}
                  onClick={() => {
                    if (canNextMonth) {
                      setSelectedMonthKey(monthlyCalendar.months[monthIdxInList + 1]);
                      setSelectedDayKey(null);
                    }
                  }}
                  aria-label="Mes siguiente"
                  className="p-1.5 rounded-lg bg-well border border-line text-ink hover:border-felt/50 disabled:opacity-35 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Monthly KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="bg-well border border-line rounded-lg px-3 py-2">
                <div className="text-xs text-muted">Partidas en {MONTH_NAMES_ES[activeMonthData.monthIndex]}</div>
                <div className="font-mono font-bold text-sm sm:text-base tabular-nums text-ink mt-0.5">
                  {activeMonthData.totalGames.toLocaleString('es-ES')}
                </div>
              </div>
              <div className="bg-well border border-line rounded-lg px-3 py-2">
                <div className="text-xs text-muted">Días con actividad</div>
                <div className="font-mono font-bold text-sm sm:text-base tabular-nums text-felt mt-0.5">
                  {activeMonthData.activeDays} / {activeMonthData.days.length}
                </div>
              </div>
              <div className="bg-well border border-line rounded-lg px-3 py-2">
                <div className="text-xs text-muted">Balance del mes</div>
                <div className="font-mono font-bold text-sm sm:text-base tabular-nums text-ink mt-0.5">
                  {activeMonthData.totalWins}V · {activeMonthData.totalDraws}T · {activeMonthData.totalLosses}D
                </div>
              </div>
              <div className="bg-well border border-line rounded-lg px-3 py-2">
                <div className="text-xs text-muted">Día pico</div>
                <div className="font-mono font-bold text-sm sm:text-base tabular-nums text-felt mt-0.5">
                  {activeMonthData.peakDay
                    ? `Día ${activeMonthData.peakDay.day} (${activeMonthData.peakDay.games} p.)`
                    : '—'}
                </div>
              </div>
            </div>

            {/* Weekday Header + Day Squares Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-8">
                <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5 text-center text-xs sm:text-xs font-medium text-muted">
                  {WEEKDAY_SHORT_ES.map((wd) => (
                    <div key={wd}>{wd}</div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                  {Array.from({ length: activeMonthData.startOffset }, (_, idx) => (
                    <div
                      key={`empty-${idx}`}
                      className="aspect-square rounded-md bg-well border border-transparent"
                      aria-hidden="true"
                    />
                  ))}

                  {activeMonthData.days.map((dayStat) => {
                    const isSelected = displayedDay?.dateKey === dayStat.dateKey;
                    return (
                      <button
                        key={dayStat.dateKey}
                        type="button"
                        onClick={() => setSelectedDayKey(dayStat.dateKey)}
                        onMouseEnter={() => setSelectedDayKey(dayStat.dateKey)}
                        title={
                          dayStat.games > 0
                            ? `${dayStat.day} de ${activeMonthData.label}: ${dayStat.games} partidas (${dayStat.wins}V-${dayStat.draws}T-${dayStat.losses}D · ${dayStat.scoreRate.toFixed(0)}%)`
                            : `${dayStat.day} de ${activeMonthData.label}: sin partidas`
                        }
                        className={`aspect-square rounded-md border p-1 sm:p-1.5 flex flex-col justify-between text-left transition-all focus:outline-none ${getSquareClass(
                          dayStat
                        )} ${isSelected ? 'ring-2 ring-white z-10' : ''}`}
                      >
                        <span className="text-xs sm:text-xs font-mono leading-none opacity-80">
                          {dayStat.day}
                        </span>
                        <span className="self-end text-xs sm:text-xs font-mono font-bold tabular-nums leading-none">
                          {dayStat.games > 0 ? dayStat.games : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Day Detail + Intensity Legend */}
              <div className="lg:col-span-4 flex flex-col gap-3">
                {displayedDay && (
                  <div className="bg-well border border-line rounded-xl p-3.5 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {displayedDay.day} de {activeMonthData.label}
                      </span>
                      <span className="text-xs font-mono font-bold tabular-nums text-felt">
                        {displayedDay.games}{' '}
                        {displayedDay.games === 1 ? 'partida' : 'partidas'}
                      </span>
                    </div>

                    {displayedDay.games > 0 ? (
                      <>
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-muted">
                          <span>
                            {displayedDay.wins}V · {displayedDay.draws}T · {displayedDay.losses}D
                          </span>
                          <span className="text-felt font-semibold">
                            {displayedDay.scoreRate.toFixed(0)}% pts
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-sm overflow-hidden flex bg-well border border-line">
                          {displayedDay.wins > 0 && (
                            <div
                              style={{
                                width: `${(displayedDay.wins / displayedDay.games) * 100}%`,
                              }}
                              className="bg-win"
                            />
                          )}
                          {displayedDay.draws > 0 && (
                            <div
                              style={{
                                width: `${(displayedDay.draws / displayedDay.games) * 100}%`,
                              }}
                              className="bg-draw"
                            />
                          )}
                          {displayedDay.losses > 0 && (
                            <div
                              style={{
                                width: `${(displayedDay.losses / displayedDay.games) * 100}%`,
                              }}
                              className="bg-loss"
                            />
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-muted">
                        Sin partidas registradas en esta fecha dentro de la muestra cargada.
                      </p>
                    )}
                  </div>
                )}

                <div className="bg-well border border-line rounded-xl p-3 flex items-center justify-between text-xs text-muted">
                  <span>Menos</span>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded-[3px] bg-well border border-line" title="0 partidas" />
                    <span className="w-3.5 h-3.5 rounded-[3px] bg-felt/15" title="Actividad baja" />
                    <span className="w-3.5 h-3.5 rounded-[3px] bg-felt/40" title="Actividad media" />
                    <span className="w-3.5 h-3.5 rounded-[3px] bg-felt/75" title="Actividad alta" />
                    <span className="w-3.5 h-3.5 rounded-[3px] bg-felt" title="Día pico" />
                  </div>
                  <span>Más</span>
                </div>
              </div>
            </div>
          </section>
        );
      })()}
        </>
      )}

    </div>
  );
};
