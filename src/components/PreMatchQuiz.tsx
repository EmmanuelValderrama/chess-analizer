import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  RotateCw,
  Swords,
  Trophy,
  XCircle,
} from 'lucide-react';
import type {
  NormalizedGame,
  OpeningSummary,
  PlayerProfile,
  TreeMoveStat,
} from '../types/chess';
import { normalizeFenKey, type ParsedGameData } from '../utils/chessAnalytics';
import type { GambitsByRole } from '../utils/gambitDetector';
import {
  buildInstantQuizPuzzles,
  extractBlunderQuizPuzzlesChunked,
  type QuizPuzzle,
} from '../utils/quizGenerator';
import { reviewPuzzleCached } from '../utils/quizReview';
import {
  cardToPuzzle,
  dueCards,
  loadDeck,
  recordHit,
  recordMiss,
  saveDeck,
  type ReviewDeck,
} from '../utils/spacedReview';
import { ChessBoard } from './ChessBoard';

interface PreMatchQuizProps {
  profile: PlayerProfile;
  games: NormalizedGame[];
  parsedMap: Map<string, ParsedGameData>;
  gambits: GambitsByRole;
  weaknesses: OpeningSummary[];
  whiteTree: Map<string, TreeMoveStat[]>;
  blackTree: Map<string, TreeMoveStat[]>;
  onInspectGameInStudio: (game: NormalizedGame, ply: number) => void;
  onPlayTwin: () => void;
}

type CategoryFilter = 'review' | 'all' | 'gambits' | 'weaknesses' | 'blunders';
type ColorFilter = 'all' | 'white' | 'black';

export const PreMatchQuiz: React.FC<PreMatchQuizProps> = ({
  profile,
  games,
  parsedMap,
  gambits,
  weaknesses,
  whiteTree,
  blackTree,
  onInspectGameInStudio,
  onPlayTwin,
}) => {
  const instantPuzzles = useMemo(
    () =>
      buildInstantQuizPuzzles({
        rivalUsername: profile.username,
        gambits,
        weaknesses,
        whiteTree,
        blackTree,
      }),
    [profile.username, gambits, weaknesses, whiteTree, blackTree]
  );

  const [blunderPuzzles, setBlunderPuzzles] = useState<QuizPuzzle[]>([]);
  const [scanningBlunders, setScanningBlunders] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setScanningBlunders(true);
    setBlunderPuzzles([]);

    const existingFens = new Set(instantPuzzles.map((p) => normalizeFenKey(p.fen)));

    extractBlunderQuizPuzzlesChunked({
      games,
      parsedMap,
      rivalUsername: profile.username,
      existingFens,
      onProgress: (partial) => {
        if (!cancelled) setBlunderPuzzles(partial);
      },
      isCancelled: () => cancelled,
    })
      .then((finalList) => {
        if (!cancelled) {
          setBlunderPuzzles(finalList);
          setScanningBlunders(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setScanningBlunders(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [games, parsedMap, profile.username, instantPuzzles]);

  const allPuzzles = useMemo(() => {
    // Interleave gambits/weaknesses with real blunders for variety
    const merged: QuizPuzzle[] = [];
    const maxLen = Math.max(instantPuzzles.length, blunderPuzzles.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < instantPuzzles.length) merged.push(instantPuzzles[i]);
      if (i < blunderPuzzles.length) merged.push(blunderPuzzles[i]);
    }
    return merged;
  }, [instantPuzzles, blunderPuzzles]);

  // Lo fallado vuelve días después. La lista de hoy se fija al abrirla: si no, un ejercicio
  // desaparecería al acertarlo, antes de poder leer la explicación.
  const [deck, setDeck] = useState<ReviewDeck>(() => loadDeck(profile));
  const [reviewPuzzles, setReviewPuzzles] = useState<QuizPuzzle[]>(() =>
    dueCards(deck, Date.now()).map((card) => cardToPuzzle(card, games))
  );
  const [saveFailed, setSaveFailed] = useState<boolean>(false);
  const dueCount = dueCards(deck, Date.now()).length;
  const missedRef = useRef<boolean>(false);

  const deckRef = useRef<ReviewDeck>(deck);

  const updateDeck = (change: (prev: ReviewDeck) => ReviewDeck) => {
    const next = change(deckRef.current);
    if (next === deckRef.current) return;
    deckRef.current = next;
    setDeck(next);
    setSaveFailed(!saveDeck(profile, next));
  };

  const registerMiss = (puzzle: QuizPuzzle) => {
    if (missedRef.current) return;
    missedRef.current = true;
    updateDeck((prev) => recordMiss(prev, puzzle, Date.now()));
  };

  // Resultado de Stockfish por ejercicio; null si no había ningún error que castigar.
  const [checks, setChecks] = useState<Record<string, QuizPuzzle | null>>({});
  const [engineDown, setEngineDown] = useState<boolean>(false);
  const checkingRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>(
    reviewPuzzles.length > 0 ? 'review' : 'all'
  );
  const [colorFilter, setColorFilter] = useState<ColorFilter>('all');
  // Se sigue el ejercicio por id: la lista crece mientras se buscan errores y un índice
  // cambiaría la posición en mitad de la resolución.
  const [activeId, setActiveId] = useState<string | null>(null);

  const [resultsById, setResultsById] = useState<
    Record<string, 'solved_clean' | 'solved_hint' | 'revealed'>
  >({});
  const [currentStreak, setCurrentStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);

  const [boardFen, setBoardFen] = useState<string>('');
  const [boardLastMove, setBoardLastMove] = useState<{ from: string; to: string } | null>(null);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'solved' | 'revealed'>('playing');
  const [wrongSan, setWrongSan] = useState<string>('');
  const [showHint, setShowHint] = useState<boolean>(false);

  const applyChecks = (list: QuizPuzzle[]) =>
    list.flatMap((p) => {
      const checked = checks[p.id];
      return checked === null ? [] : [checked ?? p];
    });
  const usablePuzzles = useMemo(() => applyChecks(allPuzzles), [allPuzzles, checks]);
  const usableReview = useMemo(() => applyChecks(reviewPuzzles), [reviewPuzzles, checks]);

  const filteredPuzzles = useMemo(() => {
    const source = categoryFilter === 'review' ? usableReview : usablePuzzles;
    return source.filter((p) => {
      if (categoryFilter === 'gambits' && p.category !== 'gambito' && p.category !== 'trampa') {
        return false;
      }
      if (categoryFilter === 'weaknesses' && p.category !== 'debilidad') {
        return false;
      }
      if (categoryFilter === 'blunders' && p.category !== 'error_real') {
        return false;
      }
      if (colorFilter !== 'all' && p.userColor !== colorFilter) {
        return false;
      }
      return true;
    });
  }, [usablePuzzles, usableReview, categoryFilter, colorFilter]);

  const safeIndex = Math.max(
    0,
    filteredPuzzles.findIndex((p) => p.id === activeId)
  );
  const activePuzzle: QuizPuzzle | null = filteredPuzzles[safeIndex] || null;

  const isChecked = (p: QuizPuzzle) => Boolean(p.engineChecked) || p.id in checks;
  const activeReady = !activePuzzle || engineDown || isChecked(activePuzzle);

  // Comprueba las soluciones de una en una, empezando por el ejercicio abierto.
  useEffect(() => {
    if (engineDown || checkingRef.current) return;
    const target =
      activePuzzle && !isChecked(activePuzzle)
        ? activePuzzle
        : [...usableReview, ...usablePuzzles].find((p) => !isChecked(p));
    if (!target) return;
    checkingRef.current = true;
    reviewPuzzleCached(target)
      .then((checked) => {
        checkingRef.current = false;
        if (!mountedRef.current) return;
        setChecks((prev) => ({ ...prev, [target.id]: checked }));
        if (checked === null) {
          updateDeck((prev) => {
            if (!prev[target.id]) return prev;
            const { [target.id]: _rejected, ...others } = prev;
            return others;
          });
        }
      })
      .catch(() => {
        checkingRef.current = false;
        if (mountedRef.current) setEngineDown(true);
      });
  }, [activePuzzle?.id, checks, usablePuzzles, usableReview, engineDown]);

  const goToPuzzle = (index: number) => setActiveId(filteredPuzzles[index]?.id ?? null);

  useEffect(() => {
    if (activePuzzle) setActiveId(activePuzzle.id);
  }, [activePuzzle?.id]);

  useEffect(() => {
    setActiveId(null);
  }, [categoryFilter, colorFilter, profile.username]);

  useEffect(() => {
    if (!activePuzzle) return;
    missedRef.current = false;
    setBoardFen(activePuzzle.fen);
    setBoardLastMove(
      activePuzzle.rivalLastMove
        ? { from: activePuzzle.rivalLastMove.from, to: activePuzzle.rivalLastMove.to }
        : null
    );
    setStatus('playing');
    setWrongSan('');
    setShowHint(false);
  }, [activePuzzle?.id]);

  const handleMoveAttempt = (from: string, to: string, san: string, nextFen: string) => {
    if (!activePuzzle || !activeReady) return;
    if (status === 'solved' || status === 'revealed') return;

    const uciBase = `${from}${to}`;
    const isCorrect =
      activePuzzle.acceptableUcis.some((u) => u === uciBase || u.startsWith(uciBase)) &&
      (san === activePuzzle.bestMove.san ||
        activePuzzle.acceptableUcis.some((u) => {
          try {
            const ch = new Chess(activePuzzle.fen);
            const mv = ch.move({
              from: u.slice(0, 2),
              to: u.slice(2, 4),
              promotion: u.length > 4 ? u[4] : undefined,
            });
            return mv?.san === san;
          } catch {
            return false;
          }
        }));

    if (isCorrect) {
      setBoardFen(nextFen);
      setBoardLastMove({ from, to });
      setStatus('solved');
      setWrongSan('');
      if (!missedRef.current) {
        updateDeck((prev) => recordHit(prev, activePuzzle.id, Date.now()));
      }

      setResultsById((prev) => {
        if (prev[activePuzzle.id]) return prev;
        return {
          ...prev,
          [activePuzzle.id]: showHint ? 'solved_hint' : 'solved_clean',
        };
      });

      if (!showHint && status !== 'wrong') {
        setCurrentStreak((s) => {
          const next = s + 1;
          setBestStreak((b) => Math.max(b, next));
          return next;
        });
      }
    } else {
      registerMiss(activePuzzle);
      setWrongSan(san);
      setStatus('wrong');
      setCurrentStreak(0);
    }
  };

  const handleRevealSolution = () => {
    if (!activePuzzle || !activeReady) return;
    registerMiss(activePuzzle);
    try {
      const ch = new Chess(activePuzzle.fen);
      const m = ch.move({
        from: activePuzzle.bestMove.from,
        to: activePuzzle.bestMove.to,
        promotion:
          activePuzzle.bestMove.uci.length > 4
            ? activePuzzle.bestMove.uci[4]
            : undefined,
      });
      if (m) {
        setBoardFen(ch.fen());
        setBoardLastMove({ from: m.from, to: m.to });
      }
    } catch {
      // Ignore
    }
    setStatus('revealed');
    setCurrentStreak(0);
    setResultsById((prev) => ({ ...prev, [activePuzzle.id]: 'revealed' }));
  };

  const handleNext = () => {
    goToPuzzle(safeIndex + 1 < filteredPuzzles.length ? safeIndex + 1 : 0);
  };

  const handleResetQuiz = () => {
    setResultsById({});
    setCurrentStreak(0);
    goToPuzzle(0);
    missedRef.current = false;
    setReviewPuzzles(dueCards(deck, Date.now()).map((card) => cardToPuzzle(card, games)));
    if (activePuzzle) {
      setBoardFen(activePuzzle.fen);
      setBoardLastMove(
        activePuzzle.rivalLastMove
          ? { from: activePuzzle.rivalLastMove.from, to: activePuzzle.rivalLastMove.to }
          : null
      );
      setStatus('playing');
      setWrongSan('');
      setShowHint(false);
    }
  };

  const solvedCount = Object.values(resultsById).filter(
    (v) => v === 'solved_clean' || v === 'solved_hint'
  ).length;
  const completedCount = Object.keys(resultsById).length;

  return (
    <div className="flex flex-col gap-6">
      {/* Top Quiz Header & Filters */}
      <section className="bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-line">
          <div>
            <div className="flex items-center gap-2">
              <Swords className="w-4 h-4 text-felt" />
              <h2 className="text-lg font-display font-bold text-ink">
                Encuentra la mejor respuesta contra {profile.username}
              </h2>
            </div>
            <p className="text-xs text-muted mt-0.5">
              Posiciones sacadas de sus gambitos, aperturas débiles y errores reales. Lo que falles
              vuelve a salir otro día.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums whitespace-nowrap shrink-0">
            <div className="px-3 py-1.5 rounded-lg bg-well border border-line flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-felt" />
              <span className="text-ink">
                {solvedCount}/{Math.max(completedCount, filteredPuzzles.length)}
              </span>
              <span className="text-muted">aciertos</span>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-well border border-line flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-felt" />
              <span className="text-ink">{currentStreak}</span>
              <span className="text-muted">racha (máx {bestStreak})</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  { id: 'review', label: `Para repasar (${dueCount})` },
                  { id: 'all', label: `Todos (${usablePuzzles.length})` },
                  { id: 'gambits', label: 'Gambitos y trampas' },
                  { id: 'weaknesses', label: 'Debilidades' },
                  { id: 'blunders', label: 'Errores reales' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    if (cat.id === 'review' && categoryFilter !== 'review') {
                      setReviewPuzzles(
                        dueCards(deck, Date.now()).map((card) => cardToPuzzle(card, games))
                      );
                    }
                    setCategoryFilter(cat.id);
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat.id
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
              {(
                [
                  { id: 'all', label: 'Ambos colores' },
                  { id: 'white', label: 'Tú: Blancas' },
                  { id: 'black', label: 'Tú: Negras' },
                ] as const
              ).map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => setColorFilter(col.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    colorFilter === col.id
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {col.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {scanningBlunders && (
              <span className="inline-flex items-center gap-1.5 text-xs text-felt font-mono">
                <RotateCw className="w-3 h-3 animate-spin" />
                Buscando errores reales...
              </span>
            )}
            <button
              type="button"
              onClick={handleResetQuiz}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar sesión
            </button>
          </div>
        </div>
      </section>

      {(engineDown || saveFailed) && (
        <div role="status" className="px-4 py-3 text-xs text-ink bg-flag/10 border border-flag/40 rounded-lg">
          {saveFailed
            ? 'El navegador no dejó guardar el repaso: lo que falles hoy no volverá a salir.'
            : 'No se pudo cargar Stockfish: las soluciones no están comprobadas.'}
        </div>
      )}

      {!activePuzzle ? (
        <section className="bg-paper border border-line rounded-xl p-10 text-center flex flex-col items-center gap-3">
          {categoryFilter === 'review' ? (
            <>
              <CheckCircle2 className="w-7 h-7 text-felt" />
              <p className="text-sm text-ink">
                No tienes nada que repasar hoy. Lo que falles en el quiz volverá a salir aquí.
              </p>
            </>
          ) : scanningBlunders ? (
            <>
              <RotateCw className="w-6 h-6 text-felt animate-spin" />
              <p className="text-sm text-ink">
                Extrayendo ejercicios tácticos de las partidas de {profile.username}...
              </p>
            </>
          ) : (
            <>
              <HelpCircle className="w-7 h-7 text-muted" />
              <p className="text-sm text-ink">
                No hay ejercicios disponibles en este filtro. Prueba seleccionar{' '}
                <strong className="text-felt">Todos</strong> o ambos colores.
              </p>
            </>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive Quiz Chessboard */}
          <div className="lg:col-span-5 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-well border border-line text-xs">
              <span className="font-semibold text-ink">
                {profile.username} ·{' '}
                {activePuzzle.userColor === 'white' ? 'Negras' : 'Blancas'}
              </span>
              {activePuzzle.rivalLastMove && (
                <span className="font-mono text-felt">
                  Última jugada: {activePuzzle.rivalLastMove.san}
                </span>
              )}
            </div>

            <ChessBoard
              fen={boardFen || activePuzzle.fen}
              orientation={activePuzzle.userColor}
              lastMove={boardLastMove}
              interactive={activeReady && (status === 'playing' || status === 'wrong')}
              allowedColor={activePuzzle.userColor === 'white' ? 'w' : 'b'}
              onMoveAttempt={handleMoveAttempt}
            />

            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-well border border-line text-xs">
              <span className="font-semibold text-ink">
                Tú · {activePuzzle.userColor === 'white' ? 'Blancas' : 'Negras'}
              </span>
              <span className="text-muted">
                {!activeReady
                  ? 'Comprobando la solución con Stockfish...'
                  : status === 'playing' || status === 'wrong'
                  ? 'Mueve una pieza para responder'
                  : 'Ejercicio completado'}
              </span>
            </div>
          </div>

          {/* Right: Exercise Prompt, Hint, Feedback & Deck Navigation */}
          <div className="lg:col-span-7 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono text-felt font-semibold">
                  {activePuzzle.categoryLabel}
                </span>
                <span aria-hidden="true" className="text-muted">
                  ·
                </span>
                <span className="font-mono text-felt">{activePuzzle.eco}</span>
              </div>
              <span className="text-xs font-mono tabular-nums text-muted">
                Ejercicio {safeIndex + 1} de {filteredPuzzles.length}
              </span>
            </div>

            <div>
              <h3 className="text-lg font-display font-bold text-ink">
                {activePuzzle.title}
              </h3>
              <p className="mt-2 text-sm text-ink leading-relaxed">
                {activePuzzle.prompt}
              </p>

              {activePuzzle.setupMoves.length > 0 && (
                <div className="mt-3 px-3 py-2 rounded-lg bg-well border border-line text-xs font-mono text-muted overflow-x-auto whitespace-nowrap">
                  {activePuzzle.setupMoves
                    .slice(-10)
                    .join(' ')}
                </div>
              )}
            </div>

            {/* Feedback States */}
            {status === 'wrong' && (
              <div className="p-4 rounded-xl bg-flag/12 border border-flag/40 flex items-start gap-3">
                <XCircle className="w-5 h-5 text-flag shrink-0 mt-0.5" />
                <div className="text-xs text-ink">
                  <div className="font-semibold text-flag">
                    {wrongSan} no es la refutación óptima.
                  </div>
                  <p className="mt-1 text-ink">
                    Vuelve a intentarlo directamente sobre el tablero, o pide una pista.
                  </p>
                </div>
              </div>
            )}

            {showHint && status !== 'solved' && status !== 'revealed' && (
              <div className="p-3.5 rounded-xl bg-well border border-felt/40 flex items-start gap-2.5 text-xs text-ink">
                <Lightbulb className="w-4 h-4 text-felt shrink-0 mt-0.5" />
                <span>{activePuzzle.hint}</span>
              </div>
            )}

            {(status === 'solved' || status === 'revealed') && (
              <div
                className={`p-4 rounded-xl border flex flex-col gap-3 ${
                  status === 'solved'
                    ? 'bg-felt/12 border-felt/45'
                    : 'bg-well border-line'
                }`}
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      status === 'solved' ? 'text-felt' : 'text-felt'
                    }`}
                  />
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      {status === 'solved'
                        ? `¡Correcto! Jugada clave: ${activePuzzle.bestMove.san}`
                        : `Solución recomendada: ${activePuzzle.bestMove.san}`}
                    </div>
                    <p className="mt-1 text-xs text-ink leading-relaxed">
                      {activePuzzle.explanation}
                    </p>
                    {deck[activePuzzle.id] ? (
                      <p className="mt-1 text-xs text-muted">
                        Próximo repaso:{' '}
                        {new Date(deck[activePuzzle.id].dueAt).toLocaleDateString('es-ES', {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'long',
                        })}
                        .
                      </p>
                    ) : categoryFilter === 'review' ? (
                      <p className="mt-1 text-xs text-muted">
                        Aprendido: sale de tu lista de repaso.
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors whitespace-nowrap"
                  >
                    {safeIndex + 1 < filteredPuzzles.length
                      ? 'Siguiente ejercicio'
                      : 'Volver al primero'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>

                  {activePuzzle.sourceGame && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectGameInStudio(
                          activePuzzle.sourceGame!,
                          activePuzzle.sourcePly || 0
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap"
                    >
                      Ver partida real en Estudio
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onPlayTwin}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-felt hover:text-ink transition-colors whitespace-nowrap"
                  >
                    Practicar vs. Gemelo
                  </button>
                </div>
              </div>
            )}

            {/* Action Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
              <div className="flex items-center gap-2">
                {(status === 'playing' || status === 'wrong') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        registerMiss(activePuzzle);
                        setShowHint(true);
                      }}
                      disabled={showHint || !activeReady}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg disabled:opacity-45 transition-colors whitespace-nowrap"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-felt" />
                      Pista
                    </button>
                    <button
                      type="button"
                      onClick={handleRevealSolution}
                      disabled={!activeReady}
                      className="disabled:opacity-45 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5 text-felt" />
                      Ver solución
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeIndex === 0}
                  onClick={() => goToPuzzle(safeIndex - 1)}
                  className="px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg disabled:opacity-40 transition-colors"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={filteredPuzzles.length <= 1}
                  onClick={handleNext}
                  className="px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg disabled:opacity-40 transition-colors"
                >
                  Saltar
                </button>
              </div>
            </div>

            {/* Exercise Dot Strip */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {filteredPuzzles.map((p, idx) => {
                const res = resultsById[p.id];
                const isCurrent = idx === safeIndex;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => goToPuzzle(idx)}
                    title={p.title}
                    className={`w-7 h-7 rounded-md text-xs font-mono font-semibold transition-colors ${
                      isCurrent
                        ? 'bg-felt text-white'
                        : res === 'solved_clean' || res === 'solved_hint'
                        ? 'bg-felt/25 text-felt border border-felt/45'
                        : res === 'revealed'
                        ? 'bg-well text-muted border border-line'
                        : 'bg-well text-muted border border-line hover:border-line'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
