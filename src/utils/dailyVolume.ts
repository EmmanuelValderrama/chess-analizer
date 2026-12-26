import type { NormalizedGame, PlayerProfile } from '../types/chess';

export type SpeedKey = 'bullet' | 'blitz' | 'rapid' | 'classical';

export interface DailyWindowStat {
  windowDays: 7 | 30 | 90;
  effectiveDays: number;
  isPartialSample: boolean;
  games: number;
  activeDays: number;
  avgPerCalendarDay: number;
  avgPerActiveDay: number;
}

export interface MonthlyDailyAvg {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  games: number;
  daysElapsed: number;
  activeDays: number;
  avgPerCalendarDay: number;
  avgPerActiveDay: number;
}

export interface SpeedDailyStat {
  key: SpeedKey;
  games: number;
  sharePct: number;
  avgPerCalendarDay: number;
}

export interface DailyVolumeStats {
  totalGames: number;
  spanDays: number;
  activeDays: number;
  activeDaysPct: number;
  avgPerCalendarDay: number;
  avgPerActiveDay: number;
  medianPerActiveDay: number;
  avgPerWeek: number;
  avgPerMonth: number;
  maxActiveStreak: number;
  peakDay: {
    dateKey: string;
    label: string;
    games: number;
  } | null;
  firstDateLabel: string | null;
  lastDateLabel: string | null;
  recentWindows: DailyWindowStat[];
  monthlyAverages: MonthlyDailyAvg[];
  bySpeed: SpeedDailyStat[];
  lifetimeAvgPerDay: {
    avg: number;
    totalGames: number;
    accountDays: number;
  } | null;
}

const MONTH_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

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

/** Converts a local calendar date (y, m, d) to a DST-safe UTC day ordinal. */
function localDayOrdinal(y: number, mZeroBased: number, d: number): number {
  return Math.floor(Date.UTC(y, mZeroBased, d) / 86_400_000);
}

function formatDateKey(y: number, mZeroBased: number, d: number): string {
  return `${y}-${String(mZeroBased + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatShortDate(y: number, mZeroBased: number, d: number): string {
  return `${d} ${MONTH_SHORT_ES[mZeroBased].toLowerCase()} ${y}`;
}

function formatNumericDate(y: number, mZeroBased: number, d: number): string {
  return `${String(d).padStart(2, '0')}/${String(mZeroBased + 1).padStart(2, '0')}/${y}`;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Computes comprehensive daily game-volume metrics for a player's loaded games.
 * Uses local calendar days and DST-safe day ordinals.
 */
export function computeDailyVolume(
  games: NormalizedGame[],
  profile?: Pick<PlayerProfile, 'totals' | 'joinedAt'>,
  nowMs: number = Date.now()
): DailyVolumeStats {
  const validGames = games.filter((g) => Number.isFinite(g.endTime) && g.endTime > 0);

  const lifetimeAvgPerDay = (() => {
    const totalLifetime = profile?.totals?.games ?? 0;
    const joinedAt = profile?.joinedAt ?? 0;
    if (totalLifetime <= 0 || joinedAt <= 0) return null;
    const nowSec = Math.floor(nowMs / 1000);
    if (joinedAt > nowSec) return null;
    const joinedDt = new Date(joinedAt * 1000);
    const nowDt = new Date(nowMs);
    const accountDays = Math.max(
      1,
      localDayOrdinal(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate()) -
        localDayOrdinal(joinedDt.getFullYear(), joinedDt.getMonth(), joinedDt.getDate()) +
        1
    );
    return {
      avg: totalLifetime / accountDays,
      totalGames: totalLifetime,
      accountDays,
    };
  })();

  if (validGames.length === 0) {
    return {
      totalGames: 0,
      spanDays: 0,
      activeDays: 0,
      activeDaysPct: 0,
      avgPerCalendarDay: 0,
      avgPerActiveDay: 0,
      medianPerActiveDay: 0,
      avgPerWeek: 0,
      avgPerMonth: 0,
      maxActiveStreak: 0,
      peakDay: null,
      firstDateLabel: null,
      lastDateLabel: null,
      recentWindows: ([7, 30, 90] as const).map((windowDays) => ({
        windowDays,
        effectiveDays: windowDays,
        isPartialSample: false,
        games: 0,
        activeDays: 0,
        avgPerCalendarDay: 0,
        avgPerActiveDay: 0,
      })),
      monthlyAverages: [],
      bySpeed: [],
      lifetimeAvgPerDay,
    };
  }

  const dayCounts = new Map<number, { dateKey: string; label: string; games: number }>();
  const monthBuckets = new Map<
    string,
    { year: number; monthIndex: number; games: number; activeOrdinals: Set<number> }
  >();
  const speedCounts: Record<SpeedKey, number> = {
    bullet: 0,
    blitz: 0,
    rapid: 0,
    classical: 0,
  };

  let minOrdinal = Infinity;
  let maxOrdinal = -Infinity;
  let minY = 0;
  let minM = 0;
  let minD = 0;
  let maxY = 0;
  let maxM = 0;
  let maxD = 0;

  for (const g of validGames) {
    const dt = new Date(g.endTime * 1000);
    const y = dt.getFullYear();
    const m = dt.getMonth();
    const d = dt.getDate();
    const ord = localDayOrdinal(y, m, d);

    if (ord < minOrdinal) {
      minOrdinal = ord;
      minY = y;
      minM = m;
      minD = d;
    }
    if (ord > maxOrdinal) {
      maxOrdinal = ord;
      maxY = y;
      maxM = m;
      maxD = d;
    }

    const existing = dayCounts.get(ord);
    if (existing) {
      existing.games += 1;
    } else {
      dayCounts.set(ord, {
        dateKey: formatDateKey(y, m, d),
        label: formatShortDate(y, m, d),
        games: 1,
      });
    }

    const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
    let mBucket = monthBuckets.get(monthKey);
    if (!mBucket) {
      mBucket = { year: y, monthIndex: m, games: 0, activeOrdinals: new Set<number>() };
      monthBuckets.set(monthKey, mBucket);
    }
    mBucket.games += 1;
    mBucket.activeOrdinals.add(ord);

    if (g.timeClass in speedCounts) {
      speedCounts[g.timeClass] += 1;
    }
  }

  const totalGames = validGames.length;
  const spanDays = Math.max(1, maxOrdinal - minOrdinal + 1);
  const activeDays = dayCounts.size;
  const avgPerCalendarDay = totalGames / spanDays;
  const avgPerActiveDay = totalGames / activeDays;

  const activeCountsArr = Array.from(dayCounts.values()).map((d) => d.games);
  const medianPerActiveDay = computeMedian(activeCountsArr);

  let peakDay: DailyVolumeStats['peakDay'] = null;
  for (const d of dayCounts.values()) {
    if (!peakDay || d.games > peakDay.games || (d.games === peakDay.games && d.dateKey > peakDay.dateKey)) {
      peakDay = { dateKey: d.dateKey, label: d.label, games: d.games };
    }
  }

  const sortedOrdinals = Array.from(dayCounts.keys()).sort((a, b) => a - b);
  let maxActiveStreak = 1;
  let currentStreak = 1;
  for (let i = 1; i < sortedOrdinals.length; i++) {
    if (sortedOrdinals[i] === sortedOrdinals[i - 1] + 1) {
      currentStreak += 1;
      if (currentStreak > maxActiveStreak) maxActiveStreak = currentStreak;
    } else {
      currentStreak = 1;
    }
  }

  const nowDt = new Date(nowMs);
  const todayOrdinal = localDayOrdinal(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate());
  const anchorOrdinal = Math.max(todayOrdinal, maxOrdinal);
  const sampleCoveredDays = Math.max(1, anchorOrdinal - minOrdinal + 1);

  const recentWindows: DailyWindowStat[] = ([7, 30, 90] as const).map((windowDays) => {
    const startOrdinal = anchorOrdinal - windowDays + 1;
    let windowGames = 0;
    let windowActiveDays = 0;

    for (const [ord, info] of dayCounts.entries()) {
      if (ord >= startOrdinal && ord <= anchorOrdinal) {
        windowGames += info.games;
        windowActiveDays += 1;
      }
    }

    const isPartialSample = sampleCoveredDays < windowDays;
    const effectiveDays = isPartialSample ? sampleCoveredDays : windowDays;

    return {
      windowDays,
      effectiveDays,
      isPartialSample,
      games: windowGames,
      activeDays: windowActiveDays,
      avgPerCalendarDay: windowGames / effectiveDays,
      avgPerActiveDay: windowActiveDays > 0 ? windowGames / windowActiveDays : 0,
    };
  });

  const sortedMonthKeys = Array.from(monthBuckets.keys()).sort().slice(-6);
  const monthlyAverages: MonthlyDailyAvg[] = sortedMonthKeys.map((monthKey) => {
    const b = monthBuckets.get(monthKey)!;
    const monthDays = new Date(b.year, b.monthIndex + 1, 0).getDate();
    const isCurrentMonth =
      b.year === nowDt.getFullYear() && b.monthIndex === nowDt.getMonth();
    const daysElapsed = isCurrentMonth ? Math.max(1, Math.min(monthDays, nowDt.getDate())) : monthDays;
    const mActive = b.activeOrdinals.size;

    return {
      monthKey,
      shortLabel: `${MONTH_SHORT_ES[b.monthIndex]} ${String(b.year).slice(-2)}`,
      fullLabel: `${MONTH_NAMES_ES[b.monthIndex]} ${b.year}`,
      games: b.games,
      daysElapsed,
      activeDays: mActive,
      avgPerCalendarDay: b.games / daysElapsed,
      avgPerActiveDay: mActive > 0 ? b.games / mActive : 0,
    };
  });

  const bySpeed: SpeedDailyStat[] = (['bullet', 'blitz', 'rapid', 'classical'] as const)
    .filter((key) => speedCounts[key] > 0)
    .map((key) => ({
      key,
      games: speedCounts[key],
      sharePct: (speedCounts[key] / totalGames) * 100,
      avgPerCalendarDay: speedCounts[key] / spanDays,
    }));

  return {
    totalGames,
    spanDays,
    activeDays,
    activeDaysPct: (activeDays / spanDays) * 100,
    avgPerCalendarDay,
    avgPerActiveDay,
    medianPerActiveDay,
    avgPerWeek: avgPerCalendarDay * 7,
    avgPerMonth: avgPerCalendarDay * 30,
    maxActiveStreak,
    peakDay,
    firstDateLabel: formatNumericDate(minY, minM, minD),
    lastDateLabel: formatNumericDate(maxY, maxM, maxD),
    recentWindows,
    monthlyAverages,
    bySpeed,
    lifetimeAvgPerDay,
  };
}
