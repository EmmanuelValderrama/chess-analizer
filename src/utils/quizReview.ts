import { Chess } from 'chess.js';
import { buildHintForMove, type QuizPuzzle } from './quizGenerator';
import { analyzePosition, formatEval, type EngineLine } from './stockfish';

/** El signo del motor despista a quien juega con Negras, así que se explica. */
const describeEval = (line: EngineLine) =>
  `${formatEval(line)} (positivo favorece a las blancas)`;

/** Margen dentro del cual otra jugada se acepta como igual de buena. */
const EQUIVALENT_CP = 30;
/** Pérdida a partir de la cual la solución original se sustituye por la del motor. */
const WRONG_CP = 100;
/** Ventaja mínima para que «castiga su error» tenga sentido. */
const MIN_PUNISH_CP = 100;

function scoreFor(line: EngineLine, color: 'white' | 'black'): number {
  const sign = color === 'white' ? 1 : -1;
  if (line.mate !== null) {
    const mate = line.mate * sign;
    return mate > 0 ? 100_000 - mate : -100_000 - mate;
  }
  return (line.cp ?? 0) * sign;
}

/**
 * Contrasta un ejercicio con el motor. Devuelve el ejercicio, corregido si hacía falta,
 * o null si no hay ningún error que castigar.
 */
export function applyEngineReview(
  puzzle: QuizPuzzle,
  lines: EngineLine[],
  solutionLine: EngineLine | undefined
): QuizPuzzle | null {
  const top = lines[0];
  if (!top || !solutionLine) return puzzle;
  const color = puzzle.userColor;
  const topScore = scoreFor(top, color);
  if (puzzle.category === 'error_real' && topScore < MIN_PUNISH_CP) return null;

  const isWrong = topScore - scoreFor(solutionLine, color) > WRONG_CP;
  const equivalents = lines
    .filter((line) => topScore - scoreFor(line, color) <= EQUIVALENT_CP)
    .map((line) => line.pv[0]);

  if (!isWrong) {
    const explanation =
      puzzle.category === 'error_real'
        ? `Tras ${puzzle.bestMove.san}, Stockfish valora la posición en ${describeEval(solutionLine)}.`
        : `${puzzle.explanation} Stockfish: ${describeEval(solutionLine)}.`;
    return {
      ...puzzle,
      acceptableUcis: [...new Set([...puzzle.acceptableUcis, ...equivalents])],
      explanation,
      engineChecked: true,
    };
  }

  const uci = top.pv[0];
  const move = new Chess(puzzle.fen).move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci[4],
  });
  return {
    ...puzzle,
    bestMove: { san: move.san, uci, from: move.from, to: move.to, evalCp: topScore },
    acceptableUcis: equivalents,
    hint: buildHintForMove(move.san, move.from, {
      captured: Boolean(move.captured),
      san: move.san,
    }),
    explanation: `Stockfish prefiere ${move.san} en esta posición: ${describeEval(top)}.`,
    engineChecked: true,
  };
}

/** Rechaza si el motor no está disponible. */
export async function reviewPuzzle(puzzle: QuizPuzzle): Promise<QuizPuzzle | null> {
  const limits = { depth: 14, movetimeMs: 900 };
  const lines = await analyzePosition(puzzle.fen, { ...limits, multiPv: 4 }).result;
  const solution = puzzle.bestMove.uci;
  const known = lines.find((line) => line.pv[0] === solution);
  if (known) return applyEngineReview(puzzle, lines, known);
  const [own] = await analyzePosition(puzzle.fen, { ...limits, searchMoves: [solution] }).result;
  return applyEngineReview(puzzle, lines, own);
}

const reviewCache = new Map<string, Promise<QuizPuzzle | null>>();

/** Como `reviewPuzzle`, pero no repite el análisis al volver al quiz. */
export function reviewPuzzleCached(puzzle: QuizPuzzle): Promise<QuizPuzzle | null> {
  const key = `${puzzle.id}|${puzzle.fen}|${puzzle.prompt}`;
  let review = reviewCache.get(key);
  if (!review) {
    review = reviewPuzzle(puzzle);
    reviewCache.set(key, review);
    review.catch(() => reviewCache.delete(key));
  }
  return review;
}
