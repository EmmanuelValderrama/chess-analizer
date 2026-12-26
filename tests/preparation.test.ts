import { describe, expect, it } from 'vitest';
import type { NormalizedGame, PlayerProfile } from '../src/types/chess';
import { INITIAL_FEN, parseAllGames } from '../src/utils/chessAnalytics';
import type { QuizPuzzle } from '../src/utils/quizGenerator';
import { applyEngineReview } from '../src/utils/quizReview';
import { addPrepLine, EMPTY_PREP, formatLine, normalizePrep } from '../src/utils/rivalPrep';
import {
  dueCards,
  dueInDays,
  recordHit,
  recordMiss,
  REVIEW_INTERVALS,
  type ReviewDeck,
} from '../src/utils/spacedReview';
import { formatEval, parseInfoLine, pvToSan, type EngineLine } from '../src/utils/stockfish';
import { addRivals, MAX_RIVALS, summarizeRival } from '../src/utils/tournament';

const line = (uci: string, cp: number | null, mate: number | null = null): EngineLine => ({
  rank: 1,
  depth: 14,
  cp,
  mate,
  pv: [uci],
});

const puzzle = (extra: Partial<QuizPuzzle> = {}): QuizPuzzle => ({
  id: 'p1',
  category: 'gambito',
  categoryLabel: 'Refutar gambito',
  title: 't',
  prompt: 'p',
  fen: INITIAL_FEN,
  userColor: 'white',
  rivalLastMove: null,
  setupMoves: [],
  eco: 'A00',
  openingName: 'x',
  bestMove: { san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4', evalCp: 0 },
  acceptableUcis: ['e2e4'],
  hint: 'h',
  explanation: 'Original.',
  ...extra,
});

describe('Stockfish', () => {
  it('pasa la puntuación al punto de vista de las blancas', () => {
    const info = 'info depth 12 seldepth 18 multipv 2 score cp 35 nodes 9 pv e7e5 g1f3';
    expect(parseInfoLine(info, false)).toEqual({
      rank: 2,
      depth: 12,
      cp: -35,
      mate: null,
      pv: ['e7e5', 'g1f3'],
    });
    expect(parseInfoLine('info depth 5 score mate -3 pv e2e4', true)?.mate).toBe(-3);
  });

  it('ignora cotas y mensajes sin variante', () => {
    expect(parseInfoLine('info depth 9 score cp 20 lowerbound pv e2e4', true)).toBeNull();
    expect(parseInfoLine('info string NNUE evaluation', true)).toBeNull();
    expect(parseInfoLine('bestmove e2e4', true)).toBeNull();
  });

  it('escribe evaluaciones y variantes legibles', () => {
    expect(formatEval({ cp: 134, mate: null })).toBe('+1.3');
    expect(formatEval({ cp: -4, mate: null })).toBe('0.0');
    expect(formatEval({ cp: null, mate: -2 })).toBe('−M2');
    expect(pvToSan(INITIAL_FEN, ['e2e4', 'e7e5', 'e2e4'])).toEqual(['e4', 'e5']);
  });
});

describe('comprobación del quiz', () => {
  it('acepta también las jugadas equivalentes', () => {
    const lines = [line('d2d4', 40), line('e2e4', 30), line('a2a3', -20)];
    const checked = applyEngineReview(puzzle(), lines, lines[1]);
    expect(checked?.bestMove.san).toBe('e4');
    expect(checked?.acceptableUcis).toEqual(['e2e4', 'd2d4']);
  });

  it('sustituye una solución mala, también con negras', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const bad = puzzle({
      fen,
      userColor: 'black',
      bestMove: { san: 'f6', uci: 'f7f6', from: 'f7', to: 'f6', evalCp: 0 },
      acceptableUcis: ['f7f6'],
    });
    const checked = applyEngineReview(bad, [line('e7e5', 30)], line('f7f6', 180));
    expect(checked?.bestMove.san).toBe('e5');
    expect(checked?.acceptableUcis).toEqual(['e7e5']);
  });

  it('descarta un «error» que no da ventaja', () => {
    const blunder = puzzle({ category: 'error_real' });
    expect(applyEngineReview(blunder, [line('e2e4', 60)], line('e2e4', 60))).toBeNull();
    expect(applyEngineReview(blunder, [line('e2e4', null, 3)], line('e2e4', null, 3))).not.toBeNull();
  });
});

describe('repaso espaciado', () => {
  const now = new Date(2026, 0, 10, 23, 30).getTime();

  it('lo fallado por la noche toca al día siguiente', () => {
    const deck = recordMiss({}, puzzle(), now);
    expect(dueCards(deck, now)).toHaveLength(0);
    expect(dueCards(deck, new Date(2026, 0, 11, 0, 5).getTime())).toHaveLength(1);
  });

  it('no avanza si aún no tocaba', () => {
    const deck = recordMiss({}, puzzle(), now);
    expect(recordHit(deck, 'p1', now)).toBe(deck);
  });

  it('espacia los aciertos, retrocede al fallar y termina por aprenderse', () => {
    let deck: ReviewDeck = recordMiss({}, puzzle(), now);
    let today = deck.p1.dueAt;
    deck = recordHit(deck, 'p1', today);
    expect(deck.p1.dueAt).toBe(dueInDays(today, 3));
    deck = recordMiss(deck, puzzle(), deck.p1.dueAt);
    expect(deck.p1.step).toBe(0);
    for (let i = 0; i < REVIEW_INTERVALS.length; i++) {
      today = deck.p1.dueAt;
      deck = recordHit(deck, 'p1', today);
    }
    expect(deck.p1).toBeUndefined();
  });
});

describe('preparación', () => {
  it('no duplica líneas y tolera datos dañados', () => {
    const once = addPrepLine(EMPTY_PREP, 'white', ['e4', 'c5', 'Nf3']);
    expect(addPrepLine(once, 'white', ['e4', 'c5', 'Nf3'])).toBe(once);
    expect(addPrepLine(once, 'black', ['e4', 'c5', 'Nf3']).lines).toHaveLength(2);
    expect(formatLine(once.lines[0].moves)).toBe('1.e4 c5 2.Nf3');
    expect(normalizePrep({ notes: 3, lines: [null, { moves: [] }] })).toEqual(EMPTY_PREP);
  });
});

describe('modo torneo', () => {
  it('añade varios rivales sin repetir ni pasarse del límite', () => {
    const { rivals, invalid } = addRivals([], 'Ana, beto\nANA  mal!nombre', 'lichess');
    expect(rivals.map((r) => r.username)).toEqual(['Ana', 'beto']);
    expect(invalid).toEqual(['mal!nombre']);
    const many = Array.from({ length: MAX_RIVALS + 2 }, (_, i) => `j${i}`).join(',');
    expect(addRivals([], many, 'chesscom').overflow).toBe(2);
  });

  it('resume repertorio, Elo y punto débil', () => {
    const base: NormalizedGame = {
      id: '',
      url: '',
      platform: 'lichess',
      endTime: 0,
      timeClass: 'rapid',
      timeControl: '600+0',
      rated: true,
      playerColor: 'white',
      playerRating: 1500,
      opponentName: 'Beto',
      opponentRating: 1500,
      result: 'win',
      termination: 'resign',
      eco: 'C20',
      openingName: 'Italian Game',
      pgn: 'e4 e5 Nf3 Nc6',
    };
    const games = Array.from({ length: 24 }, (_, i): NormalizedGame => ({
      ...base,
      id: `g${i}`,
      endTime: 1_700_000_000 + i * 90_000,
      ...(i % 2 === 0
        ? {}
        : { playerColor: 'black', result: 'loss', eco: 'B01', openingName: 'Scandinavian Defense', pgn: 'e4 d5 exd5 Qxd5' }),
    }));
    const profile: PlayerProfile = {
      platform: 'lichess',
      username: 'Ana',
      displayName: 'Ana',
      profileUrl: '',
      ratings: { bullet: { rating: 1 }, blitz: { rating: 2 }, rapid: { rating: 1800 } },
    };
    const summary = summarizeRival(profile, games, parseAllGames(games), 5);
    expect(summary).toMatchObject({ rating: 1800, ratingClass: 'rapid', whiteScore: 100, blackScore: 0 });
    expect(summary.repertoire.white).toEqual([{ san: 'e4', pct: 100 }]);
    expect(summary.repertoire.black).toEqual([
      { against: 'e4', replies: [{ san: 'd5', pct: 100 }] },
    ]);
    expect(summary.weakPoints.some((w) => w.includes('con Negras (0% en 12)'))).toBe(true);
  });
});
