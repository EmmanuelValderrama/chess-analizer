import type { TreeMoveStat } from '../types/chess';
import { INITIAL_FEN, normalizeFenKey } from './chessAnalytics';

export interface MoveShare {
  san: string;
  pct: number;
}

export interface RepertoireDigest {
  /** Primeras jugadas con Blancas. */
  white: MoveShare[];
  /** Respuestas con Negras a las primeras jugadas que más enfrenta. */
  black: Array<{ against: string; replies: MoveShare[] }>;
}

type Tree = Map<string, TreeMoveStat[]>;

function topMoves(tree: Tree, fen: string, count: number): TreeMoveStat[] {
  return [...(tree.get(normalizeFenKey(fen)) ?? [])]
    .sort((a, b) => b.games - a.games)
    .slice(0, count);
}

const toShare = (move: TreeMoveStat): MoveShare => ({ san: move.san, pct: move.frequency });

export function digestRepertoire(whiteTree: Tree, blackTree: Tree): RepertoireDigest {
  return {
    white: topMoves(whiteTree, INITIAL_FEN, 3).map(toShare),
    black: topMoves(blackTree, INITIAL_FEN, 3)
      .map((move) => ({
        against: move.san,
        replies: topMoves(blackTree, move.nextFen, 2).map(toShare),
      }))
      .filter((entry) => entry.replies.length > 0),
  };
}

export function formatShares(moves: MoveShare[]): string {
  return moves.map((m) => `${m.san} ${Math.round(m.pct)}%`).join(', ');
}
