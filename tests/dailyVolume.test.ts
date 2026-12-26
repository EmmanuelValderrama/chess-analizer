import { describe, expect, it } from 'vitest';
import { computeDailyVolume } from '../src/utils/dailyVolume';
import type { NormalizedGame } from '../src/types/chess';

function makeGame(
  id: string,
  isoDate: string,
  timeClass: NormalizedGame['timeClass'] = 'blitz'
): NormalizedGame {
  return {
    id,
    url: `https://lichess.org/${id}`,
    platform: 'lichess',
    endTime: Math.floor(new Date(isoDate).getTime() / 1000),
    timeClass,
    timeControl: '180+0',
    rated: true,
    playerColor: 'white',
    playerRating: 1800,
    opponentName: 'Rival',
    opponentRating: 1800,
    result: 'win',
    termination: 'resign',
    eco: 'C50',
    openingName: 'Italian Game',
    pgn: '1. e4 e5',
  };
}

describe('computeDailyVolume', () => {
  it('returns zeros when no valid games exist', () => {
    const res = computeDailyVolume([], undefined, Date.UTC(2026, 5, 15, 12));
    expect(res.totalGames).toBe(0);
    expect(res.avgPerCalendarDay).toBe(0);
    expect(res.avgPerActiveDay).toBe(0);
    expect(res.peakDay).toBeNull();
    expect(res.recentWindows).toHaveLength(3);
  });

  it('computes calendar avg, active avg, median, streak, peak, and speed breakdown', () => {
    const nowMs = new Date(2026, 5, 10, 12, 0, 0).getTime();
    const games: NormalizedGame[] = [
      // June 1: 2 blitz
      makeGame('1', '2026-06-01T12:00:00', 'blitz'),
      makeGame('2', '2026-06-01T14:00:00', 'blitz'),
      // June 2: 4 bullet (consecutive day 2)
      makeGame('3', '2026-06-02T10:00:00', 'bullet'),
      makeGame('4', '2026-06-02T11:00:00', 'bullet'),
      makeGame('5', '2026-06-02T12:00:00', 'bullet'),
      makeGame('6', '2026-06-02T13:00:00', 'bullet'),
      // June 3: 6 rapid (consecutive day 3 — peak day)
      makeGame('7', '2026-06-03T10:00:00', 'rapid'),
      makeGame('8', '2026-06-03T11:00:00', 'rapid'),
      makeGame('9', '2026-06-03T12:00:00', 'rapid'),
      makeGame('10', '2026-06-03T13:00:00', 'rapid'),
      makeGame('11', '2026-06-03T14:00:00', 'rapid'),
      makeGame('12', '2026-06-03T15:00:00', 'rapid'),
      // June 10: 2 blitz (gap from June 4..9 -> span = 10 days, active = 4 days)
      makeGame('13', '2026-06-10T09:00:00', 'blitz'),
      makeGame('14', '2026-06-10T10:00:00', 'blitz'),
    ];

    const res = computeDailyVolume(games, undefined, nowMs);

    expect(res.totalGames).toBe(14);
    expect(res.spanDays).toBe(10);
    expect(res.activeDays).toBe(4);
    expect(res.activeDaysPct).toBeCloseTo(40, 5);
    expect(res.avgPerCalendarDay).toBeCloseTo(1.4, 5);
    expect(res.avgPerActiveDay).toBeCloseTo(3.5, 5);
    // sorted active day counts: [2, 2, 4, 6] -> median = 3
    expect(res.medianPerActiveDay).toBe(3);
    expect(res.maxActiveStreak).toBe(3);
    expect(res.peakDay?.games).toBe(6);

    const w7 = res.recentWindows.find((w) => w.windowDays === 7)!;
    // June 4..10 inclusive -> only June 10 (2 games)
    expect(w7.games).toBe(2);
    expect(w7.effectiveDays).toBe(7);
    expect(w7.isPartialSample).toBe(false);
    expect(w7.avgPerCalendarDay).toBeCloseTo(2 / 7, 5);

    const w30 = res.recentWindows.find((w) => w.windowDays === 30)!;
    // sample only goes back 10 days from June 10
    expect(w30.isPartialSample).toBe(true);
    expect(w30.effectiveDays).toBe(10);
    expect(w30.games).toBe(14);
    expect(w30.avgPerCalendarDay).toBeCloseTo(1.4, 5);

    const rapid = res.bySpeed.find((s) => s.key === 'rapid')!;
    expect(rapid.games).toBe(6);
    expect(rapid.avgPerCalendarDay).toBeCloseTo(0.6, 5);
  });

  it('computes lifetime average from profile totals and joinedAt', () => {
    const joinedAt = Math.floor(new Date(2026, 5, 1, 12, 0, 0).getTime() / 1000);
    const nowMs = new Date(2026, 5, 10, 12, 0, 0).getTime();
    const res = computeDailyVolume(
      [makeGame('1', '2026-06-10T10:00:00')],
      { joinedAt, totals: { games: 100, wins: 50, losses: 40, draws: 10 } },
      nowMs
    );

    expect(res.lifetimeAvgPerDay).not.toBeNull();
    expect(res.lifetimeAvgPerDay?.accountDays).toBe(10);
    expect(res.lifetimeAvgPerDay?.avg).toBeCloseTo(10, 5);
  });
});
