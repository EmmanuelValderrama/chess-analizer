import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeChessComArchiveGames,
  parseLichessGameLine,
  streamScout,
  type ScoutEvent,
  type ScoutOptions,
} from '../src/shared/scoutCore';

const API = 'https://api.chess.com/pub/player/ana';
const CTX = { chessComHeaders: {}, lichessHeaders: {} };

function rawGame(month: number, n: number, extra: Record<string, unknown> = {}) {
  return {
    uuid: `m${month}-${n}`,
    url: 'u',
    rules: 'chess',
    time_class: 'blitz',
    time_control: '180',
    end_time: month * 1000 + n,
    white: { username: 'Ana', rating: 1500, result: 'win' },
    black: { username: 'Beto', rating: 1500, result: 'resigned' },
    pgn: '[Event "x"]\n[ECO "C20"]\n\n1. e4 e5 1-0',
    ...extra,
  };
}

/** Meses 1..3; el más reciente (3) es el que más tarda en responder. */
function mockChessCom(failMonth?: number) {
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === API) {
      return Response.json({ username: 'ana', url: 'https://www.chess.com/member/Ana' });
    }
    if (url.endsWith('/stats')) return Response.json({});
    if (url.endsWith('/archives')) {
      return Response.json({ archives: [1, 2, 3].map((m) => `${API}/games/${m}`) });
    }
    const month = Number(url.split('/').pop());
    if (month === failMonth) return new Response('', { status: 500 });
    await new Promise((resolve, reject) => {
      setTimeout(resolve, month * 15);
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
    return Response.json({ games: [1, 2, 3, 4].map((n) => rawGame(month, n)) });
  });
}

async function collect(options: Partial<ScoutOptions>) {
  const events: ScoutEvent[] = [];
  await streamScout(
    { platform: 'chesscom', username: 'ana', timeClass: 'all', limit: 0, ...options },
    CTX,
    (e) => events.push(e)
  );
  const ids = events.flatMap((e) => (e.type === 'games' ? e.games.map((g) => g.id) : []));
  return { events, ids, done: events[events.length - 1] };
}

afterEach(() => vi.unstubAllGlobals());

describe('streamScout (Chess.com)', () => {
  it('con límite devuelve las partidas más recientes aunque su mes llegue el último', async () => {
    mockChessCom();
    const { ids, done } = await collect({ limit: 5 });
    expect(ids).toEqual(['m3-4', 'm3-3', 'm3-2', 'm3-1', 'm2-4']);
    expect(done).toEqual({ type: 'done', totalFetched: 5, failedArchives: 0 });
  });

  it('sin límite devuelve todo de más reciente a más antiguo', async () => {
    mockChessCom();
    const { ids, events } = await collect({});
    expect(ids).toHaveLength(12);
    expect(ids[0]).toBe('m3-4');
    expect(ids[11]).toBe('m1-1');
    expect(events[0]).toMatchObject({ type: 'profile', profile: { username: 'Ana' } });
  });

  it('informa de los meses que no se pudieron descargar', async () => {
    mockChessCom(2);
    const { ids, done } = await collect({});
    expect(ids).toHaveLength(8);
    expect(done).toMatchObject({ failedArchives: 1 });
  });

  it('falla con un mensaje claro si el jugador no existe', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    await expect(collect({})).rejects.toMatchObject({ status: 404 });
  });
});

describe('normalización', () => {
  it('descarta partidas de Chess.com iniciadas desde otra posición', () => {
    const custom = rawGame(1, 1, { pgn: '[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/K1k5 w - - 0 1"]\n\n1. Ka2 *' });
    expect(normalizeChessComArchiveGames([custom, rawGame(1, 2)], 'ana', 'all')).toHaveLength(1);
  });

  const lichess = (extra: object) =>
    parseLichessGameLine(
      JSON.stringify({
        id: 'x',
        variant: 'standard',
        speed: 'blitz',
        status: 'mate',
        players: { white: { user: { id: 'ana', name: 'Ana' } }, black: { user: { name: 'Beto' } } },
        moves: 'e4 e5',
        ...extra,
      }),
      'ana'
    );

  it('caída de bandera sin ganador en Lichess son tablas, no derrota por tiempo', () => {
    expect(lichess({ status: 'outoftime' })).toMatchObject({ result: 'draw', termination: 'draw' });
    expect(lichess({ status: 'outoftime', winner: 'black' })).toMatchObject({
      result: 'loss',
      termination: 'timeout',
    });
  });

  it('ignora partidas abortadas o en curso', () => {
    expect(lichess({ status: 'aborted' })).toBeNull();
    expect(lichess({ status: 'started' })).toBeNull();
  });
});
