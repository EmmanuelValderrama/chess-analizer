import type { NormalizedGame, PlayerProfile } from '../types/chess';
import type { QuizPuzzle } from './quizGenerator';
import { playerKey, readStored, writeStored, type PlayerRef } from './storage';

const REVIEW_KEY = 'jaquescout_review_v1';

/** Días hasta el siguiente repaso según los aciertos seguidos; tras el último, se da por aprendido. */
export const REVIEW_INTERVALS = [1, 3, 7, 16, 35];

export interface ReviewCard {
  puzzle: Omit<QuizPuzzle, 'sourceGame'> & { sourceGameId?: string };
  step: number;
  dueAt: number;
}

export type ReviewDeck = Record<string, ReviewCard>;

interface StoredDeck extends PlayerRef {
  cards: ReviewDeck;
}

/** Medianoche local dentro de `days` días: lo fallado hoy por la noche toca mañana a cualquier hora. */
export function dueInDays(now: number, days: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

export function recordMiss(deck: ReviewDeck, puzzle: QuizPuzzle, now: number): ReviewDeck {
  const { sourceGame, ...rest } = puzzle;
  return {
    ...deck,
    [puzzle.id]: {
      puzzle: { ...rest, sourceGameId: sourceGame?.id ?? deck[puzzle.id]?.puzzle.sourceGameId },
      step: 0,
      dueAt: dueInDays(now, REVIEW_INTERVALS[0]),
    },
  };
}

/** Solo cuenta si ya tocaba repasarlo: acertar dos veces el mismo día no demuestra nada. */
export function recordHit(deck: ReviewDeck, id: string, now: number): ReviewDeck {
  const card = deck[id];
  if (!card || card.dueAt > now) return deck;
  const step = card.step + 1;
  if (step >= REVIEW_INTERVALS.length) {
    const { [id]: _learned, ...others } = deck;
    return others;
  }
  return { ...deck, [id]: { ...card, step, dueAt: dueInDays(now, REVIEW_INTERVALS[step]) } };
}

export function dueCards(deck: ReviewDeck, now: number): ReviewCard[] {
  return Object.values(deck)
    .filter((card) => card.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

export function cardToPuzzle(card: ReviewCard, games: NormalizedGame[]): QuizPuzzle {
  const { sourceGameId, ...puzzle } = card.puzzle;
  return { ...puzzle, sourceGame: games.find((game) => game.id === sourceGameId) };
}

function isCard(value: unknown): value is ReviewCard {
  const card = value as Partial<ReviewCard> | null;
  return Boolean(
    card && typeof card.dueAt === 'number' && typeof card.step === 'number' && card.puzzle?.fen
  );
}

function readDecks(): StoredDeck[] {
  return Object.values(readStored(REVIEW_KEY) ?? {}).flatMap((value) => {
    const stored = value as Partial<StoredDeck> | null;
    if (!stored || typeof stored.username !== 'string' || !stored.cards) return [];
    const cards = Object.fromEntries(
      Object.entries(stored.cards).filter(([, card]) => isCard(card))
    );
    const platform = stored.platform === 'lichess' ? 'lichess' : 'chesscom';
    return [{ username: stored.username, platform, cards }];
  });
}

export function loadDeck(profile: PlayerProfile): ReviewDeck {
  const key = playerKey(profile);
  return readDecks().find((deck) => playerKey(deck) === key)?.cards ?? {};
}

export function saveDeck(profile: PlayerProfile, cards: ReviewDeck): boolean {
  const all = { ...(readStored(REVIEW_KEY) ?? {}) };
  const key = playerKey(profile);
  if (Object.keys(cards).length === 0) delete all[key];
  else all[key] = { username: profile.username, platform: profile.platform, cards };
  return writeStored(REVIEW_KEY, all);
}

/** Rivales con ejercicios que toca repasar hoy. */
export function listDueReviews(now: number): Array<PlayerRef & { due: number }> {
  return readDecks()
    .map(({ username, platform, cards }) => ({
      username,
      platform,
      due: dueCards(cards, now).length,
    }))
    .filter((deck) => deck.due > 0)
    .sort((a, b) => b.due - a.due);
}
