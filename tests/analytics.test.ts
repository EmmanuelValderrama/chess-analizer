import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { NormalizedGame, PlayerProfile } from '../src/types/chess';
import {
  computeOpeningsSummary,
  computePsychologicalMetrics,
  fastReplayMaterial,
  parseAllGames,
  parseSingleGameFullPgn,
} from '../src/utils/chessAnalytics';
import { translateOpeningName } from '../src/utils/ecoNamesEs';
import { computeFrequentOpponents } from '../src/utils/frequentOpponents';
import { computeRepertoireCross } from '../src/utils/repertoireCross';
import { buildSharedSearch, parseSharedSearch } from '../src/utils/shareLink';

let seq = 0;
function game(extra: Partial<NormalizedGame> = {}): NormalizedGame {
  seq += 1;
  return {
    id: `g${seq}`,
    url: '',
    platform: 'lichess',
    endTime: 1_700_000_000 + seq * 600,
    timeClass: 'blitz',
    timeControl: '180+0',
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
    ...extra,
  };
}
const many = (n: number, extra: Partial<NormalizedGame>) =>
  Array.from({ length: n }, () => game(extra));

describe('reproducción rápida', () => {
  it('coincide con chess.js en capturas, promociones y mates de partidas aleatorias', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let promotions = 0;
    for (let n = 0; n < 40; n++) {
      const chess = new Chess();
      for (let ply = 0; ply < 220; ply++) {
        const moves = chess.moves();
        if (moves.length === 0) break;
        const promos = moves.filter((m) => m.includes('='));
        const pool = promos.length > 0 ? promos : moves;
        chess.move(pool[Math.floor(random() * pool.length)]);
      }
      const history = chess.history({ verbose: true });
      const seen: Array<[string | undefined, string | undefined, boolean]> = [];
      fastReplayMaterial(history.map((m) => m.san), history.length, (_i, cap, promo, mate) => {
        seen.push([cap, promo, mate]);
      });
      promotions += history.filter((m) => m.promotion).length;
      expect(seen).toEqual(history.map((m) => [m.captured, m.promotion, m.san.includes('#')]));
    }
    expect(promotions).toBeGreaterThan(0);
  }, 30_000);

  it('lee relojes y jugadas de un PGN de Chess.com y de Lichess', () => {
    const cc = game({ pgn: '[White "a"]\n\n1. e4 {[%clk 0:02:59.5]} 1... e5 {[%clk 0:02:58]} 1-0' });
    expect(parseSingleGameFullPgn(cc).moves.map((m) => m.clockSec)).toEqual([179.5, 178]);
    const li = game({ clocks: [18000, 17900, 17000, 16000] });
    expect(parseSingleGameFullPgn(li).moves.map((m) => m.clockSec)).toEqual([180, 179, 170, 160]);
  });
});

describe('estadísticas', () => {
  it('una debilidad con mucha muestra va antes que un 0% en 3 partidas', () => {
    const games = [
      ...many(60, { result: 'win', openingName: 'Italian Game', eco: 'C50' }),
      ...many(14, { result: 'win', openingName: 'French Defense', eco: 'C00' }),
      ...many(46, { result: 'loss', openingName: 'French Defense', eco: 'C00' }),
      ...many(3, { result: 'loss', openingName: 'Pirc Defense', eco: 'B07' }),
    ];
    const { weaknesses } = computeOpeningsSummary(games, parseAllGames(games));
    expect(weaknesses.map((w) => w.eco)).toEqual(['C00', 'B07']);
  });

  it('calcula puntuación por color', () => {
    const games = [game(), game({ result: 'draw' }), game({ playerColor: 'black', result: 'loss' })];
    const m = computePsychologicalMetrics(games, parseAllGames(games));
    expect([m.whiteScoreRate, m.blackScoreRate]).toEqual([75, 0]);
  });

  it('no agrupa a los anónimos como un mismo rival', () => {
    const summary = computeFrequentOpponents([...many(5, { opponentName: 'Anónimo' }), game()]);
    expect(summary.opponents.map((o) => o.opponentName)).toEqual(['Beto']);
  });

  it('los duelos directos exigen la misma plataforma', () => {
    const profile = (platform: 'lichess' | 'chesscom') =>
      ({ platform, username: 'Beto', ratings: { bullet: {}, blitz: {}, rapid: {} } }) as unknown as PlayerProfile;
    const h2h = (rival: 'lichess' | 'chesscom') =>
      computeRepertoireCross({
        myUsername: 'Ana',
        rivalUsername: 'Beto',
        myProfile: profile('lichess'),
        rivalProfile: profile(rival),
        myGames: many(2, {}),
        rivalGames: many(2, {}),
        myWhiteTree: new Map(),
        myBlackTree: new Map(),
        rivalWhiteTree: new Map(),
        rivalBlackTree: new Map(),
        myOpenings: { white: [], black: [] },
        rivalOpenings: { white: [], black: [] },
      }).directH2H.games.length;
    expect([h2h('lichess'), h2h('chesscom')]).toEqual([2, 0]);
  });
});

describe('nombres de aperturas', () => {
  it.each([
    ['Semi-Slav Defense', 'Defensa Semieslava'],
    ['Semi Slav Defense', 'Defensa Semieslava'],
    ['Slav Defense', 'Defensa Eslava'],
    ['Nimzowitsch Defense', 'Defensa Nimzowitsch'],
    ['Benko Gambit', 'Gambito Benko'],
    ['Kings Pawn Opening', 'Apertura de Peón de Rey'],
    ['Queens Gambit Declined', 'Gambito de Dama Rehusado'],
    ['Sicilian Defense: Najdorf Variation', 'Defensa Siciliana: Variante Najdorf'],
    ['Trompowsky Attack Classical Defense', 'Ataque Trompowsky: Defensa Clásica'],
    ['Queens Pawn Opening Levitsky Attack', 'Apertura de Peón de Dama: Ataque Levitsky'],
    ['Undefined', 'Apertura irregular'],
    ['Italian Game: Hungarian Defense', 'Apertura Italiana: Defensa Hungarian'],
  ])('%s → %s', (en, es) => expect(translateOpeningName(en)).toBe(es));
});

describe('enlace compartido', () => {
  it('ida y vuelta', () => {
    const search = { username: 'EricRosen', platform: 'lichess', timeClass: 'blitz', limit: 300 } as const;
    expect(parseSharedSearch(buildSharedSearch(search))).toEqual(search);
  });
  it('rechaza usuarios no válidos y normaliza el resto', () => {
    expect(parseSharedSearch('?jugador=<script>')).toBeNull();
    expect(parseSharedSearch('')).toBeNull();
    expect(parseSharedSearch('?jugador=ana&ritmo=xx&limite=-3')).toEqual({
      username: 'ana', platform: 'chesscom', timeClass: 'all', limit: 0,
    });
  });
});
