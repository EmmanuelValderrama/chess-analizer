import express from 'express';
import path from 'node:path';
import {
  describeScoutError,
  isValidUsername,
  parseTimeFilter,
  streamScout,
  type RequestContext,
  type ScoutEvent,
  type ScoutOptions,
} from './src/shared/scoutCore.ts';
import type { NormalizedGame, PlayerProfile } from './src/types/chess.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

const USER_AGENT = 'JaqueScout/1.0';
const SERVER_CONTEXT: RequestContext = {
  chessComHeaders: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
  lichessHeaders: { 'User-Agent': USER_AGENT },
};

const MASTERS_CACHE_MAX = 1000;
const mastersCache = new Map<string, unknown>();

function readScoutOptions(query: express.Request['query'], defaultLimit: number): ScoutOptions | null {
  const username = String(query.username || '').trim();
  if (!isValidUsername(username)) return null;
  const limit = Math.floor(Number(query.limit ?? defaultLimit));
  return {
    platform: query.platform === 'lichess' ? 'lichess' : 'chesscom',
    username,
    timeClass: parseTimeFilter(query.timeClass),
    limit: Number.isFinite(limit) && limit > 0 ? limit : 0, // 0 = todas
  };
}

/** Señal que se cancela cuando el cliente cierra la conexión. */
function abortOnDisconnect(res: express.Response): AbortSignal {
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  return controller.signal;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Historial completo por SSE con progreso en tiempo real.
  app.get('/api/scout-stream', async (req, res) => {
    const options = readScoutOptions(req.query, 100);
    if (!options) {
      res.status(400).json({ error: 'Introduce un nombre de usuario válido.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const signal = abortOnDisconnect(res);
    const send = (event: ScoutEvent) => {
      if (!signal.aborted) res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      await streamScout(options, { ...SERVER_CONTEXT, signal }, send);
    } catch (err) {
      send({ type: 'error', ...describeScoutError(err) });
    }
    res.end();
  });

  // Variante de una sola respuesta JSON, por compatibilidad.
  app.get('/api/scout', async (req, res) => {
    const options = readScoutOptions(req.query, 100);
    if (!options) {
      res.status(400).json({ error: 'Introduce un nombre de usuario válido.' });
      return;
    }
    const signal = abortOnDisconnect(res);
    let profile: PlayerProfile | null = null;
    let failedArchives = 0;
    const games: NormalizedGame[] = [];
    try {
      await streamScout(
        { ...options, limit: options.limit || 100 },
        { ...SERVER_CONTEXT, signal },
        (event) => {
          if (event.type === 'profile') profile = event.profile;
          else if (event.type === 'games') games.push(...event.games);
          else if (event.type === 'done') failedArchives = event.failedArchives;
        }
      );
      res.json({
        profile,
        games,
        fetchedAt: Date.now(),
        sourceGameCount: games.length,
        failedArchives,
      });
    } catch (err) {
      if (signal.aborted) return;
      const { error, status } = describeScoutError(err);
      res.status(status ?? 502).json({ error });
    }
  });

  app.get('/api/masters', async (req, res) => {
    const fen = String(req.query.fen || '').trim();
    if (!fen || fen.length > 100) {
      res.status(400).json({ error: 'FEN requerido' });
      return;
    }
    const cached = mastersCache.get(fen);
    if (cached) {
      res.json(cached);
      return;
    }
    try {
      const response = await fetch(
        `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&moves=8`,
        { headers: SERVER_CONTEXT.lichessHeaders, signal: AbortSignal.timeout(10_000) }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data: any = await response.json();
      const payload = {
        opening: data.opening || null,
        moves: Array.isArray(data.moves) ? data.moves : [],
      };
      if (mastersCache.size >= MASTERS_CACHE_MAX) {
        mastersCache.delete(mastersCache.keys().next().value!);
      }
      mastersCache.set(fen, payload);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'El libro de maestros no está disponible.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
  });

  if (IS_PRODUCTION) {
    const distPath = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JaqueScout (${IS_PRODUCTION ? 'producción' : 'desarrollo'}) en http://localhost:${PORT}`);
  });
}

startServer();
