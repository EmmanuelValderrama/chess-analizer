import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  RotateCcw,
  Undo2,
  Flag,
  BookOpen,
  Cpu,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { PlayerProfile, TreeMoveStat } from '../types/chess';
import { INITIAL_FEN, normalizeFenKey } from '../utils/chessAnalytics';
import {
  chooseBookMove,
  computeMaterialAdvantage,
  getEffectivePlayerElo,
  getEngineSettings,
  isThreefoldRepetition,
  type TwinOpeningMode,
  type TwinStrengthMode,
} from '../utils/twinEngine';
import { requestEngineMove } from '../utils/twinEngineClient';
import { ChessBoard } from './ChessBoard';

interface TwinMatchProps {
  profile: PlayerProfile;
  whiteTree: Map<string, TreeMoveStat[]>;
  blackTree: Map<string, TreeMoveStat[]>;
  onOpenInStudio: (
    moves: Array<{ san: string; fen: string; from: string; to: string }>,
    twinColor: 'white' | 'black'
  ) => void;
}

interface TwinMoveRecord {
  ply: number;
  san: string;
  from: string;
  to: string;
  fen: string;
  actor: 'user' | 'twin';
  source?: 'book' | 'engine';
  bookGames?: number;
  bookFrequency?: number;
  /** Relojes justo después de la jugada, para restaurarlos al deshacer. */
  clocks: { user: number; twin: number };
}

type TimePreset = 'none' | '3+2' | '5+0' | '10+0';

function parseTimePreset(preset: TimePreset): { initialSec: number; incSec: number } | null {
  if (preset === '3+2') return { initialSec: 180, incSec: 2 };
  if (preset === '5+0') return { initialSec: 300, incSec: 0 };
  if (preset === '10+0') return { initialSec: 600, incSec: 0 };
  return null;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const TwinMatch: React.FC<TwinMatchProps> = ({
  profile,
  whiteTree,
  blackTree,
  onOpenInStudio,
}) => {
  const effectiveElo = useMemo(() => getEffectivePlayerElo(profile), [profile]);

  const [userColor, setUserColor] = useState<'white' | 'black'>('white');
  const [openingMode, setOpeningMode] = useState<TwinOpeningMode>('weighted');
  const [strengthMode, setStrengthMode] = useState<TwinStrengthMode>('auto');
  const [timePreset, setTimePreset] = useState<TimePreset>('5+0');

  const [fen, setFen] = useState<string>(INITIAL_FEN);
  const [moves, setMoves] = useState<TwinMoveRecord[]>([]);
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [twinThinking, setTwinThinking] = useState<boolean>(false);
  const [resignedBy, setResignedBy] = useState<'user' | null>(null);
  const [timeoutWinner, setTimeoutWinner] = useState<'user' | 'twin' | null>(null);

  const [userClock, setUserClock] = useState<number>(300);
  const [twinClock, setTwinClock] = useState<number>(300);

  const clocksRef = useRef({ user: userClock, twin: twinClock });
  clocksRef.current = { user: userClock, twin: twinClock };

  const moveListRef = useRef<HTMLDivElement>(null);

  const twinColor: 'white' | 'black' = userColor === 'white' ? 'black' : 'white';
  const twinTree = twinColor === 'white' ? whiteTree : blackTree;

  const chessState = useMemo(() => new Chess(fen), [fen]);
  const currentTurnColor = chessState.turn() === 'w' ? 'white' : 'black';

  const gameOverReason = useMemo(() => {
    if (resignedBy === 'user') return `Has abandonado · Victoria del gemelo de ${profile.username}`;
    if (timeoutWinner === 'twin') return `Se acabó tu tiempo · Victoria del gemelo de ${profile.username}`;
    if (timeoutWinner === 'user') return `El gemelo se quedó sin tiempo · ¡Victoria!`;
    if (chessState.isCheckmate()) {
      const winnerIsUser = currentTurnColor !== userColor;
      return winnerIsUser
        ? `Jaque mate · ¡Has derrotado al gemelo de ${profile.username}!`
        : `Jaque mate · Victoria del gemelo de ${profile.username}`;
    }
    if (chessState.isStalemate()) return 'Tablas por rey ahogado';
    if (isThreefoldRepetition([INITIAL_FEN, ...moves.map((m) => m.fen)]))
      return 'Tablas por triple repetición';
    if (chessState.isInsufficientMaterial()) return 'Tablas por material insuficiente';
    if (chessState.isDraw()) return 'Tablas';
    return null;
  }, [chessState, moves, currentTurnColor, userColor, resignedBy, timeoutWinner, profile.username]);

  const isGameActive = !gameOverReason;

  // Reset game cleanly
  const startNewGame = useCallback(
    (nextUserColor: 'white' | 'black' = userColor, nextPreset: TimePreset = timePreset) => {
      const tc = parseTimePreset(nextPreset);
      setUserColor(nextUserColor);
      setFen(INITIAL_FEN);
      setMoves([]);
      setReviewPly(null);
      setResignedBy(null);
      setTimeoutWinner(null);
      setTwinThinking(false);
      setUserClock(tc ? tc.initialSec : 0);
      setTwinClock(tc ? tc.initialSec : 0);
    },
    [userColor, timePreset]
  );

  // Clock ticker when time control is enabled and at least 1 move has been played
  useEffect(() => {
    const tc = parseTimePreset(timePreset);
    if (!tc || !isGameActive || moves.length === 0) return;

    // Se descuenta el tiempo real transcurrido: contar ticks regalaría la fracción de
    // segundo de cada jugada y se pararía con la pestaña en segundo plano.
    const setClock = currentTurnColor === userColor ? setUserClock : setTwinClock;
    let last = performance.now();
    const consumeElapsed = () => {
      const now = performance.now();
      const elapsed = (now - last) / 1000;
      last = now;
      setClock((prev) => Math.max(0, prev - elapsed));
    };
    const timer = setInterval(consumeElapsed, 200);
    return () => {
      clearInterval(timer);
      consumeElapsed();
    };
  }, [timePreset, isGameActive, moves.length, currentTurnColor, userColor]);

  useEffect(() => {
    if (timePreset === 'none' || !isGameActive || moves.length === 0) return;
    if (userClock <= 0) setTimeoutWinner('twin');
    else if (twinClock <= 0) setTimeoutWinner('user');
  }, [timePreset, isGameActive, moves.length, userClock, twinClock]);

  // Trigger Twin's move whenever it's Twin's turn
  useEffect(() => {
    if (!isGameActive) return;
    if (currentTurnColor !== twinColor) return;

    setTwinThinking(true);
    const delayMs = moves.length < 4 ? 320 : 420;
    let cancelled = false;
    const handle = setTimeout(async () => {
      const choice =
        chooseBookMove(fen, twinTree, openingMode) ??
        (await requestEngineMove(fen, getEngineSettings(fen, effectiveElo, strengthMode)));
      if (cancelled) return;
      if (choice) {
        const tc = parseTimePreset(timePreset);
        const inc = tc && moves.length > 0 ? tc.incSec : 0;
        if (inc > 0) setTwinClock((c) => c + inc);
        const { user, twin } = clocksRef.current;
        setMoves((prev) => [
          ...prev,
          {
            ply: prev.length + 1,
            san: choice.san,
            from: choice.from,
            to: choice.to,
            fen: choice.nextFen,
            actor: 'twin',
            source: choice.source,
            bookGames: choice.bookGames,
            bookFrequency: choice.bookFrequency,
            clocks: { user, twin: twin + inc },
          },
        ]);
        setFen(choice.nextFen);
      }
      setTwinThinking(false);
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [
    isGameActive,
    currentTurnColor,
    twinColor,
    fen,
    twinTree,
    openingMode,
    effectiveElo,
    strengthMode,
    timePreset,
    moves.length,
  ]);

  // Auto-scroll move sheet when live
  useEffect(() => {
    if (reviewPly === null && moveListRef.current) {
      moveListRef.current.scrollTop = moveListRef.current.scrollHeight;
    }
  }, [moves.length, reviewPly]);

  // Keyboard arrow navigation for reviewing moves
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (moves.length === 0) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setReviewPly((prev) => {
          const cur = prev === null ? moves.length : prev;
          return Math.max(0, cur - 1);
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setReviewPly((prev) => {
          if (prev === null) return null;
          const next = prev + 1;
          return next >= moves.length ? null : next;
        });
      } else if (e.key === 'Home' || e.key === 'ArrowUp') {
        e.preventDefault();
        setReviewPly(0);
      } else if (e.key === 'End' || e.key === 'ArrowDown') {
        e.preventDefault();
        setReviewPly(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moves.length]);

  const handleUserMove = (from: string, to: string, san: string, nextFen: string) => {
    if (!isGameActive || currentTurnColor !== userColor || twinThinking) return;
    if (reviewPly !== null && reviewPly < moves.length) return;
    const tc = parseTimePreset(timePreset);
    const inc = tc && moves.length > 0 ? tc.incSec : 0;
    if (inc > 0) setUserClock((c) => c + inc);
    setReviewPly(null);
    setMoves((prev) => [
      ...prev,
      {
        ply: prev.length + 1,
        san,
        from,
        to,
        fen: nextFen,
        actor: 'user',
        clocks: { user: userClock + inc, twin: twinClock },
      },
    ]);
    setFen(nextFen);
  };

  const handleUndo = () => {
    if (twinThinking || moves.length === 0) return;
    // Revert back to user's previous turn (2 plies if twin already replied, or 1 if it's twin's turn / game ended on user's move)
    let cutIndex = moves.length - 1;
    while (cutIndex > 0 && moves[cutIndex].actor === 'twin') {
      cutIndex -= 1;
    }
    const nextMoves = moves.slice(0, cutIndex);
    const initial = parseTimePreset(timePreset)?.initialSec ?? 0;
    const clocks = nextMoves[nextMoves.length - 1]?.clocks ?? { user: initial, twin: initial };
    setMoves(nextMoves);
    setUserClock(clocks.user);
    setTwinClock(clocks.twin);
    setReviewPly(null);
    setFen(nextMoves.length > 0 ? nextMoves[nextMoves.length - 1].fen : INITIAL_FEN);
    setResignedBy(null);
    setTimeoutWinner(null);
  };

  const activePly = reviewPly === null ? moves.length : Math.min(reviewPly, moves.length);
  const isReviewingPast = reviewPly !== null && reviewPly < moves.length;
  const displayedFen = activePly === 0 ? INITIAL_FEN : moves[activePly - 1].fen;
  const lastMove =
    activePly > 0 ? { from: moves[activePly - 1].from, to: moves[activePly - 1].to } : null;
  const displayedMoves = moves.slice(0, activePly);
  const lastTwinMove = [...displayedMoves].reverse().find((m) => m.actor === 'twin');
  const displayedTurnColor = useMemo(
    () => (new Chess(displayedFen).turn() === 'w' ? 'white' : 'black'),
    [displayedFen]
  );

  const positionBookStats = useMemo(() => {
    const list = twinTree.get(normalizeFenKey(displayedFen)) || [];
    const totalGames = list.reduce((sum, item) => sum + item.games, 0);
    return { inBook: list.length > 0, totalGames };
  }, [twinTree, displayedFen]);

  const material = useMemo(() => computeMaterialAdvantage(displayedFen), [displayedFen]);
  const userLead = userColor === 'white' ? material.whiteLead : -material.whiteLead;

  const movePairs = useMemo(() => {
    const pairs: Array<{ num: number; white?: TwinMoveRecord; black?: TwinMoveRecord }> = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({
        num: Math.floor(i / 2) + 1,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return pairs;
  }, [moves]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Chessboard + Clocks */}
      <div className="lg:col-span-5 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-3">
        {/* Opponent Twin Bar (Top) */}
        <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-well border border-line">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-ink truncate">
                Gemelo de {profile.username}
              </span>
              <span className="font-mono text-xs text-felt">
                {effectiveElo}
              </span>
            </div>
            <div className="text-xs text-muted">
              {twinThinking
                ? 'Calculando jugada...'
                : lastTwinMove?.source === 'book'
                ? `Ha jugado esta línea · ${lastTwinMove.bookFrequency?.toFixed(0)}% (${lastTwinMove.bookGames} p.)`
                : lastTwinMove?.source === 'engine'
                ? `Jugando la máquina · Fuera del historial de ${profile.username}`
                : `Juega con ${twinColor === 'white' ? 'Blancas' : 'Negras'} · Tú con ${userColor === 'white' ? 'Blancas' : 'Negras'}`}
            </div>
          </div>

          {timePreset !== 'none' && (
            <div
              className={`px-3 py-1 rounded-md font-mono text-sm font-semibold tabular-nums ${
                currentTurnColor === twinColor && isGameActive
                  ? 'bg-felt text-white'
                  : 'bg-paper text-ink'
              }`}
            >
              {formatClock(twinClock)}
            </div>
          )}
        </div>

        <ChessBoard
          fen={displayedFen}
          orientation={userColor}
          lastMove={lastMove}
          interactive={isGameActive && !twinThinking && !isReviewingPast}
          allowedColor={userColor === 'white' ? 'w' : 'b'}
          onMoveAttempt={handleUserMove}
        />

        {/* User Bar (Bottom) */}
        <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-well border border-line">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-ink">
              Tú · {userColor === 'white' ? 'Blancas' : 'Negras'}
            </span>
            {userLead !== 0 && (
              <span className="font-mono text-xs text-felt">
                {userLead > 0 ? `+${userLead}` : userLead}
              </span>
            )}
          </div>

          {timePreset !== 'none' && (
            <div
              className={`px-3 py-1 rounded-md font-mono text-sm font-semibold tabular-nums ${
                currentTurnColor === userColor && isGameActive
                  ? 'bg-felt text-white'
                  : 'bg-paper text-ink'
              }`}
            >
              {formatClock(userClock)}
            </div>
          )}
        </div>

        {/* Match Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-0.5 bg-well border border-line rounded-lg p-0.5">
              <button
                type="button"
                onClick={() =>
                  setReviewPly((prev) => {
                    const cur = prev === null ? moves.length : prev;
                    return Math.max(0, cur - 1);
                  })
                }
                disabled={activePly === 0}
                title="Retroceder jugada (←)"
                className="p-1.5 text-ink hover:bg-line rounded-md disabled:opacity-35 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-xs font-mono tabular-nums text-muted">
                {activePly}/{moves.length}
              </span>
              <button
                type="button"
                onClick={() =>
                  setReviewPly((prev) => {
                    if (prev === null) return null;
                    const next = prev + 1;
                    return next >= moves.length ? null : next;
                  })
                }
                disabled={!isReviewingPast}
                title="Avanzar jugada (→)"
                className="p-1.5 text-ink hover:bg-line rounded-md disabled:opacity-35 transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleUndo}
              disabled={twinThinking || moves.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Deshacer
            </button>
            <button
              type="button"
              onClick={() => startNewGame()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => startNewGame(userColor === 'white' ? 'black' : 'white')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Cambiar color
            </button>
            {isGameActive && moves.length > 0 && (
              <button
                type="button"
                onClick={() => setResignedBy('user')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-flag bg-flag/10 hover:bg-flag/20 border border-flag/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Flag className="w-3.5 h-3.5" />
                Abandonar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Right: Twin Configuration, Status & Move Log */}
      <div className="lg:col-span-7 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
          <div>
            <h2 className="text-lg font-display font-semibold text-ink">
              Juega contra el gemelo de {profile.username}
            </h2>
            <p className="text-xs text-muted mt-0.5">
              En la apertura responde como en sus partidas reales. Después sigue el motor, ajustado a su Elo.
            </p>
          </div>
        </div>

        {/* Twin Settings Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-muted mb-1.5">
              Tu color
            </label>
            <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line">
              <button
                type="button"
                onClick={() => startNewGame('white', timePreset)}
                className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  userColor === 'white'
                    ? 'bg-felt text-white'
                    : 'text-muted hover:text-ink'
                }`}
                title={`Tú con Blancas · Gemelo de ${profile.username} con Negras`}
              >
                Blancas
              </button>
              <button
                type="button"
                onClick={() => startNewGame('black', timePreset)}
                className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  userColor === 'black'
                    ? 'bg-felt text-white'
                    : 'text-muted hover:text-ink'
                }`}
                title={`Tú con Negras · Gemelo de ${profile.username} con Blancas`}
              >
                Negras
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-muted mb-1.5">Aperturas del gemelo</label>
            <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line">
              <button
                type="button"
                onClick={() => setOpeningMode('weighted')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  openingMode === 'weighted'
                    ? 'bg-felt text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Sus hábitos
              </button>
              <button
                type="button"
                onClick={() => setOpeningMode('mainline')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  openingMode === 'mainline'
                    ? 'bg-felt text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Línea #1
              </button>
            </div>
          </div>

          <div className="sm:col-span-2 grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-muted mb-1.5">Fuerza</label>
              <select
                value={strengthMode}
                onChange={(e) => setStrengthMode(e.target.value as TwinStrengthMode)}
                className="w-full px-2.5 py-2 text-xs bg-well border border-line rounded-lg text-ink focus:outline-none focus:border-felt"
              >
                <option value="auto">Auto ({effectiveElo})</option>
                <option value="relaxed">Suave</option>
                <option value="competitive">Competitivo</option>
                <option value="max">Máximo</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-muted mb-1.5">Reloj</label>
              <select
                value={timePreset}
                onChange={(e) => {
                  const next = e.target.value as TimePreset;
                  setTimePreset(next);
                  startNewGame(userColor, next);
                }}
                className="w-full px-2.5 py-2 text-xs bg-well border border-line rounded-lg text-ink focus:outline-none focus:border-felt"
              >
                <option value="none">Sin reloj</option>
                <option value="3+2">3+2</option>
                <option value="5+0">5+0</option>
                <option value="10+0">10+0</option>
              </select>
            </div>
          </div>
        </div>

        {/* Game Over Banner */}
        {gameOverReason && (
          <div className="p-4 rounded-xl bg-well border border-felt/45 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-semibold text-ink">{gameOverReason}</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => startNewGame()}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Revancha
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenInStudio(
                    moves.map((m) => ({ san: m.san, fen: m.fen, from: m.from, to: m.to })),
                    twinColor
                  )
                }
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Revisar en Estudio
              </button>
            </div>
          </div>
        )}

        {/* Move Log & Twin Knowledge Indicator */}
        <div className="flex flex-col gap-2.5">
          {/* Clear Line Origin Status Banner */}
          <div
            className={`px-3.5 py-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs ${
              lastTwinMove?.source === 'engine' || (activePly > 0 && !positionBookStats.inBook && displayedTurnColor === twinColor)
                ? 'bg-felt/12 border-felt/35 text-ink'
                : 'bg-well border-felt/30 text-ink'
            }`}
          >
            {activePly === 0 ? (
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-felt shrink-0" />
                <span>
                  Posición inicial · El gemelo empezará jugando según las partidas reales de{' '}
                  <strong className="text-felt">{profile.username}</strong>.
                </span>
              </div>
            ) : lastTwinMove?.source === 'engine' ? (
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-felt shrink-0" />
                <span>
                  <strong className="text-felt">Está jugando la máquina:</strong>{' '}
                  {profile.username} no ha llegado a esta línea en su historial (nivel {effectiveElo} Elo).
                </span>
              </div>
            ) : positionBookStats.inBook && displayedTurnColor === twinColor ? (
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-felt shrink-0" />
                <span>
                  <strong className="text-felt">{profile.username} ha jugado esta línea:</strong>{' '}
                  {positionBookStats.totalGames}{' '}
                  {positionBookStats.totalGames === 1 ? 'partida registrada' : 'partidas registradas'} aquí.
                </span>
              </div>
            ) : !positionBookStats.inBook && displayedTurnColor === twinColor ? (
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-felt shrink-0" />
                <span>
                  <strong className="text-felt">Fuera del historial:</strong>{' '}
                  {profile.username} nunca ha jugado esta variante; responderá la máquina.
                </span>
              </div>
            ) : lastTwinMove?.source === 'book' ? (
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-felt shrink-0" />
                <span>
                  <strong className="text-felt">{profile.username} ha jugado esta línea:</strong>{' '}
                  su última jugada ({lastTwinMove.san}) aparece en{' '}
                  <span className="font-mono">{lastTwinMove.bookGames}</span>{' '}
                  {lastTwinMove.bookGames === 1 ? 'partida' : 'partidas'} ({lastTwinMove.bookFrequency?.toFixed(0)}%).
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-felt shrink-0" />
                <span>
                  <strong className="text-felt">En línea teórica:</strong> sigue jugando para explorar el repertorio de {profile.username}.
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              Blancas: {userColor === 'white' ? 'Tú' : profile.username} · Negras:{' '}
              {userColor === 'black' ? 'Tú' : profile.username}
            </span>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-felt">
                <BookOpen className="w-3.5 h-3.5" />
                Ha jugado ({profile.username})
              </span>
              <span className="inline-flex items-center gap-1 text-felt">
                <Cpu className="w-3.5 h-3.5" />
                Máquina
              </span>
            </div>
          </div>

          <div
            ref={moveListRef}
            className="h-[290px] overflow-y-auto border border-line rounded-lg bg-well divide-y divide-line"
          >
            {movePairs.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center px-6 text-center text-xs text-muted gap-1">
                <span>
                  {userColor === 'white'
                    ? 'Haz tu primera jugada en el tablero (por ejemplo, e4 o d4) para comenzar.'
                    : `El gemelo de ${profile.username} está realizando la primera jugada...`}
                </span>
              </div>
            ) : (
              movePairs.map((pair) => (
                <div
                  key={pair.num}
                  className="grid grid-cols-12 items-center text-xs font-mono hover:bg-line/60"
                >
                  <div className="col-span-2 py-2 px-3 text-muted tabular-nums border-r border-line">
                    {pair.num}.
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      pair.white &&
                      setReviewPly(pair.white.ply >= moves.length ? null : pair.white.ply)
                    }
                    className={`col-span-5 py-2 px-3 text-left flex items-center justify-between transition-colors ${
                      pair.white && activePly === pair.white.ply
                        ? 'bg-felt/25 text-ink'
                        : 'text-ink hover:bg-line'
                    }`}
                  >
                    <span className="font-semibold">{pair.white?.san || ''}</span>
                    {pair.white?.actor === 'twin' && pair.white.source === 'book' && (
                      <span className="text-xs text-felt">
                        Real {pair.white.bookFrequency?.toFixed(0)}%
                      </span>
                    )}
                    {pair.white?.actor === 'twin' && pair.white.source === 'engine' && (
                      <span className="text-xs text-felt">Máquina</span>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!pair.black}
                    onClick={() =>
                      pair.black &&
                      setReviewPly(pair.black.ply >= moves.length ? null : pair.black.ply)
                    }
                    className={`col-span-5 py-2 px-3 text-left flex items-center justify-between transition-colors ${
                      pair.black && activePly === pair.black.ply
                        ? 'bg-felt/25 text-ink'
                        : 'text-ink hover:bg-line disabled:hover:bg-transparent'
                    }`}
                  >
                    <span className="font-semibold">{pair.black?.san || ''}</span>
                    {pair.black?.actor === 'twin' && pair.black.source === 'book' && (
                      <span className="text-xs text-felt">
                        Real {pair.black.bookFrequency?.toFixed(0)}%
                      </span>
                    )}
                    {pair.black?.actor === 'twin' && pair.black.source === 'engine' && (
                      <span className="text-xs text-felt">Máquina</span>
                    )}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
