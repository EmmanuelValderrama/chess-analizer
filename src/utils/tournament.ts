import type { NormalizedGame, Platform, PlayerProfile, ScoutTimeFilter } from '../types/chess';
import {
  buildOpeningTree,
  computeOpeningsSummary,
  computePsychologicalMetrics,
  type ParsedGameData,
} from './chessAnalytics';
import { detectGambitsAndTraps } from './gambitDetector';
import { digestRepertoire, type RepertoireDigest } from './repertoireDigest';
import { isValidUsername, parseTimeFilter } from '../shared/scoutCore';
import { playerKey, readStored, writeStored, type PlayerRef } from './storage';

const TOURNAMENT_KEY = 'jaquescout_tournament_v1';
export const MAX_RIVALS = 20;

export type RatedClass = NormalizedGame['timeClass'];

export interface RivalSummary {
  fetchedAt: number;
  title?: string;
  games: number;
  rating: number | null;
  ratingClass: RatedClass;
  whiteGames: number;
  blackGames: number;
  whiteScore: number;
  blackScore: number;
  repertoire: RepertoireDigest;
  style: string[];
  weakPoints: string[];
}

export interface TournamentRival extends PlayerRef {
  summary: RivalSummary | null;
}

export interface Tournament {
  timeClass: ScoutTimeFilter;
  rivals: TournamentRival[];
}

export function loadTournament(): Tournament {
  const raw = readStored(TOURNAMENT_KEY);
  const rivals = Array.isArray(raw?.rivals) ? (raw.rivals as TournamentRival[]) : [];
  return {
    timeClass: parseTimeFilter(raw?.timeClass),
    rivals: rivals
      .filter((r) => r && typeof r.username === 'string')
      .map((r) => ({
        username: r.username,
        platform: r.platform === 'lichess' ? 'lichess' : 'chesscom',
        summary: r.summary?.repertoire ? r.summary : null,
      })),
  };
}

export function saveTournament(tournament: Tournament): boolean {
  return writeStored(TOURNAMENT_KEY, tournament);
}

/** Admite varios usuarios separados por comas, espacios o saltos de línea. */
export function addRivals(
  rivals: TournamentRival[],
  text: string,
  platform: Platform
): { rivals: TournamentRival[]; invalid: string[]; overflow: number } {
  const next = [...rivals];
  const seen = new Set(rivals.map(playerKey));
  const invalid: string[] = [];
  let overflow = 0;
  for (const username of text.split(/[\s,;]+/).filter(Boolean)) {
    if (!isValidUsername(username)) {
      invalid.push(username);
      continue;
    }
    const key = playerKey({ platform, username });
    if (seen.has(key)) continue;
    if (next.length >= MAX_RIVALS) {
      overflow += 1;
      continue;
    }
    seen.add(key);
    next.push({ username, platform, summary: null });
  }
  return { rivals: next, invalid, overflow };
}

function mostPlayedClass(games: NormalizedGame[]): RatedClass {
  const counts = new Map<RatedClass, number>();
  for (const game of games) counts.set(game.timeClass, (counts.get(game.timeClass) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'blitz';
}

export function summarizeRival(
  profile: PlayerProfile,
  games: NormalizedGame[],
  parsed: Map<string, ParsedGameData>,
  now: number
): RivalSummary {
  const metrics = computePsychologicalMetrics(games, parsed);
  const openings = computeOpeningsSummary(games, parsed);
  const gambits = detectGambitsAndTraps(games, parsed);
  const ratingClass = mostPlayedClass(games);

  const gambitGames = [...gambits.usedAsWhite, ...gambits.usedAsBlack].reduce(
    (sum, g) => sum + g.games,
    0
  );
  const style: string[] = [
    metrics.predictabilityLabel === 'Moderado' ? 'Algo previsible' : metrics.predictabilityLabel,
  ];
  if (metrics.avgMovesPerGame >= 42) style.push('Partidas largas');
  else if (metrics.avgMovesPerGame <= 30) style.push('Partidas cortas');
  if (gambitGames / games.length >= 0.15) style.push('Le gustan los gambitos');

  const weakPoints: string[] = [];
  const opening = openings.weaknesses[0];
  if (opening) {
    weakPoints.push(
      `${opening.name} con ${opening.color === 'white' ? 'Blancas' : 'Negras'} (${opening.scoreRate.toFixed(0)}% en ${opening.games})`
    );
  }
  if (metrics.clockTroubleRate >= 40) {
    weakPoints.push(`Se apura de reloj (${metrics.clockTroubleRate.toFixed(0)}%)`);
  }
  if (metrics.tiltRisk === 'Alto') weakPoints.push('Baja su nivel tras perder');
  const enoughOfBoth = metrics.whiteGames >= 10 && metrics.blackGames >= 10;
  const colorGap = metrics.whiteScoreRate - metrics.blackScoreRate;
  if (enoughOfBoth && Math.abs(colorGap) >= 8) {
    weakPoints.push(`Flojea con ${colorGap > 0 ? 'Negras' : 'Blancas'}`);
  }

  return {
    fetchedAt: now,
    title: profile.title,
    games: games.length,
    rating: profile.ratings[ratingClass]?.rating ?? null,
    ratingClass,
    whiteGames: metrics.whiteGames,
    blackGames: metrics.blackGames,
    whiteScore: metrics.whiteScoreRate,
    blackScore: metrics.blackScoreRate,
    repertoire: digestRepertoire(
      buildOpeningTree(games, parsed, 'white'),
      buildOpeningTree(games, parsed, 'black')
    ),
    style,
    weakPoints: weakPoints.slice(0, 3),
  };
}
