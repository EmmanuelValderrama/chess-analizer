import { searchEngineMove, type EngineSettings, type TwinMoveChoice } from './twinEngine';

let worker: Worker | null = null;
let workerBroken = false;
let nextId = 1;
const pending = new Map<
  number,
  { fen: string; settings: EngineSettings; resolve: (choice: TwinMoveChoice | null) => void }
>();

function getWorker(): Worker | null {
  if (worker || workerBroken) return worker;
  try {
    worker = new Worker(new URL('./twinEngine.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<{ id: number; choice: TwinMoveChoice | null }>) => {
      pending.get(event.data.id)?.resolve(event.data.choice);
      pending.delete(event.data.id);
    };
    worker.onerror = () => {
      // Sin worker se calcula en el hilo principal con menos tiempo para no bloquear.
      workerBroken = true;
      worker?.terminate();
      worker = null;
      for (const job of pending.values()) job.resolve(searchEngineMove(job.fen, job.settings, 300));
      pending.clear();
    };
  } catch {
    workerBroken = true;
  }
  return worker;
}

/** Calcula la jugada del motor fuera del hilo principal para no congelar la interfaz. */
export function requestEngineMove(
  fen: string,
  settings: EngineSettings
): Promise<TwinMoveChoice | null> {
  const active = getWorker();
  if (!active) return Promise.resolve(searchEngineMove(fen, settings, 300));
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, { fen, settings, resolve });
    active.postMessage({ id, fen, settings });
  });
}
