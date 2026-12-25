import type { MasterMoveStat, NormalizedGame, PlayerProfile } from '../types/chess';
import {
  describeScoutError,
  streamScout,
  type RequestContext,
  type ScoutEvent,
  type ScoutOptions,
} from '../shared/scoutCore';

export function isStaticPagesMode(): boolean {
  if (import.meta.env.VITE_STATIC_PAGES === 'true') return true;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.github.io') || host === 'github.io') return true;
  }
  return false;
}

export interface ScoutStreamCallbacks {
  onProfile: (payload: {
    profile: PlayerProfile;
    totalExpected: number;
    totalArchives?: number;
  }) => void;
  onGames: (payload: {
    games: NormalizedGame[];
    totalExpected?: number;
    archiveIndex?: number;
    totalArchives?: number;
  }) => void;
  /** failedArchives > 0 indica que faltan meses que no se pudieron descargar. */
  onDone: (payload: { failedArchives: number }) => void;
  onError: (message: string) => void;
}

export interface ScoutStreamHandle {
  close: () => void;
}

const BROWSER_CONTEXT: RequestContext = {
  chessComHeaders: { Accept: 'application/json' },
  lichessHeaders: {},
};

function dispatch(event: ScoutEvent, callbacks: ScoutStreamCallbacks) {
  if (event.type === 'profile') callbacks.onProfile(event);
  else if (event.type === 'games') callbacks.onGames(event);
  else if (event.type === 'done') callbacks.onDone(event);
  else callbacks.onError(event.error);
}

/** Consulta las APIs públicas directamente desde el navegador. */
function runDirectScout(
  options: ScoutOptions,
  callbacks: ScoutStreamCallbacks,
  onFallback?: () => void
): ScoutStreamHandle {
  const controller = new AbortController();
  let receivedProfile = false;
  let receivedGames = false;

  streamScout(options, { ...BROWSER_CONTEXT, signal: controller.signal }, (event) => {
    if (controller.signal.aborted) return;
    if (event.type === 'profile') receivedProfile = true;
    if (event.type === 'games' && event.games.length > 0) receivedGames = true;
    dispatch(event, callbacks);
  }).catch((err) => {
    if (controller.signal.aborted) return;
    const { error, status } = describeScoutError(err);
    // Un 404 antes del perfil es que el jugador no existe; después, que Lichess rechazó
    // a este navegador, y el servidor sí puede conseguir las partidas.
    const isUserMistake = status === 400 || (status === 404 && !receivedProfile);
    if (onFallback && !receivedGames && !isUserMistake) onFallback();
    else callbacks.onError(error);
  });

  return { close: () => controller.abort() };
}

/** Consulta a través del servidor Express, que retransmite los eventos por SSE. */
function runBackendScout(
  options: ScoutOptions,
  callbacks: ScoutStreamCallbacks,
  allowDirectFallback: boolean
): ScoutStreamHandle {
  let closed = false;
  let receivedEvent = false;
  let receivedGames = false;
  let fallback: ScoutStreamHandle | null = null;

  const params = new URLSearchParams({
    platform: options.platform,
    username: options.username,
    timeClass: options.timeClass,
    limit: String(options.limit),
  });
  const source = new EventSource(`/api/scout-stream?${params}`);

  source.onmessage = (message) => {
    if (closed) return;
    let event: ScoutEvent;
    try {
      event = JSON.parse(message.data);
    } catch {
      return;
    }
    receivedEvent = true;
    if (event.type === 'games' && event.games.length > 0) receivedGames = true;
    if (event.type === 'done' || event.type === 'error') source.close();
    if (
      event.type === 'error' &&
      event.status === 429 &&
      allowDirectFallback &&
      !receivedGames
    ) {
      fallback = runDirectScout(options, callbacks);
      return;
    }
    dispatch(event, callbacks);
  };

  source.onerror = () => {
    if (closed) return;
    source.close();
    if (allowDirectFallback && !receivedEvent) {
      // Sin backend (hosting estático): se pasa a la API del navegador.
      fallback = runDirectScout(options, callbacks);
    } else {
      callbacks.onError('Error de conexión al consultar la plataforma. Inténtalo de nuevo.');
    }
  };

  return {
    close: () => {
      closed = true;
      source.close();
      fallback?.close();
    },
  };
}

export function startScoutStream(
  rawOptions: ScoutOptions,
  callbacks: ScoutStreamCallbacks
): ScoutStreamHandle {
  const options = { ...rawOptions, username: rawOptions.username.trim() };
  if (isStaticPagesMode()) return runDirectScout(options, callbacks);
  if (options.platform === 'chesscom') return runBackendScout(options, callbacks, true);

  // Lichess limita por IP: desde el navegador cada visitante gasta su propia cuota.
  let closed = false;
  let backend: ScoutStreamHandle | null = null;
  const direct = runDirectScout(options, callbacks, () => {
    if (!closed) backend = runBackendScout(options, callbacks, false);
  });
  return {
    close: () => {
      closed = true;
      direct.close();
      backend?.close();
    },
  };
}

function toMastersResult(data: any): { openingName: string | null; moves: MasterMoveStat[] } {
  return {
    openingName: data.opening?.name ? String(data.opening.name) : null,
    moves: Array.isArray(data.moves) ? data.moves : [],
  };
}

/** Rechaza si no hay respuesta, para distinguir "sin datos" de "no disponible". */
export async function fetchMastersOpening(
  fen: string
): Promise<{ openingName: string | null; moves: MasterMoveStat[] }> {
  if (!isStaticPagesMode()) {
    try {
      const res = await fetch(`/api/masters?fen=${encodeURIComponent(fen)}`);
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        return toMastersResult(await res.json());
      }
    } catch {
      // Se intenta directamente contra Lichess.
    }
  }
  const res = await fetch(
    `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=8`
  );
  if (!res.ok) throw new Error(`Explorer HTTP ${res.status}`);
  return toMastersResult(await res.json());
}
