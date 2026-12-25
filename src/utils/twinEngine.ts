import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type { PlayerProfile, TreeMoveStat } from '../types/chess';
import { normalizeFenKey } from './chessAnalytics';

export type TwinOpeningMode = 'weighted' | 'mainline';
export type TwinStrengthMode = 'auto' | 'relaxed' | 'competitive' | 'max';

export interface TwinMoveChoice {
  from: string;
  to: string;
  san: string;
  nextFen: string;
  source: 'book' | 'engine';
  bookGames?: number;
  bookFrequency?: number;
  evalCp?: number;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (rank 8 at index 0 -> rank 1 at index 7)
const PST_PAWN = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 27, 27, 10, 5, 5],
  [0, 0, 0, 24, 24, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -22, -22, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const PST_KNIGHT = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 12, 16, 16, 12, 0, -30],
  [-30, 5, 16, 22, 22, 16, 5, -30],
  [-30, 0, 16, 22, 22, 16, 0, -30],
  [-30, 5, 12, 16, 16, 12, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const PST_BISHOP = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 8, 12, 12, 8, 0, -10],
  [-10, 6, 6, 12, 12, 6, 6, -10],
  [-10, 0, 12, 12, 12, 12, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const PST_ROOK = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [8, 14, 14, 14, 14, 14, 14, 8],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 0, 6, 6, 0, 0, 0],
];

const PST_QUEEN = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-5, 0, 5, 5, 5, 5, 0, -5],
  [0, 0, 5, 5, 5, 5, 0, -5],
  [-10, 5, 5, 5, 5, 5, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const PST_KING_MID = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 32, 10, 0, 0, 10, 32, 20],
];

// Sin damas ni mucho material el rey debe centralizarse en vez de esconderse.
const PST_KING_END = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 30, 40, 40, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

const PST_MAP: Record<Exclude<PieceSymbol, 'k'>, number[][]> = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
};

const MATE_SCORE = 99000;
const ENDGAME_MATERIAL = 2600; // piezas sin peones, sumando ambos bandos
const MAX_CAPTURE_PLIES = 4;

/** Evaluación estática desde el punto de vista de quien mueve. */
function evaluateBoard(chess: Chess): number {
  let score = 0;
  let pieceMaterial = 0;
  const kings: Array<{ row: number; col: number; sign: number }> = [];

  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const sign = sq.color === 'w' ? 1 : -1;
      const row = sq.color === 'w' ? r : 7 - r;
      if (sq.type === 'k') {
        kings.push({ row, col: c, sign });
        continue;
      }
      if (sq.type !== 'p') pieceMaterial += PIECE_VALUES[sq.type];
      score += sign * (PIECE_VALUES[sq.type] + PST_MAP[sq.type][row][c]);
    }
  }

  const kingTable = pieceMaterial <= ENDGAME_MATERIAL ? PST_KING_END : PST_KING_MID;
  for (const k of kings) score += k.sign * kingTable[k.row][k.col];
  return chess.turn() === 'w' ? score : -score;
}

function movePriority(m: Move): number {
  let s = 0;
  if (m.captured) s += 10 * PIECE_VALUES[m.captured] - PIECE_VALUES[m.piece];
  if (m.promotion) s += PIECE_VALUES[m.promotion];
  if (m.san.includes('+')) s += 45;
  return s;
}

function orderMoves(moves: Move[]): Move[] {
  return moves
    .map((move) => ({ move, priority: movePriority(move) }))
    .sort((a, b) => b.priority - a.priority)
    .map((x) => x.move);
}

class SearchTimeout extends Error {}

function checkDeadline(deadline: number) {
  if (performance.now() > deadline) throw new SearchTimeout();
}

/** Sigue solo las capturas para no evaluar una posición a mitad de un cambio de piezas. */
function searchCaptures(
  chess: Chess,
  alpha: number,
  beta: number,
  pliesLeft: number,
  plyFromRoot: number,
  deadline: number
): number {
  checkDeadline(deadline);
  const inCheck = chess.inCheck();
  if (!inCheck) {
    const standPat = evaluateBoard(chess);
    if (standPat >= beta || pliesLeft <= 0) return standPat;
    if (standPat > alpha) alpha = standPat;
  }
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return inCheck ? -MATE_SCORE + plyFromRoot : 0;
  if (inCheck && pliesLeft <= 0) return evaluateBoard(chess);

  // En jaque no se puede "pasar": hay que considerar todas las defensas.
  const candidates = inCheck ? legal : legal.filter((m) => m.captured || m.promotion === 'q');
  for (const move of orderMoves(candidates)) {
    chess.move(move);
    let value: number;
    try {
      value = -searchCaptures(chess, -beta, -alpha, pliesLeft - 1, plyFromRoot + 1, deadline);
    } finally {
      chess.undo();
    }
    if (value >= beta) return value;
    if (value > alpha) alpha = value;
  }
  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  plyFromRoot: number,
  deadline: number
): number {
  checkDeadline(deadline);
  if (chess.isInsufficientMaterial() || chess.isDrawByFiftyMoves()) return 0;
  if (depth <= 0) {
    return searchCaptures(chess, alpha, beta, MAX_CAPTURE_PLIES, plyFromRoot, deadline);
  }

  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return chess.inCheck() ? -MATE_SCORE + plyFromRoot : 0;

  let best = -Infinity;
  for (const move of orderMoves(legal)) {
    chess.move(move);
    let value: number;
    try {
      value = -negamax(chess, depth - 1, -beta, -alpha, plyFromRoot + 1, deadline);
    } finally {
      chess.undo();
    }
    if (value > best) best = value;
    if (value > alpha) alpha = value;
    if (alpha >= beta) break;
  }
  return best;
}

export interface EngineSettings {
  depth: number;
  /** Imprecisión humana simulada, en centipeones (±). */
  noiseCp: number;
}

/**
 * Busca por profundidad creciente hasta `depth` o hasta agotar `budgetMs`. Como cada
 * profundidad empieza por la mejor jugada de la anterior, una iteración interrumpida
 * también sirve: se elige entre lo que dio tiempo a revisar.
 */
export function searchEngineMove(
  fen: string,
  { depth, noiseCp }: EngineSettings,
  budgetMs = depth >= 3 ? 2500 : 1200
): TwinMoveChoice | null {
  const chess = new Chess(fen);
  let ranked = orderMoves(chess.moves({ verbose: true })).map((move) => ({ move, score: 0 }));
  if (ranked.length === 0) return null;

  const deadline = performance.now() + budgetMs;
  for (let d = 1; d <= depth; d++) {
    const current: typeof ranked = [];
    let best = -Infinity;
    try {
      for (const { move } of ranked) {
        chess.move(move);
        try {
          // Una jugada peor que `best` por más del doble del ruido no puede acabar elegida:
          // basta con saber que está por debajo y se poda.
          const alpha = Math.max(best - 2 * noiseCp - 1, -100000);
          const stalemate = d === 1 && chess.isStalemate();
          const score = stalemate ? 0 : -negamax(chess, d - 1, -100000, -alpha, 1, deadline);
          current.push({ move, score });
          if (score > best) best = score;
        } finally {
          chess.undo();
        }
      }
    } catch (err) {
      if (!(err instanceof SearchTimeout)) throw err;
      if (current.length > 0) ranked = current.sort((a, b) => b.score - a.score);
      break;
    }
    ranked = current.sort((a, b) => b.score - a.score);
    if (best > 90000) break; // mate encontrado
  }

  // Sin ruido cuando hay mate de por medio: no se deja escapar ni se regala.
  const noisy = ranked.map(({ move, score }) => ({
    move,
    score: Math.abs(score) > 90000 ? score : score + (Math.random() * 2 - 1) * noiseCp,
  }));
  const best = noisy.reduce((a, b) => (b.score > a.score ? b : a));
  return {
    from: best.move.from,
    to: best.move.to,
    san: best.move.san,
    nextFen: best.move.after,
    source: 'engine',
    evalCp: Math.round(best.score),
  };
}

/** Terceras repeticiones: cada FEN suelto no guarda historial, hay que contarlas aparte. */
export function isThreefoldRepetition(fens: string[]): boolean {
  if (fens.length === 0) return false;
  const last = normalizeFenKey(fens[fens.length - 1]);
  return fens.filter((f) => normalizeFenKey(f) === last).length >= 3;
}

export function getEffectivePlayerElo(profile: PlayerProfile): number {
  const candidates = [
    profile.ratings.blitz?.rating,
    profile.ratings.rapid?.rating,
    profile.ratings.bullet?.rating,
    profile.ratings.classical?.rating,
  ].filter((v): v is number => typeof v === 'number' && v > 0);

  if (candidates.length === 0) return 1500;
  return Math.max(...candidates);
}

/** Jugada real del rival en esta posición, si aparece en su historial. */
export function chooseBookMove(
  fen: string,
  openingTree: Map<string, TreeMoveStat[]>,
  openingMode: TwinOpeningMode
): TwinMoveChoice | null {
  const chess = new Chess(fen);
  const fenKey = normalizeFenKey(fen);
  const bookMoves = openingTree.get(fenKey);

  if (bookMoves && bookMoves.length > 0) {
    let picked = bookMoves[0];
    if (openingMode === 'weighted' && bookMoves.length > 1) {
      const totalWeight = bookMoves.reduce((sum, m) => sum + m.games, 0);
      let roll = Math.random() * totalWeight;
      for (const candidate of bookMoves) {
        roll -= candidate.games;
        if (roll <= 0) {
          picked = candidate;
          break;
        }
      }
    }

    const from = picked.uci.slice(0, 2);
    const to = picked.uci.slice(2, 4);
    const promo = picked.uci.length > 4 ? (picked.uci[4] as PieceSymbol) : undefined;
    try {
      const res = chess.move({ from, to, promotion: promo });
      if (res) {
        return {
          from: res.from,
          to: res.to,
          san: res.san,
          nextFen: chess.fen(),
          source: 'book',
          bookGames: picked.games,
          bookFrequency: picked.frequency,
        };
      }
    } catch {
      // Jugada de libro no válida: decide el motor.
    }
  }
  return null;
}

/** Profundidad e imprecisión según el Elo del rival y la fuerza elegida. */
export function getEngineSettings(
  fen: string,
  effectiveElo: number,
  strengthMode: TwinStrengthMode
): EngineSettings {
  const pieceCount = new Chess(fen)
    .board()
    .flat()
    .filter(Boolean).length;

  let depth = 2;
  let noiseCp = 35;

  if (strengthMode === 'relaxed') {
    depth = 2;
    noiseCp = 95;
  } else if (strengthMode === 'competitive') {
    depth = pieceCount <= 10 ? 3 : 2;
    noiseCp = 25;
  } else if (strengthMode === 'max') {
    depth = pieceCount <= 10 ? 4 : 3;
    noiseCp = 0;
  } else {
    // Auto calibrated to opponent's real rating
    if (effectiveElo >= 2000) {
      depth = pieceCount <= 10 ? 4 : 3;
      noiseCp = 8;
    } else if (effectiveElo >= 1550) {
      depth = pieceCount <= 10 ? 3 : 2;
      noiseCp = 24;
    } else if (effectiveElo >= 1150) {
      depth = 2;
      noiseCp = 65;
    } else {
      depth = 1;
      noiseCp = 120;
    }
  }

  return { depth, noiseCp };
}

export function computeMaterialAdvantage(fen: string): { whiteLead: number } {
  const chess = new Chess(fen);
  const board = chess.board();
  let whiteMat = 0;
  let blackMat = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq || sq.type === 'k') continue;
      const val = Math.round(PIECE_VALUES[sq.type] / 100);
      if (sq.color === 'w') whiteMat += val;
      else blackMat += val;
    }
  }
  return { whiteLead: whiteMat - blackMat };
}
