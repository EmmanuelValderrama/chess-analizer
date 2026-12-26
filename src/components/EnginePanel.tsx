import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Cpu } from 'lucide-react';
import {
  analyzePosition,
  formatEval,
  pvToSan,
  whiteBarPct,
  type EngineLine,
} from '../utils/stockfish';

const MAX_DEPTH = 20;
const LINES = 3;

export interface EngineState {
  lines: EngineLine[];
  status: 'off' | 'loading' | 'thinking' | 'done' | 'gameover' | 'error';
}

/** Analiza la posición mientras está activo; cada cambio cancela el análisis anterior. */
export function useEngine(fen: string, enabled: boolean): EngineState {
  const [state, setState] = useState<EngineState & { fen: string }>({
    fen,
    lines: [],
    status: 'off',
  });

  useEffect(() => {
    if (!enabled) {
      setState({ fen, lines: [], status: 'off' });
      return;
    }
    if (new Chess(fen).isGameOver()) {
      setState({ fen, lines: [], status: 'gameover' });
      return;
    }
    let cancelled = false;
    setState({ fen, lines: [], status: 'loading' });
    const analysis = analyzePosition(
      fen,
      { depth: MAX_DEPTH, movetimeMs: 15_000, multiPv: LINES },
      (lines) => {
        if (!cancelled) setState({ fen, lines, status: 'thinking' });
      }
    );
    analysis.result
      .then((lines) => {
        if (!cancelled) setState({ fen, lines, status: 'done' });
      })
      .catch(() => {
        if (!cancelled) setState({ fen, lines: [], status: 'error' });
      });
    return () => {
      cancelled = true;
      analysis.cancel();
    };
  }, [fen, enabled]);

  // Entre el cambio de posición y el efecto, las líneas guardadas son de otra posición.
  return state.fen === fen ? state : { lines: [], status: enabled ? 'loading' : 'off' };
}

export const EvalBar: React.FC<{ engine: EngineState; orientation: 'white' | 'black' }> = ({
  engine,
  orientation,
}) => {
  const top = engine.lines[0];
  const whitePct = top ? whiteBarPct(top) : 50;
  return (
    <div
      role="img"
      aria-label={top ? `Evaluación: ${formatEval(top)}` : 'Evaluación pendiente'}
      className={`w-3 shrink-0 rounded-sm overflow-hidden border border-line bg-[#17281f] flex ${
        orientation === 'white' ? 'flex-col-reverse' : 'flex-col'
      }`}
    >
      <div
        className="w-full bg-white transition-[height] duration-300"
        style={{ height: `${whitePct}%` }}
      />
    </div>
  );
};

interface EnginePanelProps {
  fen: string;
  engine: EngineState;
  enabled: boolean;
  onToggle: () => void;
  onPlayMove: (from: string, to: string, san: string, nextFen: string) => void;
}

export const EnginePanel: React.FC<EnginePanelProps> = ({
  fen,
  engine,
  enabled,
  onToggle,
  onPlayMove,
}) => {
  const rows = useMemo(
    () => engine.lines.map((line) => ({ line, sans: pvToSan(fen, line.pv) })),
    [engine.lines, fen]
  );

  const playFirstMove = (uci: string) => {
    const move = new Chess(fen).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    onPlayMove(move.from, move.to, move.san, move.after);
  };

  return (
    <div className="mt-3 pt-3 border-t border-line">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-pressed={enabled}
          onClick={onToggle}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
            enabled
              ? 'bg-felt border-felt text-white'
              : 'bg-well border-line text-ink hover:bg-line'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          Stockfish
        </button>
        <span role="status" className="text-xs text-muted">
          {engine.status === 'off' && 'Evalúa la posición y sugiere jugadas'}
          {engine.status === 'loading' && 'Cargando el motor...'}
          {(engine.status === 'thinking' || engine.status === 'done') &&
            `Profundidad ${engine.lines[0]?.depth ?? 0}`}
          {engine.status === 'gameover' && 'La partida terminó en esta posición'}
          {engine.status === 'error' && 'No se pudo cargar el motor'}
        </span>
      </div>

      {rows.length > 0 && (
        <ol className="mt-2 flex flex-col gap-1">
          {rows.map(({ line, sans }) => (
            <li key={line.rank}>
              <button
                type="button"
                onClick={() => playFirstMove(line.pv[0])}
                title={`Jugar ${sans[0]}`}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-left bg-well hover:bg-line border border-line transition-colors"
              >
                <span className="w-11 shrink-0 font-mono font-bold tabular-nums text-ink">
                  {formatEval(line)}
                </span>
                <span className="min-w-0 truncate text-muted">
                  <strong className="text-ink">{sans[0]}</strong> {sans.slice(1).join(' ')}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};
