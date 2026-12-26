import { Chess } from 'chess.js';

/** Una variante del motor. Las puntuaciones van siempre desde el punto de vista de las blancas. */
export interface EngineLine {
  rank: number;
  depth: number;
  cp: number | null;
  mate: number | null;
  pv: string[];
}

export interface AnalysisOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
  searchMoves?: string[];
}

export interface Analysis {
  /** Se cumple con las mejores líneas halladas, también si se cancela a medias. */
  result: Promise<EngineLine[]>;
  cancel: () => void;
}

const ENGINE_PATH = 'stockfish/stockfish-19-lite-single.js';
const LOAD_TIMEOUT_MS = 20_000;

export function parseInfoLine(text: string, whiteToMove: boolean): EngineLine | null {
  if (!text.startsWith('info ') || /\b(lowerbound|upperbound)\b/.test(text)) return null;
  const score = text.match(/ score (cp|mate) (-?\d+)/);
  const pv = text.match(/ pv (.+)$/);
  if (!score || !pv) return null;
  const value = Number(score[2]) * (whiteToMove ? 1 : -1);
  return {
    rank: Number(text.match(/ multipv (\d+)/)?.[1] ?? 1),
    depth: Number(text.match(/ depth (\d+)/)?.[1] ?? 0),
    cp: score[1] === 'cp' ? value : null,
    mate: score[1] === 'mate' ? value : null,
    pv: pv[1].trim().split(/\s+/),
  };
}

export function formatEval(line: Pick<EngineLine, 'cp' | 'mate'>): string {
  if (line.mate !== null) return `${line.mate < 0 ? '−' : ''}M${Math.abs(line.mate)}`;
  const pawns = (line.cp ?? 0) / 100;
  const text = Math.abs(pawns).toFixed(1);
  if (text === '0.0') return '0.0';
  return `${pawns > 0 ? '+' : '−'}${text}`;
}

/** Porcentaje de la barra de evaluación que corresponde a las blancas. */
export function whiteBarPct(line: Pick<EngineLine, 'cp' | 'mate'>): number {
  if (line.mate !== null) return line.mate > 0 ? 100 : 0;
  return 100 / (1 + Math.exp(-0.00368208 * (line.cp ?? 0)));
}

export function pvToSan(fen: string, pv: string[], maxPlies = 8): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pv.slice(0, maxPlies)) {
    try {
      sans.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return sans;
}

interface Job {
  fen: string;
  options: AnalysisOptions;
  onUpdate?: (lines: EngineLine[]) => void;
  lines: Map<number, EngineLine>;
  resolve: (lines: EngineLine[]) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let ready = false;
let loadTimer: ReturnType<typeof setTimeout> | undefined;
let active: Job | null = null;
let queue: Job[] = [];

const sortedLines = (job: Job) => [...job.lines.values()].sort((a, b) => a.rank - b.rank);

function failEngine() {
  clearTimeout(loadTimer);
  worker?.terminate();
  worker = null;
  ready = false;
  const jobs = active ? [active, ...queue] : queue;
  active = null;
  queue = [];
  for (const job of jobs) job.reject(new Error('Stockfish no está disponible.'));
}

function startEngine() {
  try {
    const created = new Worker(new URL(ENGINE_PATH, document.baseURI));
    worker = created;
    created.onmessage = (event: MessageEvent) => {
      if (worker === created && typeof event.data === 'string') handleMessage(event.data);
    };
    created.onerror = () => {
      if (worker === created) failEngine();
    };
    loadTimer = setTimeout(failEngine, LOAD_TIMEOUT_MS);
    created.postMessage('uci');
  } catch {
    failEngine();
  }
}

function handleMessage(text: string) {
  if (text === 'uciok') {
    ready = true;
    clearTimeout(loadTimer);
    runNext();
  } else if (text.startsWith('bestmove')) {
    const job = active;
    active = null;
    job?.resolve(sortedLines(job));
    runNext();
  } else if (active) {
    const line = parseInfoLine(text, active.fen.split(' ')[1] !== 'b');
    if (line) {
      active.lines.set(line.rank, line);
      active.onUpdate?.(sortedLines(active));
    }
  }
}

function runNext() {
  if (!worker || !ready || active) return;
  const job = queue.shift();
  if (!job) return;
  active = job;
  const { depth, movetimeMs, multiPv = 1, searchMoves } = job.options;
  worker.postMessage(`setoption name MultiPV value ${multiPv}`);
  worker.postMessage(`position fen ${job.fen}`);
  worker.postMessage(
    [
      'go',
      depth ? `depth ${depth}` : '',
      movetimeMs ? `movetime ${movetimeMs}` : '',
      // Debe ir al final: el motor lee como jugadas todo lo que sigue.
      searchMoves?.length ? `searchmoves ${searchMoves.join(' ')}` : '',
    ]
      .filter(Boolean)
      .join(' ')
  );
}

/** Analiza una posición legal y sin terminar. Las peticiones se atienden de una en una. */
export function analyzePosition(
  fen: string,
  options: AnalysisOptions,
  onUpdate?: (lines: EngineLine[]) => void
): Analysis {
  let job!: Job;
  const result = new Promise<EngineLine[]>((resolve, reject) => {
    job = { fen, options, onUpdate, lines: new Map(), resolve, reject };
  });
  queue.push(job);
  if (!worker) startEngine();
  else runNext();
  return {
    result,
    cancel: () => {
      job.onUpdate = undefined;
      if (active === job) {
        worker?.postMessage('stop');
      } else if (queue.includes(job)) {
        queue = queue.filter((other) => other !== job);
        job.resolve([]);
      }
    },
  };
}
