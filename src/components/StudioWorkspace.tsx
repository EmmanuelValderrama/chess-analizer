import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Check,
  FlipVertical2,
  RotateCcw,
  BookOpen,
  GitBranch,
  ExternalLink,
  BookmarkPlus,
} from 'lucide-react';
import type { MasterMoveStat, NormalizedGame, TreeMoveStat } from '../types/chess';
import {
  INITIAL_FEN,
  normalizeFenKey,
  parseSingleGameFullPgn,
  type ParsedGameData,
} from '../utils/chessAnalytics';
import { translateOpeningName } from '../utils/ecoNamesEs';
import { fetchMastersOpening } from '../utils/clientChessApi';
import { ChessBoard } from './ChessBoard';
import { EnginePanel, EvalBar, useEngine } from './EnginePanel';
import { addPrepLine, type PrepHandle } from '../utils/rivalPrep';

interface StudioWorkspaceProps {
  playerUsername: string;
  whiteTree: Map<string, TreeMoveStat[]>;
  blackTree: Map<string, TreeMoveStat[]>;
  selectedGame: NormalizedGame | null;
  parsedMap: Map<string, ParsedGameData>;
  initialRepertoireColor?: 'white' | 'black';
  initialPath?: Array<{ san: string; fen: string; from: string; to: string }>;
  initialGamePly?: number;
  prepHandle: PrepHandle;
  onClearSelectedGame: () => void;
  onSelectGameById: (gameId: string) => void;
}

function formatClock(sec?: number): string {
  if (typeof sec !== 'number' || Number.isNaN(sec)) return '—';
  const total = Math.max(0, Math.floor(sec));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  playerUsername,
  whiteTree,
  blackTree,
  selectedGame,
  parsedMap,
  initialRepertoireColor = 'white',
  initialPath,
  initialGamePly = 0,
  prepHandle: { prep, updatePrep },
  onClearSelectedGame,
  onSelectGameById,
}) => {
  const [studioTab, setStudioTab] = useState<'tree' | 'game'>(selectedGame ? 'game' : 'tree');
  const [repertoireColor, setRepertoireColor] = useState<'white' | 'black'>(initialRepertoireColor);
  const [orientation, setOrientation] = useState<'white' | 'black'>(initialRepertoireColor);

  const [treePath, setTreePath] = useState<Array<{ san: string; fen: string; from: string; to: string }>>(
    initialPath || []
  );
  const [treeRedoStack, setTreeRedoStack] = useState<
    Array<{ san: string; fen: string; from: string; to: string }>
  >([]);

  const [gamePly, setGamePly] = useState<number>(initialGamePly);
  const activeMoveRef = useRef<HTMLButtonElement | null>(null);

  const [showMasters, setShowMasters] = useState<boolean>(false);
  const [mastersMoves, setMastersMoves] = useState<MasterMoveStat[]>([]);
  const [mastersOpening, setMastersOpening] = useState<string | null>(null);
  const [loadingMasters, setLoadingMasters] = useState<boolean>(false);
  const [mastersError, setMastersError] = useState<boolean>(false);
  const [copiedFen, setCopiedFen] = useState<boolean>(false);

  useEffect(() => {
    if (selectedGame) {
      setStudioTab('game');
      setOrientation(selectedGame.playerColor);
      setGamePly(initialGamePly);
    }
  }, [selectedGame, initialGamePly]);

  useEffect(() => {
    if (initialPath && initialPath.length > 0) {
      setStudioTab('tree');
      setRepertoireColor(initialRepertoireColor);
      setOrientation(initialRepertoireColor);
      setTreePath(initialPath);
      setTreeRedoStack([]);
    }
  }, [initialPath, initialRepertoireColor]);

  const parsedSelectedGame = useMemo(() => {
    if (!selectedGame) return null;
    return parseSingleGameFullPgn(selectedGame);
  }, [selectedGame]);

  const currentFen = useMemo(() => {
    if (studioTab === 'game' && parsedSelectedGame) {
      if (gamePly === 0) return INITIAL_FEN;
      return parsedSelectedGame.moves[gamePly - 1]?.fenAfter || INITIAL_FEN;
    }
    if (treePath.length === 0) return INITIAL_FEN;
    return treePath[treePath.length - 1].fen;
  }, [studioTab, parsedSelectedGame, gamePly, treePath]);

  const [engineOn, setEngineOn] = useState<boolean>(false);
  const engine = useEngine(currentFen, engineOn);

  const pathSans = treePath.map((step) => step.san);
  const lineSaved = prep.lines.some(
    (line) => line.rivalColor === repertoireColor && line.moves.join(' ') === pathSans.join(' ')
  );

  const currentLastMove = useMemo(() => {
    if (studioTab === 'game' && parsedSelectedGame) {
      if (gamePly === 0) return null;
      const m = parsedSelectedGame.moves[gamePly - 1];
      return m ? { from: m.from, to: m.to } : null;
    }
    if (treePath.length === 0) return null;
    const last = treePath[treePath.length - 1];
    return { from: last.from, to: last.to };
  }, [studioTab, parsedSelectedGame, gamePly, treePath]);

  const activeTree = repertoireColor === 'white' ? whiteTree : blackTree;
  const currentTreeMoves = useMemo(() => {
    const key = normalizeFenKey(currentFen);
    return activeTree.get(key) || [];
  }, [activeTree, currentFen]);

  useEffect(() => {
    if (!showMasters) return;
    let cancelled = false;
    setLoadingMasters(true);
    setMastersError(false);
    fetchMastersOpening(currentFen)
      .then((data) => {
        if (cancelled) return;
        setMastersMoves(data.moves);
        setMastersOpening(data.openingName ? translateOpeningName(data.openingName) : null);
      })
      .catch(() => {
        if (cancelled) return;
        setMastersMoves([]);
        setMastersOpening(null);
        setMastersError(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingMasters(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showMasters, currentFen]);

  const handleTreeStepBack = () => {
    if (treePath.length === 0) return;
    const last = treePath[treePath.length - 1];
    setTreeRedoStack((stack) => [last, ...stack]);
    setTreePath(treePath.slice(0, -1));
  };

  const handleTreeStepForward = () => {
    if (treeRedoStack.length > 0) {
      const [nextMove, ...rest] = treeRedoStack;
      setTreeRedoStack(rest);
      setTreePath((prev) => [...prev, nextMove]);
      return;
    }
    if (currentTreeMoves.length > 0) {
      const top = currentTreeMoves[0];
      const from = top.uci.slice(0, 2);
      const to = top.uci.slice(2, 4);
      setTreePath((prev) => [...prev, { san: top.san, fen: top.nextFen, from, to }]);
    }
  };

  useEffect(() => {
    if (studioTab === 'game') {
      activeMoveRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [studioTab, gamePly]);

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

      if (studioTab === 'game' && parsedSelectedGame) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setGamePly((p) => Math.max(0, p - 1));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setGamePly((p) => Math.min(parsedSelectedGame.moves.length, p + 1));
        } else if (e.key === 'Home' || e.key === 'ArrowUp') {
          e.preventDefault();
          setGamePly(0);
        } else if (e.key === 'End' || e.key === 'ArrowDown') {
          e.preventDefault();
          setGamePly(parsedSelectedGame.moves.length);
        }
      } else if (studioTab === 'tree') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleTreeStepBack();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleTreeStepForward();
        } else if (e.key === 'Home' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (treePath.length > 0) {
            setTreeRedoStack((stack) => [...treePath, ...stack]);
            setTreePath([]);
          }
        } else if (e.key === 'End' || e.key === 'ArrowDown') {
          e.preventDefault();
          if (treeRedoStack.length > 0) {
            setTreePath((prev) => [...prev, ...treeRedoStack]);
            setTreeRedoStack([]);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studioTab, parsedSelectedGame, treePath, treeRedoStack, currentTreeMoves]);

  const handleBoardMoveAttempt = (from: string, to: string, san: string, nextFen: string) => {
    if (studioTab === 'game' && parsedSelectedGame) {
      const baseMoves = parsedSelectedGame.moves.slice(0, gamePly).map((m) => ({
        san: m.san,
        fen: m.fenAfter,
        from: m.from,
        to: m.to,
      }));
      setStudioTab('tree');
      onClearSelectedGame();
      setTreeRedoStack([]);
      setTreePath([...baseMoves, { san, fen: nextFen, from, to }]);
      return;
    }
    setTreeRedoStack([]);
    setTreePath((prev) => [...prev, { san, fen: nextFen, from, to }]);
  };

  const handleTreeMoveClick = (move: TreeMoveStat) => {
    const from = move.uci.slice(0, 2);
    const to = move.uci.slice(2, 4);
    setTreeRedoStack([]);
    setTreePath((prev) => [...prev, { san: move.san, fen: move.nextFen, from, to }]);
  };

  const handleCopyFen = () => {
    navigator.clipboard?.writeText(currentFen);
    setCopiedFen(true);
    setTimeout(() => setCopiedFen(false), 1800);
  };

  const movePairs = useMemo(() => {
    if (!parsedSelectedGame) return [];
    const pairs: Array<{
      num: number;
      white?: ParsedGameData['moves'][number];
      black?: ParsedGameData['moves'][number];
    }> = [];
    for (let i = 0; i < parsedSelectedGame.moves.length; i += 2) {
      pairs.push({
        num: Math.floor(i / 2) + 1,
        white: parsedSelectedGame.moves[i],
        black: parsedSelectedGame.moves[i + 1],
      });
    }
    return pairs;
  }, [parsedSelectedGame]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Board & Transport Controls */}
      <div className="lg:col-span-5 bg-paper border border-line rounded-xl p-4 sm:p-5">
        <div className="flex gap-2">
          {engineOn && <EvalBar engine={engine} orientation={orientation} />}
          <div className="flex-1 min-w-0">
            <ChessBoard
              fen={currentFen}
              orientation={orientation}
              lastMove={currentLastMove}
              interactive={true}
              onMoveAttempt={handleBoardMoveAttempt}
            />
          </div>
        </div>

        {/* Board Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line">
          {studioTab === 'game' && parsedSelectedGame ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setGamePly(0)}
                disabled={gamePly === 0}
                className="p-2 rounded-lg text-ink hover:bg-line disabled:opacity-35 transition-colors"
                title="Inicio"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setGamePly((p) => Math.max(0, p - 1))}
                disabled={gamePly === 0}
                className="p-2 rounded-lg text-ink hover:bg-line disabled:opacity-35 transition-colors"
                title="Jugada anterior (←)"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2.5 text-xs font-mono tabular-nums text-muted">
                {gamePly} / {parsedSelectedGame.moves.length}
              </span>
              <button
                type="button"
                onClick={() => setGamePly((p) => Math.min(parsedSelectedGame.moves.length, p + 1))}
                disabled={gamePly >= parsedSelectedGame.moves.length}
                className="p-2 rounded-lg text-ink hover:bg-line disabled:opacity-35 transition-colors"
                title="Jugada siguiente (→)"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setGamePly(parsedSelectedGame.moves.length)}
                disabled={gamePly >= parsedSelectedGame.moves.length}
                className="p-2 rounded-lg text-ink hover:bg-line disabled:opacity-35 transition-colors"
                title="Final"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleTreeStepBack}
                disabled={treePath.length === 0}
                title="Retroceder jugada (←)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-ink bg-well hover:bg-line border border-line disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Atrás
              </button>
              <button
                type="button"
                onClick={handleTreeStepForward}
                disabled={treeRedoStack.length === 0 && currentTreeMoves.length === 0}
                title="Avanzar jugada (→)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-ink bg-well hover:bg-line border border-line disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
              >
                Adelante
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setTreePath([]);
                  setTreeRedoStack([]);
                }}
                disabled={treePath.length === 0 && treeRedoStack.length === 0}
                title="Reiniciar tablero"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-ink bg-well hover:bg-line border border-line disabled:opacity-35 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-ink bg-well hover:bg-line border border-line transition-colors whitespace-nowrap shrink-0"
              title="Girar tablero"
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
              Girar
            </button>
            <button
              type="button"
              onClick={handleCopyFen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-ink bg-well hover:bg-line border border-line transition-colors whitespace-nowrap shrink-0"
              title="Copiar FEN"
            >
              {copiedFen ? <Check className="w-3.5 h-3.5 text-felt" /> : <Copy className="w-3.5 h-3.5" />}
              FEN
            </button>
            {studioTab === 'tree' && (
              <button
                type="button"
                disabled={treePath.length === 0 || lineSaved}
                onClick={() => updatePrep((prev) => addPrepLine(prev, repertoireColor, pathSans))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-ink bg-well hover:bg-line border border-line disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                title="Guardar esta línea en tu preparación contra este rival"
              >
                {lineSaved ? (
                  <Check className="w-3.5 h-3.5 text-felt" />
                ) : (
                  <BookmarkPlus className="w-3.5 h-3.5" />
                )}
                {lineSaved ? 'Guardada' : 'Guardar línea'}
              </button>
            )}
          </div>
        </div>

        <EnginePanel
          fen={currentFen}
          engine={engine}
          enabled={engineOn}
          onToggle={() => setEngineOn((on) => !on)}
          onPlayMove={handleBoardMoveAttempt}
        />
      </div>

      {/* Right Column: Repertoire Explorer or Match Viewer */}
      <div className="lg:col-span-7 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
          <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setStudioTab('tree')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                studioTab === 'tree'
                  ? 'bg-felt text-white'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              Árbol de aperturas
            </button>
            <button
              type="button"
              onClick={() => setStudioTab('game')}
              disabled={!selectedGame}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                studioTab === 'game'
                  ? 'bg-felt text-white'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Visor de partida
            </button>
          </div>

          {studioTab === 'tree' && (
            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    setRepertoireColor('white');
                    setOrientation('white');
                    setTreePath([]);
                    setTreeRedoStack([]);
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 max-w-[160px] sm:max-w-[200px] truncate ${
                    repertoireColor === 'white'
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                  title={`Repertorio de ${playerUsername} con Blancas`}
                >
                  {playerUsername} · Blancas
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRepertoireColor('black');
                    setOrientation('black');
                    setTreePath([]);
                    setTreeRedoStack([]);
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 max-w-[160px] sm:max-w-[200px] truncate ${
                    repertoireColor === 'black'
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                  title={`Repertorio de ${playerUsername} con Negras`}
                >
                  {playerUsername} · Negras
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowMasters((v) => !v)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  showMasters
                    ? 'bg-felt/15 border-felt/45 text-felt'
                    : 'bg-well border-line text-ink hover:text-ink'
                }`}
              >
                Libro Maestros
              </button>
            </div>
          )}
        </div>

        {studioTab === 'tree' ? (
          <div className="flex flex-col gap-4">
            {/* Move Sequence Breadcrumbs */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono bg-well px-3 py-2.5 rounded-lg border border-line min-h-[40px]">
              <button
                type="button"
                onClick={() => {
                  if (treePath.length > 0) {
                    setTreeRedoStack((stack) => [...treePath, ...stack]);
                    setTreePath([]);
                  }
                }}
                className={`px-1.5 py-0.5 rounded hover:bg-line transition-colors ${
                  treePath.length === 0 ? 'text-felt font-semibold' : 'text-muted'
                }`}
              >
                Inicio
              </button>
              {treePath.map((step, idx) => {
                const moveNumber = Math.floor(idx / 2) + 1;
                const isWhiteMove = idx % 2 === 0;
                return (
                  <React.Fragment key={`${step.san}-${idx}`}>
                    <span className="text-muted">/</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTreeRedoStack((stack) => [...treePath.slice(idx + 1), ...stack]);
                        setTreePath((prev) => prev.slice(0, idx + 1));
                      }}
                      className={`px-1.5 py-0.5 rounded hover:bg-line transition-colors ${
                        idx === treePath.length - 1
                          ? 'bg-felt/20 text-ink font-semibold'
                          : 'text-ink'
                      }`}
                    >
                      {isWhiteMove ? `${moveNumber}. ` : `${moveNumber}... `}
                      {step.san}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Opponent Real Repertoire Table */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-ink">
                  Jugadas de {playerUsername} ({repertoireColor === 'white' ? 'Blancas' : 'Negras'})
                </h3>
                <span className="text-xs text-muted">
                  Haz clic en una jugada o mueve en el tablero
                </span>
              </div>

              {currentTreeMoves.length === 0 ? (
                <div className="py-10 text-center border border-dashed border-line rounded-lg">
                  <p className="text-sm text-muted">
                    No hay partidas registradas para esta posición exacta en la muestra.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTreePath((p) => p.slice(0, -1))}
                    disabled={treePath.length === 0}
                    className="mt-3 px-3 py-1.5 text-xs font-semibold text-white bg-felt rounded-lg hover:bg-felt-dark disabled:opacity-40"
                  >
                    Volver a la jugada anterior
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto border border-line rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-well text-xs font-medium text-muted">
                        <th className="py-2.5 px-3">Jugada</th>
                        <th className="py-2.5 px-3 text-right">Partidas</th>
                        <th className="py-2.5 px-3 w-44">Resultado (V / T / D)</th>
                        <th className="py-2.5 px-3 text-right">Efectividad</th>
                        <th className="py-2.5 px-3 text-right">Partida</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-sm">
                      {currentTreeMoves.slice(0, 12).map((m) => {
                        const wPct = (m.wins / m.games) * 100;
                        const dPct = (m.draws / m.games) * 100;
                        const lPct = (m.losses / m.games) * 100;

                        return (
                          <tr
                            key={m.uci}
                            onClick={() => handleTreeMoveClick(m)}
                            className="hover:bg-line/60 cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-3 font-mono font-semibold text-ink">
                              {m.san}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-ink">
                              {m.games}{' '}
                              <span className="text-muted">({m.frequency.toFixed(0)}%)</span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex h-3 w-full rounded-sm overflow-hidden bg-well border border-line">
                                {wPct > 0 && (
                                  <div
                                    style={{ width: `${wPct}%` }}
                                    className="bg-win"
                                    title={`Victorias: ${m.wins} (${wPct.toFixed(0)}%)`}
                                  />
                                )}
                                {dPct > 0 && (
                                  <div
                                    style={{ width: `${dPct}%` }}
                                    className="bg-draw"
                                    title={`Tablas: ${m.draws} (${dPct.toFixed(0)}%)`}
                                  />
                                )}
                                {lPct > 0 && (
                                  <div
                                    style={{ width: `${lPct}%` }}
                                    className="bg-loss"
                                    title={`Derrotas: ${m.losses} (${lPct.toFixed(0)}%)`}
                                  />
                                )}
                              </div>
                              <div className="mt-1.5 flex items-center justify-between text-xs font-mono tabular-nums text-muted">
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2 h-2 rounded-[2px] bg-win border border-line inline-block" />
                                  {m.wins}V
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2 h-2 rounded-[2px] bg-draw border border-line inline-block" />
                                  {m.draws}T
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2 h-2 rounded-[2px] bg-loss border border-line inline-block" />
                                  {m.losses}D
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-medium">
                              <span
                                className={
                                  m.scoreRate >= 55
                                    ? 'text-felt'
                                    : m.scoreRate < 45
                                    ? 'text-flag'
                                    : 'text-ink'
                                }
                              >
                                {m.scoreRate.toFixed(1)}%
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {m.sampleGameId && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectGameById(m.sampleGameId!);
                                  }}
                                  className="text-xs text-felt hover:text-ink font-medium"
                                >
                                  Ver
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {showMasters && (
              <div className="pt-3 border-t border-line">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-semibold text-felt">
                    Referencia Teórica de Maestros {mastersOpening ? `· ${mastersOpening}` : ''}
                  </h4>
                  {loadingMasters && (
                    <span className="text-xs text-muted">Consultando base FIDE...</span>
                  )}
                </div>
                {mastersMoves.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {mastersMoves.slice(0, 4).map((mm) => {
                      const totalM = mm.white + mm.draws + mm.black;
                      return (
                        <div
                          key={mm.uci}
                          className="p-2.5 rounded-lg bg-well border border-line text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-ink">{mm.san}</span>
                            <span className="font-mono tabular-nums text-muted">
                              {totalM.toLocaleString('es-ES')}
                            </span>
                          </div>
                          <div className="mt-1.5 flex h-2 rounded-sm overflow-hidden bg-[#17281f] border border-line">
                            <div
                              style={{ width: `${(mm.white / totalM) * 100}%` }}
                              className="bg-white"
                              title={`Blancas: ${mm.white}`}
                            />
                            <div
                              style={{ width: `${(mm.draws / totalM) * 100}%` }}
                              className="bg-stone-400"
                              title={`Tablas: ${mm.draws}`}
                            />
                            <div
                              style={{ width: `${(mm.black / totalM) * 100}%` }}
                              className="bg-[#17281f]"
                              title={`Negras: ${mm.black}`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : !loadingMasters ? (
                  <p className="text-xs text-muted">{mastersError
                      ? 'El libro de maestros no está disponible ahora mismo.'
                      : 'Sin registros de maestros en esta posición.'}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : selectedGame && parsedSelectedGame ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-well px-3.5 py-2.5 rounded-lg border border-line">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink">
                <span className="text-muted">Blancas:</span>
                <span className="font-semibold text-ink">
                  {selectedGame.playerColor === 'white' ? playerUsername : selectedGame.opponentName}
                </span>
                <span className="font-mono text-muted">
                  ({selectedGame.playerColor === 'white' ? selectedGame.playerRating : selectedGame.opponentRating})
                </span>
                <span className="mx-1 text-muted">vs</span>
                <span className="text-muted">Negras:</span>
                <span className="font-semibold text-ink">
                  {selectedGame.playerColor === 'black' ? playerUsername : selectedGame.opponentName}
                </span>
                <span className="font-mono text-muted">
                  ({selectedGame.playerColor === 'black' ? selectedGame.playerRating : selectedGame.opponentRating})
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span
                  className={`font-medium ${
                    selectedGame.result === 'win'
                      ? 'text-felt'
                      : selectedGame.result === 'loss'
                      ? 'text-flag'
                      : 'text-ink'
                  }`}
                >
                  {selectedGame.result === 'win'
                    ? 'Victoria'
                    : selectedGame.result === 'loss'
                    ? 'Derrota'
                    : 'Tablas'}
                </span>
                <a
                  href={selectedGame.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-muted hover:text-ink transition-colors"
                >
                  Original
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <div className="text-xs text-muted">
              {selectedGame.eco} · {translateOpeningName(selectedGame.openingName)} ·{' '}
              <span className="font-mono">{selectedGame.timeControl}</span>
            </div>

            <div className="max-h-[360px] overflow-y-auto border border-line rounded-lg bg-well divide-y divide-line">
              {movePairs.map((pair) => (
                <div
                  key={pair.num}
                  className="grid grid-cols-12 items-center text-xs font-mono hover:bg-line/60"
                >
                  <div className="col-span-2 py-1.5 px-3 text-muted tabular-nums border-r border-line">
                    {pair.num}.
                  </div>
                  <button
                    type="button"
                    ref={pair.white && gamePly === pair.white.ply ? activeMoveRef : undefined}
                    onClick={() => pair.white && setGamePly(pair.white.ply)}
                    className={`col-span-5 py-1.5 px-3 text-left flex items-center justify-between transition-colors ${
                      pair.white && gamePly === pair.white.ply
                        ? 'bg-felt/25 text-ink font-semibold'
                        : 'text-ink hover:bg-line'
                    }`}
                  >
                    <span>{pair.white?.san || ''}</span>
                    {pair.white?.clockSec !== undefined && (
                      <span className="text-xs text-muted tabular-nums">
                        {formatClock(pair.white.clockSec)}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    ref={pair.black && gamePly === pair.black.ply ? activeMoveRef : undefined}
                    onClick={() => pair.black && setGamePly(pair.black.ply)}
                    disabled={!pair.black}
                    className={`col-span-5 py-1.5 px-3 text-left flex items-center justify-between transition-colors ${
                      pair.black && gamePly === pair.black.ply
                        ? 'bg-felt/25 text-ink font-semibold'
                        : 'text-ink hover:bg-line disabled:hover:bg-transparent'
                    }`}
                  >
                    <span>{pair.black?.san || ''}</span>
                    {pair.black?.clockSec !== undefined && (
                      <span className="text-xs text-muted tabular-nums">
                        {formatClock(pair.black.clockSec)}
                      </span>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-12 text-center text-sm text-muted">
            Selecciona una partida del historial para reproducirla jugada por jugada.
          </div>
        )}
      </div>
    </div>
  );
};
