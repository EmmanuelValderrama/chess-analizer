import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { TreeMoveStat } from '../src/types/chess';
import { INITIAL_FEN, normalizeFenKey } from '../src/utils/chessAnalytics';
import { chooseBookMove, isThreefoldRepetition, searchEngineMove } from '../src/utils/twinEngine';

const EXACT = { depth: 2, noiseCp: 0 };

describe('motor del gemelo', () => {
  it('da mate en 1 incluso con ruido', () => {
    expect(searchEngineMove('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', { depth: 2, noiseCp: 120 })?.san).toBe('Ra8#');
  });
  it('captura una dama colgada pero no una pieza defendida con la dama', () => {
    expect(searchEngineMove('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', EXACT)?.san).toBe('Nxd5');
    const move = searchEngineMove('4k3/8/2p5/3n4/8/8/3Q4/4K3 w - - 0 1', { depth: 1, noiseCp: 0 });
    expect(move?.san).not.toBe('Qxd5');
  });
  it('no ahoga al rival cuando va ganando', () => {
    const move = searchEngineMove('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', EXACT);
    expect(new Chess(move!.nextFen).isStalemate()).toBe(false);
  });
  it('respeta el presupuesto de tiempo y devuelve una jugada legal', () => {
    const fen = 'r1bqk2r/pp2bppp/2n1pn2/2pp4/3P1B2/2PBPN2/PP1N1PPP/R2QK2R w KQkq - 0 8';
    const start = performance.now();
    const move = searchEngineMove(fen, { depth: 6, noiseCp: 0 }, 300)!;
    expect(performance.now() - start).toBeLessThan(700);
    expect(new Chess(fen).moves()).toContain(move.san);
  });
  it('sin jugadas legales devuelve null', () => {
    expect(searchEngineMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', EXACT)).toBeNull();
  });
});

it('usa el libro del rival cuando la posición está en su historial', () => {
  const stat = { san: 'd4', uci: 'd2d4', games: 9, frequency: 100 } as TreeMoveStat;
  const tree = new Map([[normalizeFenKey(INITIAL_FEN), [stat]]]);
  expect(chooseBookMove(INITIAL_FEN, tree, 'mainline')).toMatchObject({ san: 'd4', source: 'book', bookGames: 9 });
  expect(chooseBookMove(INITIAL_FEN, new Map(), 'mainline')).toBeNull();
});

it('detecta la triple repetición a partir de las posiciones', () => {
  const chess = new Chess();
  const fens = [chess.fen()];
  for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) {
    chess.move(san);
    fens.push(chess.fen());
  }
  expect(isThreefoldRepetition(fens)).toBe(true);
  expect(isThreefoldRepetition(fens.slice(0, -1))).toBe(false);
});
