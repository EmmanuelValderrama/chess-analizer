/**
 * Descarga y normalización de partidas de Chess.com y Lichess.
 *
 * Lo usan tanto el servidor Express como el navegador (modo GitHub Pages), así que
 * solo puede depender de APIs web estándar. Los imports llevan extensión .ts porque
 * Node ejecuta este archivo directamente.
 */
import type {
  GameResult,
  NormalizedGame,
  Platform,
  PlayerProfile,
  ScoutTimeFilter,
  TerminationType,
} from '../types/chess.ts';

export const ANONYMOUS_OPPONENT = 'Anónimo';

export interface ScoutOptions {
  platform: Platform;
  username: string;
  timeClass: ScoutTimeFilter;
  /** 0 = todas las partidas */
  limit: number;
}

export type ScoutEvent =
  | { type: 'profile'; profile: PlayerProfile; totalExpected: number; totalArchives?: number }
  | {
      type: 'games';
      games: NormalizedGame[];
      totalFetched: number;
      totalExpected?: number;
      archiveIndex?: number;
      totalArchives?: number;
    }
  | { type: 'done'; totalFetched: number; failedArchives: number }
  | { type: 'error'; error: string; status?: number };

export interface RequestContext {
  signal?: AbortSignal;
  chessComHeaders: Record<string, string>;
  lichessHeaders: Record<string, string>;
}

export class ScoutError extends Error {
  status?: number;
  constructor(status: number | undefined, message: string) {
    super(message);
    this.name = 'ScoutError';
    this.status = status;
  }
}

const GENERIC_ERROR = 'No pudimos conectar con la plataforma de ajedrez. Inténtalo de nuevo.';
const TIME_FILTERS: ScoutTimeFilter[] = ['all', 'no_bullet', 'bullet', 'blitz', 'rapid', 'classical'];
const UNPLAYED_LICHESS_STATUSES = new Set(['created', 'started', 'aborted', 'noStart']);
const LICHESS_BATCH = 120;
const CHESSCOM_BATCH = 250;

export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_.-]{1,50}$/.test(username);
}

export function parseTimeFilter(value: unknown): ScoutTimeFilter {
  return TIME_FILTERS.find((t) => t === value) ?? 'all';
}

export function describeScoutError(err: unknown): { error: string; status?: number } {
  // Los errores de red ("fetch failed") no le dicen nada útil a la persona.
  return err instanceof ScoutError
    ? { error: err.message, status: err.status }
    : { error: GENERIC_ERROR };
}

function matchesTimeFilter(
  timeClass: NormalizedGame['timeClass'],
  filter: ScoutTimeFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'no_bullet') return timeClass !== 'bullet';
  return timeClass === filter;
}

function extractPgnHeader(pgn: string, header: string): string {
  const head = pgn.length > 900 ? pgn.slice(0, 900) : pgn;
  const regex = new RegExp(`\\[${header}\\s+"([^"]*)"\\]`, 'i');
  const match = head.match(regex);
  return match ? match[1] : '';
}

function cleanOpeningFromUrl(url: string): string {
  if (!url) return 'Apertura desconocida';
  const slug = url.split('/openings/')[1] || url.split('/').pop() || '';
  if (!slug) return 'Apertura desconocida';
  return slug
    .replace(/(?:-|\.{2,})\d+\..*$/, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function mapChessComResult(
  myResult: string,
  oppResult: string
): { result: GameResult; termination: TerminationType } {
  if (myResult === 'win') {
    if (oppResult === 'checkmated') return { result: 'win', termination: 'checkmate' };
    if (oppResult === 'resigned') return { result: 'win', termination: 'resign' };
    if (oppResult === 'timeout') return { result: 'win', termination: 'timeout' };
    if (oppResult === 'abandoned') return { result: 'win', termination: 'abandoned' };
    return { result: 'win', termination: 'other' };
  }

  const drawCodes = new Set([
    'agreed',
    'repetition',
    'stalemate',
    'insufficient',
    '50move',
    'timevsinsufficient',
  ]);
  if (drawCodes.has(myResult)) {
    return { result: 'draw', termination: 'draw' };
  }

  if (myResult === 'checkmated') return { result: 'loss', termination: 'checkmate' };
  if (myResult === 'resigned') return { result: 'loss', termination: 'resign' };
  if (myResult === 'timeout') return { result: 'loss', termination: 'timeout' };
  if (myResult === 'abandoned') return { result: 'loss', termination: 'abandoned' };
  return { result: 'loss', termination: 'other' };
}

function mapLichessTermination(status: string): TerminationType {
  switch (status) {
    case 'mate':
      return 'checkmate';
    case 'resign':
      return 'resign';
    case 'outoftime':
    case 'timeout':
      return 'timeout';
    case 'stalemate':
    case 'draw':
    case 'insufficientMaterial':
    case 'fiftyMoves':
    case 'threefoldRepetition':
      return 'draw';
    default:
      return 'other';
  }
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 3,
  options: { retryOn429?: boolean; retryNetworkErrors?: boolean } = {}
): Promise<Response> {
  const { retryOn429 = true, retryNetworkErrors = false } = options;
  for (let attempt = 1; ; attempt++) {
    const canRetry = attempt <= retries;
    let retryAfter = 0;
    try {
      const res = await fetch(url, init);
      const retryable = res.status === 503 || (res.status === 429 && retryOn429);
      if (!canRetry || !retryable) return res;
      retryAfter = Number(res.headers.get('retry-after')) || 0;
    } catch (err) {
      if (init.signal?.aborted || !canRetry || !retryNetworkErrors) throw err;
    }
    await sleep(
      retryAfter > 0
        ? Math.min(retryAfter * 1000, 4000)
        : 550 * attempt + Math.floor(Math.random() * 250),
      init.signal
    );
  }
}

const LICHESS_PROFILE_CACHE_TTL_MS = 5 * 60 * 1000;
const LICHESS_PROFILE_CACHE_MAX = 200;
const lichessProfileCache = new Map<
  string,
  { expiresAt: number; data: { userId: string; profile: PlayerProfile } }
>();

function formatLichessHttpError(status: number, context: 'profile' | 'games'): string {
  if (status === 429) {
    return 'Lichess limitó temporalmente las peticiones (429). Espera unos 60 segundos e inténtalo de nuevo.';
  }
  return context === 'profile'
    ? `Lichess respondió con error (${status}). Inténtalo de nuevo.`
    : `Error al descargar partidas de Lichess (${status}).`;
}

async function getChessComProfileAndArchives(username: string, ctx: RequestContext) {
  const cleanUser = username.trim().toLowerCase();
  const profileRes = await fetchWithRetry(
    `https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}`,
    { headers: ctx.chessComHeaders, signal: ctx.signal }
  );

  if (profileRes.status === 404) {
    throw new ScoutError(404, `No se encontró el jugador "${username}" en Chess.com.`);
  }
  if (!profileRes.ok) {
    throw new ScoutError(502, `Chess.com respondió con error (${profileRes.status}). Inténtalo de nuevo.`);
  }

  const profileData: any = await profileRes.json();

  const [statsRes, archivesRes] = await Promise.all([
    fetchWithRetry(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/stats`, {
      headers: ctx.chessComHeaders,
      signal: ctx.signal,
    }),
    fetchWithRetry(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`, {
      headers: ctx.chessComHeaders,
      signal: ctx.signal,
    }),
  ]);

  // Sin el índice de meses no hay historial: fallar es más honesto que decir "no tiene partidas".
  if (!archivesRes.ok) {
    throw new ScoutError(502, `Chess.com no devolvió el historial de partidas (${archivesRes.status}). Inténtalo de nuevo.`);
  }

  const statsData: any = statsRes.ok ? await statsRes.json() : {};
  const archivesData: any = await archivesRes.json();

  const countryCode = profileData.country ? String(profileData.country).split('/').pop() : undefined;

  const extractStat = (key: string) => {
    const entry = statsData?.[key];
    if (!entry) return { rating: null };
    const win = entry.record?.win ?? 0;
    const loss = entry.record?.loss ?? 0;
    const draw = entry.record?.draw ?? 0;
    return {
      rating: entry.last?.rating ?? null,
      best: entry.best?.rating ?? null,
      win,
      loss,
      draw,
      games: win + loss + draw,
    };
  };

  const bullet = extractStat('chess_bullet');
  const blitz = extractStat('chess_blitz');
  const rapid = extractStat('chess_rapid');
  const classical = extractStat('chess_daily');

  const totalWins = (bullet.win ?? 0) + (blitz.win ?? 0) + (rapid.win ?? 0);
  const totalLosses = (bullet.loss ?? 0) + (blitz.loss ?? 0) + (rapid.loss ?? 0);
  const totalDraws = (bullet.draw ?? 0) + (blitz.draw ?? 0) + (rapid.draw ?? 0);

  // La API da el nombre en minúsculas; la URL del perfil conserva las mayúsculas reales.
  const urlName = String(profileData.url || '').split('/').pop() || '';
  const canonicalUsername =
    urlName.toLowerCase() === cleanUser ? urlName : profileData.username || cleanUser;

  const profile: PlayerProfile = {
    platform: 'chesscom',
    username: canonicalUsername,
    displayName: profileData.name || canonicalUsername,
    title: profileData.title,
    avatarUrl: profileData.avatar,
    countryCode,
    profileUrl: profileData.url || `https://www.chess.com/member/${cleanUser}`,
    joinedAt: profileData.joined,
    lastOnlineAt: profileData.last_online,
    ratings: { bullet, blitz, rapid, classical },
    totals: {
      games: totalWins + totalLosses + totalDraws,
      wins: totalWins,
      losses: totalLosses,
      draws: totalDraws,
    },
  };

  const archives: string[] = Array.isArray(archivesData.archives)
    ? [...archivesData.archives].reverse()
    : [];

  return { cleanUser, profile, archives };
}

export function normalizeChessComArchiveGames(
  gamesList: any[],
  cleanUser: string,
  timeClassFilter: ScoutTimeFilter
): NormalizedGame[] {
  const out: NormalizedGame[] = [];
  for (const g of gamesList) {
    if (g.rules !== 'chess' || !g.pgn) continue;
    // Partidas desde una posición personalizada: no parten de la inicial y falsearían el árbol.
    if (extractPgnHeader(g.pgn, 'SetUp') === '1') continue;
    const mappedClass: NormalizedGame['timeClass'] =
      g.time_class === 'daily'
        ? 'classical'
        : g.time_class === 'bullet' || g.time_class === 'blitz' || g.time_class === 'rapid'
        ? g.time_class
        : 'blitz';

    if (!matchesTimeFilter(mappedClass, timeClassFilter)) continue;

    const isWhite = g.white?.username?.toLowerCase() === cleanUser;
    const playerSide = isWhite ? g.white : g.black;
    const oppSide = isWhite ? g.black : g.white;

    const { result, termination } = mapChessComResult(playerSide?.result, oppSide?.result);
    const eco = extractPgnHeader(g.pgn, 'ECO') || '?';
    const ecoUrl = extractPgnHeader(g.pgn, 'ECOUrl') || g.eco || '';
    const openingName = cleanOpeningFromUrl(ecoUrl);

    out.push({
      id: g.uuid || g.url || `${g.end_time}-${out.length}`,
      url: g.url,
      platform: 'chesscom',
      endTime: g.end_time,
      timeClass: mappedClass,
      timeControl: String(g.time_control || ''),
      rated: Boolean(g.rated),
      playerColor: isWhite ? 'white' : 'black',
      playerRating: Number(playerSide?.rating || 0),
      opponentName: oppSide?.username || 'Rival',
      opponentRating: Number(oppSide?.rating || 0),
      result,
      termination,
      eco,
      openingName,
      pgn: g.pgn,
      playerAccuracy: isWhite ? g.accuracies?.white : g.accuracies?.black,
      opponentAccuracy: isWhite ? g.accuracies?.black : g.accuracies?.white,
    });
  }
  return out;
}

async function getLichessProfile(username: string, ctx: RequestContext) {
  const cleanUser = username.trim();
  const cacheKey = cleanUser.toLowerCase();
  const cached = lichessProfileCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const profileRes = await fetchWithRetry(
    `https://lichess.org/api/user/${encodeURIComponent(cleanUser)}`,
    { headers: { ...ctx.lichessHeaders, Accept: 'application/json' }, signal: ctx.signal },
    2,
    { retryOn429: false }
  );

  if (profileRes.status === 404) {
    throw new ScoutError(404, `No se encontró el jugador "${username}" en Lichess.`);
  }
  if (!profileRes.ok) {
    throw new ScoutError(
      profileRes.status === 429 ? 429 : 502,
      formatLichessHttpError(profileRes.status, 'profile')
    );
  }

  const profileData: any = await profileRes.json();

  const extractPerf = (key: string) => {
    const p = profileData.perfs?.[key];
    if (!p) return { rating: null };
    return {
      rating: p.rating ?? null,
      games: p.games ?? 0,
    };
  };

  const profile: PlayerProfile = {
    platform: 'lichess',
    username: profileData.username || cleanUser,
    displayName:
      profileData.profile?.firstName || profileData.profile?.lastName
        ? `${profileData.profile?.firstName || ''} ${profileData.profile?.lastName || ''}`.trim()
        : profileData.username || cleanUser,
    title: profileData.title,
    countryCode: profileData.profile?.country,
    profileUrl: profileData.url || `https://lichess.org/@/${cleanUser}`,
    joinedAt: profileData.createdAt ? Math.floor(profileData.createdAt / 1000) : undefined,
    lastOnlineAt: profileData.seenAt ? Math.floor(profileData.seenAt / 1000) : undefined,
    ratings: {
      bullet: extractPerf('bullet'),
      blitz: extractPerf('blitz'),
      rapid: extractPerf('rapid'),
      classical: extractPerf('classical'),
    },
    totals: profileData.count
      ? {
          games: profileData.count.all ?? 0,
          wins: profileData.count.win ?? 0,
          losses: profileData.count.loss ?? 0,
          draws: profileData.count.draw ?? 0,
        }
      : undefined,
  };

  const result = {
    userId: String(profileData.id || cleanUser),
    profile,
  };
  if (lichessProfileCache.size >= LICHESS_PROFILE_CACHE_MAX) {
    const oldestKey = lichessProfileCache.keys().next().value;
    if (oldestKey) lichessProfileCache.delete(oldestKey);
  }
  lichessProfileCache.set(cacheKey, {
    expiresAt: Date.now() + LICHESS_PROFILE_CACHE_TTL_MS,
    data: result,
  });
  return result;
}

export function parseLichessGameLine(line: string, userIdLower: string): NormalizedGame | null {
  try {
    const g = JSON.parse(line);
    if (g.variant && g.variant !== 'standard') return null;
    if (UNPLAYED_LICHESS_STATUSES.has(g.status)) return null;

    const whiteId = (g.players?.white?.user?.id || g.players?.white?.user?.name || '').toLowerCase();
    const isWhite = whiteId === userIdLower;
    const playerSide = isWhite ? g.players?.white : g.players?.black;
    const oppSide = isWhite ? g.players?.black : g.players?.white;

    let result: GameResult = 'draw';
    if (g.winner) {
      result = (g.winner === 'white' && isWhite) || (g.winner === 'black' && !isWhite) ? 'win' : 'loss';
    }

    // Sin ganador son tablas aunque cayera la bandera (rival sin material para dar mate).
    const termination = result === 'draw' ? 'draw' : mapLichessTermination(g.status);
    const speed: NormalizedGame['timeClass'] =
      g.speed === 'ultraBullet' || g.speed === 'bullet'
        ? 'bullet'
        : g.speed === 'correspondence'
        ? 'classical'
        : g.speed === 'blitz' || g.speed === 'rapid' || g.speed === 'classical'
        ? g.speed
        : 'blitz';

    const tc = g.clock ? `${g.clock.initial}+${g.clock.increment}` : g.daysPerTurn ? `${g.daysPerTurn}d` : speed;

    return {
      id: g.id,
      url: `https://lichess.org/${g.id}`,
      platform: 'lichess',
      endTime: Math.floor((g.lastMoveAt || g.createdAt || Date.now()) / 1000),
      timeClass: speed,
      timeControl: tc,
      rated: Boolean(g.rated),
      playerColor: isWhite ? 'white' : 'black',
      playerRating: Number(playerSide?.rating || 0),
      opponentName: oppSide?.user?.name ||
        (oppSide?.aiLevel ? `Stockfish nivel ${oppSide.aiLevel}` : ANONYMOUS_OPPONENT),
      opponentRating: Number(oppSide?.rating || 0),
      result,
      termination,
      eco: g.opening?.eco || '?',
      openingName: g.opening?.name || 'Apertura estándar',
      pgn: g.pgn || g.moves || '',
      clocks: Array.isArray(g.clocks) ? g.clocks : undefined,
    };
  } catch {
    return null;
  }
}

async function streamLichess(
  options: ScoutOptions,
  ctx: RequestContext,
  emit: (event: ScoutEvent) => void
): Promise<void> {
  const { username, timeClass, limit } = options;
  const { userId, profile } = await getLichessProfile(username, ctx);
  const available = profile.totals?.games || 0;
  const totalExpected = limit > 0 ? Math.min(limit, available || limit) : available;
  emit({ type: 'profile', profile, totalExpected });

  const params = new URLSearchParams({
    pgnInJson: 'false',
    opening: 'true',
    clocks: 'true',
    evals: 'false',
    moves: 'true',
    perfType:
      timeClass === 'no_bullet'
        ? 'blitz,rapid,classical'
        : timeClass === 'all'
        ? 'bullet,blitz,rapid,classical'
        : timeClass,
  });
  if (limit > 0) params.set('max', String(limit));

  const res = await fetchWithRetry(
    `https://lichess.org/api/games/user/${encodeURIComponent(userId)}?${params}`,
    {
      headers: { ...ctx.lichessHeaders, Accept: 'application/x-ndjson' },
      signal: ctx.signal,
    },
    2,
    { retryOn429: false }
  );
  if (!res.ok || !res.body) {
    throw new ScoutError(res.status, formatLichessHttpError(res.status, 'games'));
  }

  const userIdLower = userId.toLowerCase();
  let batch: NormalizedGame[] = [];
  let totalFetched = 0;

  const flush = () => {
    if (batch.length === 0) return;
    emit({ type: 'games', games: batch, totalFetched, totalExpected });
    batch = [];
  };
  const consumeLine = (line: string) => {
    if (!line.trim()) return;
    const game = parseLichessGameLine(line, userIdLower);
    if (!game || !matchesTimeFilter(game.timeClass, timeClass)) return;
    batch.push(game);
    totalFetched += 1;
    if (batch.length >= LICHESS_BATCH) flush();
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    lines.forEach(consumeLine);
  }
  consumeLine(buffer);
  flush();
  emit({ type: 'done', totalFetched, failedArchives: 0 });
}

async function streamChessCom(
  options: ScoutOptions,
  ctx: RequestContext,
  emit: (event: ScoutEvent) => void
): Promise<void> {
  const { username, timeClass, limit } = options;
  const { cleanUser, profile, archives } = await getChessComProfileAndArchives(username, ctx);
  const totalArchives = archives.length;
  const totalExpected = limit > 0 ? limit : profile.totals?.games || 0;
  emit({ type: 'profile', profile, totalExpected, totalArchives });

  // Permite cortar las descargas sobrantes al alcanzar el límite sin abortar el escaneo.
  const downloads = new AbortController();
  const signal = ctx.signal
    ? AbortSignal.any([ctx.signal, downloads.signal])
    : downloads.signal;

  const ready = new Map<number, NormalizedGame[]>();
  let nextToFetch = 0;
  let nextToEmit = 0;
  let totalFetched = 0;
  let failedArchives = 0;
  let full = false;

  // Los meses se descargan en paralelo pero se entregan siempre del más reciente al más
  // antiguo: si se aceptaran según llegan, "las últimas 100" podrían ser de meses viejos.
  const emitReadyInOrder = () => {
    while (!full && ready.has(nextToEmit)) {
      let games = ready.get(nextToEmit)!;
      ready.delete(nextToEmit);
      nextToEmit += 1;
      if (limit > 0) games = games.slice(0, limit - totalFetched);

      let offset = 0;
      do {
        const slice = games.slice(offset, offset + CHESSCOM_BATCH);
        totalFetched += slice.length;
        emit({
          type: 'games',
          games: slice,
          totalFetched,
          totalExpected,
          archiveIndex: nextToEmit,
          totalArchives,
        });
        offset += CHESSCOM_BATCH;
      } while (offset < games.length);

      if (limit > 0 && totalFetched >= limit) {
        full = true;
        downloads.abort();
      }
    }
  };

  const worker = async () => {
    while (!full && nextToFetch < totalArchives) {
      const idx = nextToFetch++;
      let games: NormalizedGame[] = [];
      try {
        const res = await fetchWithRetry(
          archives[idx],
          { headers: ctx.chessComHeaders, signal },
          3,
          { retryNetworkErrors: true }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: any = await res.json();
        const newestFirst = Array.isArray(data.games) ? [...data.games].reverse() : [];
        games = normalizeChessComArchiveGames(newestFirst, cleanUser, timeClass);
      } catch (err) {
        if (ctx.signal?.aborted) throw err;
        if (full) return;
        failedArchives += 1;
      }
      ready.set(idx, games);
      emitReadyInOrder();
    }
  };

  const workerCount = Math.min(limit > 0 ? 3 : 6, totalArchives);
  await Promise.all(Array.from({ length: workerCount }, worker));

  if (totalFetched === 0 && failedArchives > 0) {
    throw new ScoutError(502, 'Chess.com no respondió al descargar las partidas. Inténtalo de nuevo.');
  }
  emit({ type: 'done', totalFetched, failedArchives });
}

/**
 * Descarga el historial emitiendo eventos progresivos. Rechaza con ScoutError si la
 * plataforma falla, o con el motivo de cancelación si se aborta `ctx.signal`.
 */
export async function streamScout(
  options: ScoutOptions,
  ctx: RequestContext,
  emit: (event: ScoutEvent) => void
): Promise<void> {
  if (!isValidUsername(options.username)) {
    throw new ScoutError(400, 'Introduce un nombre de usuario válido.');
  }
  const run = options.platform === 'lichess' ? streamLichess : streamChessCom;
  await run(options, ctx, emit);
}
