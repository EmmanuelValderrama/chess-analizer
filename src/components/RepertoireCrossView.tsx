import React, { useMemo, useState } from 'react';
import {
  Clock,
  GitCompareArrows,
  RotateCw,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
} from 'lucide-react';
import type {
  NormalizedGame,
  OpeningSummary,
  Platform,
  PlayerProfile,
  ScoutTimeFilter,
  TreeMoveStat,
} from '../types/chess';
import {
  computeRepertoireCross,
  type RepertoireCollisionLine,
} from '../utils/repertoireCross';

interface RepertoireCrossViewProps {
  rivalProfile: PlayerProfile;
  rivalGames: NormalizedGame[];
  rivalWhiteTree: Map<string, TreeMoveStat[]>;
  rivalBlackTree: Map<string, TreeMoveStat[]>;
  rivalOpenings: { white: OpeningSummary[]; black: OpeningSummary[] };
  myProfile: PlayerProfile | null;
  myGames: NormalizedGame[];
  myWhiteTree: Map<string, TreeMoveStat[]>;
  myBlackTree: Map<string, TreeMoveStat[]>;
  myOpenings: { white: OpeningSummary[]; black: OpeningSummary[] };
  myLoading: boolean;
  myProgressText: string | null;
  myError: string | null;
  savedMyUsername: string;
  savedMyPlatform: Platform;
  onLoadMyRepertoire: (
    username: string,
    platform: Platform,
    timeClass: ScoutTimeFilter,
    limit: number
  ) => void;
  onOpenLineInStudio: (
    path: Array<{ san: string; fen: string; from: string; to: string }>,
    color: 'white' | 'black'
  ) => void;
  onWatchGame: (game: NormalizedGame) => void;
}

type VerdictFilter = 'all' | 'advantage' | 'danger' | 'balanced';
type SortKey = 'relevance' | 'best' | 'danger';

function computeDisplayPercentages(wins: number, draws: number, losses: number) {
  const total = wins + draws + losses;
  if (total === 0) return { w: 0, d: 0, l: 0 };
  let w = wins > 0 ? Math.round((wins / total) * 100) : 0;
  let d = draws > 0 ? Math.round((draws / total) * 100) : 0;
  let l = losses > 0 ? Math.round((losses / total) * 100) : 0;

  const diff = 100 - (w + d + l);
  if (diff !== 0) {
    if (l >= w && l >= d && losses > 0) l += diff;
    else if (w >= d && wins > 0) w += diff;
    else if (draws > 0) d += diff;
  }
  return { w, d, l };
}

function renderWdlBar(wins: number, draws: number, losses: number, title: string) {
  const pct = computeDisplayPercentages(wins, draws, losses);
  return (
    <div
      className="h-5 w-full min-w-[126px] rounded-[4px] overflow-hidden flex bg-well border border-line font-mono text-xs font-bold tabular-nums select-none"
      title={title}
    >
      {wins > 0 && (
        <div
          style={{ width: `${pct.w}%` }}
          className="h-full bg-win text-white flex items-center justify-center px-1"
        >
          {pct.w >= 22 ? `${pct.w}%` : ''}
        </div>
      )}
      {draws > 0 && (
        <div
          style={{ width: `${pct.d}%` }}
          className="h-full bg-draw text-white flex items-center justify-center px-1 border-x border-paper"
        >
          {pct.d >= 22 ? `${pct.d}%` : ''}
        </div>
      )}
      {losses > 0 && (
        <div
          style={{ width: `${pct.l}%` }}
          className="h-full bg-loss text-white flex items-center justify-center px-1"
        >
          {pct.l >= 22 ? `${pct.l}%` : ''}
        </div>
      )}
    </div>
  );
}

const VERDICT_META: Record<
  RepertoireCollisionLine['verdict'],
  { label: string; textClass: string }
> = {
  advantage: { label: 'Ventaja clara', textClass: 'text-felt' },
  slight_advantage: { label: 'Favorable', textClass: 'text-felt' },
  balanced: { label: 'Equilibrada', textClass: 'text-muted' },
  danger: { label: 'Evitar (peligro)', textClass: 'text-flag' },
};

export const RepertoireCrossView: React.FC<RepertoireCrossViewProps> = ({
  rivalProfile,
  rivalGames,
  rivalWhiteTree,
  rivalBlackTree,
  rivalOpenings,
  myProfile,
  myGames,
  myWhiteTree,
  myBlackTree,
  myOpenings,
  myLoading,
  myProgressText,
  myError,
  savedMyUsername,
  savedMyPlatform,
  onLoadMyRepertoire,
  onOpenLineInStudio,
  onWatchGame,
}) => {
  const [myInputUsername, setMyInputUsername] = useState<string>(savedMyUsername);
  const [myInputPlatform, setMyInputPlatform] = useState<Platform>(savedMyPlatform);
  const [myTimeClass, setMyTimeClass] = useState<ScoutTimeFilter>('all');
  const [myLimit, setMyLimit] = useState<number>(500);

  const [scenarioColor, setScenarioColor] = useState<'white' | 'black'>('white');
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('relevance');
  const [searchText, setSearchText] = useState<string>('');
  const [showAllCollisions, setShowAllCollisions] = useState<boolean>(false);
  const [selectedHour, setSelectedHour] = useState<number>(() => new Date().getHours());

  const hasMyData = Boolean(myProfile && myGames.length > 0);

  const crossData = useMemo(() => {
    if (!myProfile || myGames.length === 0) return null;
    return computeRepertoireCross({
      myUsername: myProfile.username,
      rivalUsername: rivalProfile.username,
      myProfile,
      rivalProfile,
      myGames,
      rivalGames,
      myWhiteTree,
      myBlackTree,
      rivalWhiteTree,
      rivalBlackTree,
      myOpenings,
      rivalOpenings,
    });
  }, [
    myProfile,
    myGames,
    rivalProfile,
    rivalGames,
    myWhiteTree,
    myBlackTree,
    rivalWhiteTree,
    rivalBlackTree,
    myOpenings,
    rivalOpenings,
  ]);

  const activeScenario = crossData
    ? scenarioColor === 'white'
      ? crossData.asWhite
      : crossData.asBlack
    : null;

  const filteredCollisions = useMemo(() => {
    if (!activeScenario) return [];
    const q = searchText.trim().toLowerCase();
    const list = activeScenario.collisions.filter((c) => {
      if (verdictFilter === 'advantage') {
        if (c.verdict !== 'advantage' && c.verdict !== 'slight_advantage') return false;
      } else if (verdictFilter === 'danger') {
        if (c.verdict !== 'danger') return false;
      } else if (verdictFilter === 'balanced') {
        if (c.verdict !== 'balanced') return false;
      }
      if (q) {
        if (
          !c.openingName.toLowerCase().includes(q) &&
          !c.eco.toLowerCase().includes(q) &&
          !c.movesText.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'best') return b.expectedUserEdge - a.expectedUserEdge;
      if (sortKey === 'danger') return a.expectedUserEdge - b.expectedUserEdge;
      const relA = Math.min(a.myGames, a.rivalGames) * 2 + a.plyCount;
      const relB = Math.min(b.myGames, b.rivalGames) * 2 + b.plyCount;
      return relB - relA;
    });
  }, [activeScenario, verdictFilter, sortKey, searchText]);

  const visibleCollisions = showAllCollisions
    ? filteredCollisions
    : filteredCollisions.slice(0, 14);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myInputUsername.trim()) return;
    onLoadMyRepertoire(myInputUsername.trim(), myInputPlatform, myTimeClass, myLimit);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Top Connector: Enter Your Own Username */}
      <section className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-line">
          <div>
            <div className="flex items-center gap-2">
              <GitCompareArrows className="w-4 h-4 text-felt" />
              <h2 className="text-lg font-display font-bold text-ink">
                Cruce de repertorios: Tú vs. {rivalProfile.username}
              </h2>
            </div>
            <p className="text-xs text-muted mt-0.5">
              Introduce tu propio usuario para cruzar tus aperturas contra las de{' '}
              <span className="text-ink font-medium">{rivalProfile.username}</span>, detectar
              variantes en común y descubrir dónde tienes mayor ventaja estadística.
            </p>
          </div>

          {hasMyData && myProfile && (
            <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-well border border-felt/35 text-xs shrink-0">
              <UserCheck className="w-3.5 h-3.5 text-felt" />
              <span className="text-ink font-semibold">
                Tú: {myProfile.username} ({myProfile.platform === 'chesscom' ? 'Chess.com' : 'Lichess'})
              </span>
              <span className="text-muted font-mono tabular-nums">
                · {myGames.length.toLocaleString('es-ES')} p. cargadas
              </span>
              <span className="text-muted" aria-hidden="true">
                |
              </span>
              <span className="text-felt font-medium">
                Rival: {rivalProfile.username} ({rivalGames.length.toLocaleString('es-ES')} p.)
              </span>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line sm:col-span-2 lg:w-auto">
            <button
              type="button"
              onClick={() => setMyInputPlatform('chesscom')}
              className={`flex-1 lg:flex-initial px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                myInputPlatform === 'chesscom'
                  ? 'bg-felt text-white'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Chess.com
            </button>
            <button
              type="button"
              onClick={() => setMyInputPlatform('lichess')}
              className={`flex-1 lg:flex-initial px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                myInputPlatform === 'lichess'
                  ? 'bg-felt text-white'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Lichess
            </button>
          </div>

          <div className="relative flex-1 min-w-0 sm:col-span-2 lg:min-w-[200px]">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={myInputUsername}
              onChange={(e) => setMyInputUsername(e.target.value)}
              placeholder={`Tu usuario en ${myInputPlatform === 'chesscom' ? 'Chess.com' : 'Lichess'}...`}
              className="w-full pl-9 pr-3 py-2 text-sm bg-well border border-line rounded-lg text-ink placeholder:text-muted focus:outline-none focus:border-felt"
            />
          </div>

          <select
            value={myTimeClass}
            onChange={(e) => setMyTimeClass(e.target.value as ScoutTimeFilter)}
            aria-label="Tu ritmo de juego"
            className="w-full lg:w-auto px-3 py-2 text-xs bg-well border border-line rounded-lg text-ink focus:outline-none focus:border-felt"
          >
            <option value="all">Todos los ritmos</option>
            <option value="no_bullet">Todos menos Bullet</option>
            <option value="bullet">Bullet</option>
            <option value="blitz">Blitz</option>
            <option value="rapid">Rápidas</option>
            <option value="classical">Clásicas</option>
          </select>

          <select
            value={myLimit}
            onChange={(e) => setMyLimit(Number(e.target.value))}
            aria-label="Tus partidas a analizar"
            className="w-full lg:w-auto px-3 py-2 text-xs bg-well border border-line rounded-lg text-ink focus:outline-none focus:border-felt"
          >
            <option value={300}>Tus últimas 300</option>
            <option value={500}>Tus últimas 500</option>
            <option value={1000}>Tus últimas 1.000</option>
            <option value={3000}>Tus últimas 3.000</option>
            <option value={10000}>Tus últimas 10.000</option>
            <option value={15000}>Tus últimas 15.000</option>
            <option value={0}>Todas tus partidas (sin límite)</option>
          </select>

          <button
            type="submit"
            disabled={myLoading || !myInputUsername.trim()}
            className="sm:col-span-2 lg:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-felt hover:bg-felt-dark disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {myLoading ? (
              <>
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                Cargando tu historial...
              </>
            ) : hasMyData ? (
              'Actualizar cruce'
            ) : (
              'Cruzar repertorios'
            )}
          </button>
        </form>

        {myLoading && myProgressText && (
          <div className="px-3.5 py-2.5 rounded-lg bg-well border border-felt/30 flex items-center gap-2.5 text-xs text-ink">
            <RotateCw className="w-3.5 h-3.5 text-felt animate-spin shrink-0" />
            <span>{myProgressText}</span>
          </div>
        )}

        {myError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-lg bg-flag/15 border border-flag/40 text-xs text-ink"
          >
            {myError}
          </div>
        )}
      </section>

      {!hasMyData || !crossData || !activeScenario ? (
        <section className="bg-paper border border-line rounded-xl p-10 text-center flex flex-col items-center gap-3">
          <Swords className="w-8 h-8 text-felt" />
          <div className="max-w-lg">
            <h3 className="text-base font-display font-semibold text-ink">
              Conecta tu cuenta para descubrir dónde chocan sus repertorios
            </h3>
            <p className="mt-1.5 text-xs text-muted leading-relaxed">
              Calcularemos jugada a jugada qué variantes coinciden cuando llevas Blancas contra las
              Negras de {rivalProfile.username} (y viceversa), combinando tu efectividad con sus
              debilidades reales.
            </p>
          </div>
        </section>
      ) : (
        <>
          {/* Scenario Color Toggle (Explicit Attribution) */}
          <section className="bg-paper border border-line rounded-xl px-5 py-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-ink">
                Escenario activo:{' '}
                <strong className="text-ink">
                  {scenarioColor === 'white'
                    ? `Tú (${myProfile!.username}) juegas con Blancas vs. ${rivalProfile.username} con Negras`
                    : `Tú (${myProfile!.username}) juegas con Negras vs. ${rivalProfile.username} con Blancas`}
                </strong>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-well rounded-lg border border-line w-full lg:w-auto">
                <button
                  type="button"
                  onClick={() => setScenarioColor('white')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors text-center whitespace-nowrap shrink-0 ${
                    scenarioColor === 'white'
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Tú: Blancas vs. {rivalProfile.username}: Negras ({crossData.asWhite.collisions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScenarioColor('black')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors text-center whitespace-nowrap shrink-0 ${
                    scenarioColor === 'black'
                      ? 'bg-felt text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Tú: Negras vs. {rivalProfile.username}: Blancas ({crossData.asBlack.collisions.length})
                </button>
              </div>
            </div>

            {/* Unambiguous Guide Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-line text-xs text-muted leading-relaxed">
              <div className="bg-well rounded-lg px-3 py-2 border border-line">
                <div className="font-semibold text-felt mb-0.5">
                  1. Qué compara este cruce
                </div>
                Cruza tus partidas{' '}
                <strong className="text-ink">
                  con {scenarioColor === 'white' ? 'Blancas' : 'Negras'}
                </strong>{' '}
                contra las de {rivalProfile.username}{' '}
                <strong className="text-ink">
                  con {scenarioColor === 'white' ? 'Negras' : 'Blancas'}
                </strong>{' '}
                hasta la jugada 6 (≥2 partidas de cada uno por variante).
              </div>

              <div className="bg-well rounded-lg px-3 py-2 border border-line">
                <div className="font-semibold text-felt mb-0.5">
                  2. Cómo se calcula el % a tu favor
                </div>
                Promedia tu puntuación con lo que el rival concede:{' '}
                <span className="font-mono text-ink">(Tu % + (100% − Su %)) ÷ 2</span>.{' '}
                <span className="text-ink">≥58%</span> Ventaja clara ·{' '}
                <span className="text-ink">53–57%</span> Favorable ·{' '}
                <span className="text-ink">45–52%</span> Equilibrada ·{' '}
                <span className="text-flag">≤44%</span> Evitar.
              </div>

              <div className="bg-well rounded-lg px-3 py-2 border border-line">
                <div className="font-semibold text-felt mb-0.5">
                  3. Cómo leer cada barra (V · T · D)
                </div>
                Cada barra refleja los resultados <strong className="text-ink">propios</strong>{' '}
                del jugador de esa columna:{' '}
                <span className="inline-flex items-center gap-1 text-ink">
                  <span className="w-2 h-2 bg-win inline-block rounded-[2px]" />
                  Victorias
                </span>{' '}
                ·{' '}
                <span className="inline-flex items-center gap-1 text-ink">
                  <span className="w-2 h-2 bg-draw inline-block rounded-[2px]" />
                  Tablas
                </span>{' '}
                ·{' '}
                <span className="inline-flex items-center gap-1 text-ink">
                  <span className="w-2 h-2 bg-loss border border-line inline-block rounded-[2px]" />
                  Derrotas
                </span>
                . Si el rival tiene mucha zona verde, suele ganar ahí.
              </div>
            </div>
          </section>

          {/* 4 Matchup KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Variantes coincidentes</span>
                <GitCompareArrows className="w-4 h-4 text-felt" />
              </div>
              <div>
                <div className="text-2xl font-mono font-bold tabular-nums text-ink">
                  {activeScenario.collisions.length}
                </div>
                <p className="mt-1 text-xs text-muted leading-relaxed">
                  Secuencias exactas de jugadas compartidas en este color ({activeScenario.ecoOverlaps.length} familias ECO en común).
                </p>
              </div>
            </div>

            <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Tu mejor cruce</span>
                <Sparkles className="w-4 h-4 text-felt" />
              </div>
              {activeScenario.bestMatchup ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xl font-mono font-bold tabular-nums text-felt">
                      {activeScenario.bestMatchup.expectedUserEdge.toFixed(0)}% a tu favor
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLineInStudio(activeScenario.bestMatchup!.path, scenarioColor)
                      }
                      className="text-xs font-semibold text-felt hover:text-ink inline-flex items-center gap-0.5 shrink-0"
                    >
                      Ver en tablero
                    </button>
                  </div>
                  <div className="text-xs font-semibold text-ink leading-snug">
                    {activeScenario.bestMatchup.eco && activeScenario.bestMatchup.eco !== '—' && (
                      <span className="font-mono text-felt mr-1.5">
                        {activeScenario.bestMatchup.eco}
                      </span>
                    )}
                    <span>{activeScenario.bestMatchup.openingName}</span>
                  </div>
                  <p className="text-xs text-muted font-mono break-words">
                    {activeScenario.bestMatchup.movesText}
                  </p>
                  <div className="text-xs text-muted leading-snug pt-1 border-t border-line">
                    <div>
                      <strong className="text-ink">Tú ({myProfile!.username})</strong> con{' '}
                      {scenarioColor === 'white' ? 'Blancas' : 'Negras'}:{' '}
                      <span className="font-mono text-felt">
                        {activeScenario.bestMatchup.myScoreRate.toFixed(0)}%
                      </span>{' '}
                      ({activeScenario.bestMatchup.myGames} p.)
                    </div>
                    <div>
                      <strong className="text-ink">{rivalProfile.username}</strong> con{' '}
                      {scenarioColor === 'white' ? 'Negras' : 'Blancas'}:{' '}
                      <span className="font-mono text-ink">
                        {activeScenario.bestMatchup.rivalScoreRate.toFixed(0)}%
                      </span>{' '}
                      ({activeScenario.bestMatchup.rivalGames} p.)
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted">
                  Sin variantes compartidas con al menos 2 partidas por lado en este color.
                </p>
              )}
            </div>

            <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Cruce a evitar</span>
                <ShieldAlert className="w-4 h-4 text-flag" />
              </div>
              {activeScenario.dangerMatchup ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xl font-mono font-bold tabular-nums text-flag">
                      {activeScenario.dangerMatchup.expectedUserEdge.toFixed(0)}% a tu favor
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenLineInStudio(activeScenario.dangerMatchup!.path, scenarioColor)
                      }
                      className="text-xs font-semibold text-felt hover:text-ink inline-flex items-center gap-0.5 shrink-0"
                    >
                      Revisar
                    </button>
                  </div>
                  <div className="text-xs font-semibold text-ink leading-snug">
                    {activeScenario.dangerMatchup.eco && activeScenario.dangerMatchup.eco !== '—' && (
                      <span className="font-mono text-felt mr-1.5">
                        {activeScenario.dangerMatchup.eco}
                      </span>
                    )}
                    <span>{activeScenario.dangerMatchup.openingName}</span>
                  </div>
                  <p className="text-xs text-muted font-mono break-words">
                    {activeScenario.dangerMatchup.movesText}
                  </p>
                  <div className="text-xs text-muted leading-snug pt-1 border-t border-line">
                    <div>
                      <strong className="text-ink">Tú ({myProfile!.username})</strong> con{' '}
                      {scenarioColor === 'white' ? 'Blancas' : 'Negras'}:{' '}
                      <span className="font-mono text-flag">
                        {activeScenario.dangerMatchup.myScoreRate.toFixed(0)}%
                      </span>{' '}
                      ({activeScenario.dangerMatchup.myGames} p.)
                    </div>
                    <div>
                      <strong className="text-ink">{rivalProfile.username}</strong> con{' '}
                      {scenarioColor === 'white' ? 'Negras' : 'Blancas'}:{' '}
                      <span className="font-mono text-ink">
                        {activeScenario.dangerMatchup.rivalScoreRate.toFixed(0)}%
                      </span>{' '}
                      ({activeScenario.dangerMatchup.rivalGames} p.)
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted leading-relaxed">
                  No hay líneas compartidas donde tu expectativa baje del 50% en este color.
                </p>
              )}
            </div>

            <div className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Duelos previos directos</span>
                <Swords className="w-4 h-4 text-felt" />
              </div>
              {crossData.directH2H.games.length > 0 ? (
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-xl font-mono font-bold tabular-nums text-ink">
                      {crossData.directH2H.myWins}V · {crossData.directH2H.draws}T ·{' '}
                      {crossData.directH2H.rivalWins}D
                    </span>
                    <span className="text-xs font-mono text-felt">
                      ({crossData.directH2H.myScoreRate.toFixed(0)}% tuyo)
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-xs text-muted">
                      {crossData.directH2H.games.length} partidas directas entre ustedes
                    </span>
                    <button
                      type="button"
                      onClick={() => onWatchGame(crossData.directH2H.games[0])}
                      className="text-xs font-semibold text-felt hover:text-ink shrink-0"
                    >
                      Ver última
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-xl font-mono font-bold text-ink">0 enfrentamientos</div>
                  <p className="mt-1 text-xs text-muted leading-relaxed">
                    {myProfile!.platform !== rivalProfile.platform
                      ? `Tú estás cargado en ${
                          myProfile!.platform === 'chesscom' ? 'Chess.com' : 'Lichess'
                        } y ${rivalProfile.username} en ${
                          rivalProfile.platform === 'chesscom' ? 'Chess.com' : 'Lichess'
                        }.`
                      : `No hay partidas previas contra ${rivalProfile.username} en las ${myGames.length} cargadas de tu cuenta.`}
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Overall Winner Prediction + 24h Hourly Probability Chart */}
          {(() => {
            const pred = activeScenario.prediction;
            const myWinRounded = Math.round(pred.myWinPct);
            const drawRounded = Math.round(pred.drawPct);
            const rivalWinRounded = Math.max(0, 100 - myWinRounded - drawRounded);

            const winnerTitle =
              pred.favored === 'me'
                ? `Más probable: Tú (${myProfile!.username})`
                : pred.favored === 'rival'
                ? `Más probable: ${rivalProfile.username}`
                : 'Duelo muy parejo';

            const winnerColorClass =
              pred.favored === 'me'
                ? 'text-felt'
                : pred.favored === 'rival'
                ? 'text-red-400'
                : 'text-yellow-300';

            const bestHour = [...pred.hourlyPredictions].sort(
              (a, b) => b.myExpectedPct - a.myExpectedPct
            )[0];
            const worstHour = [...pred.hourlyPredictions].sort(
              (a, b) => a.myExpectedPct - b.myExpectedPct
            )[0];
            const activeHourData =
              pred.hourlyPredictions.find((h) => h.hour === selectedHour) ||
              pred.hourlyPredictions[0];

            return (
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Card: Who is more likely to win overall */}
                <div className="lg:col-span-5 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-felt" />
                        <h3 className="text-sm font-display font-semibold text-ink">
                          ¿Quién es más probable que gane?
                        </h3>
                      </div>
                      <span className="text-xs font-mono text-muted">
                        {scenarioColor === 'white' ? 'Tú: Blancas' : 'Tú: Negras'}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                      <div className={`text-xl sm:text-2xl font-display font-bold ${winnerColorClass}`}>
                        {winnerTitle}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-ink">
                        Expectativa:{' '}
                        <strong className="text-ink">
                          {pred.myExpectedPct.toFixed(1)}%
                        </strong>{' '}
                        para ti
                      </div>
                    </div>

                    {/* Visual W / D / L Probability Bar */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1.5 text-ink">
                        <span>
                          Tú: <strong>{myWinRounded}%</strong>
                        </span>
                        <span className="text-muted">
                          Tablas: <strong>{drawRounded}%</strong>
                        </span>
                        <span>
                          {rivalProfile.username}: <strong>{rivalWinRounded}%</strong>
                        </span>
                      </div>
                      <div className="h-6 w-full rounded-[4px] overflow-hidden flex bg-well border border-line font-mono text-xs font-bold tabular-nums select-none">
                        {myWinRounded > 0 && (
                          <div
                            style={{ width: `${myWinRounded}%` }}
                            className="h-full bg-win text-white flex items-center justify-center px-1"
                          >
                            {myWinRounded >= 16 ? `${myWinRounded}%` : ''}
                          </div>
                        )}
                        {drawRounded > 0 && (
                          <div
                            style={{ width: `${drawRounded}%` }}
                            className="h-full bg-draw text-white flex items-center justify-center px-1 border-x border-paper"
                          >
                            {drawRounded >= 14 ? `${drawRounded}%` : ''}
                          </div>
                        )}
                        {rivalWinRounded > 0 && (
                          <div
                            style={{ width: `${rivalWinRounded}%` }}
                            className="h-full bg-loss text-white flex items-center justify-center px-1"
                          >
                            {rivalWinRounded >= 16 ? `${rivalWinRounded}%` : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Factor Breakdown */}
                  <div className="grid grid-cols-2 gap-2 pt-3 border-t border-line text-xs">
                    <div className="bg-well border border-line rounded-lg px-2.5 py-2">
                      <div className="text-muted">Elo actual ({scenarioColor === 'white' ? '+25 B' : '−25 N'})</div>
                      <div className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
                        {pred.myEffectiveRating ?? '—'} vs. {pred.rivalEffectiveRating ?? '—'}
                        {pred.eloPct !== null && (
                          <span className="text-felt ml-1.5">({pred.eloPct.toFixed(0)}%)</span>
                        )}
                      </div>
                    </div>

                    <div className="bg-well border border-line rounded-lg px-2.5 py-2">
                      <div className="text-muted">Forma y rendimiento en color</div>
                      <div className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
                        {pred.myColorScorePct.toFixed(0)}% vs. {pred.rivalColorScorePct.toFixed(0)}%
                        <span className="text-felt ml-1.5">({pred.formPct.toFixed(0)}%)</span>
                      </div>
                    </div>

                    <div className="bg-well border border-line rounded-lg px-2.5 py-2">
                      <div className="text-muted">Cruce de aperturas</div>
                      <div className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
                        {pred.repertoirePct !== null
                          ? `${pred.repertoirePct.toFixed(1)}% a tu favor`
                          : 'Sin cruces comunes'}
                      </div>
                    </div>

                    <div className="bg-well border border-line rounded-lg px-2.5 py-2">
                      <div className="text-muted">Duelos directos (H2H)</div>
                      <div className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
                        {pred.h2hPct !== null
                          ? `${pred.h2hPct.toFixed(0)}% (${crossData.directH2H.games.length} p.)`
                          : crossData.directH2H.games.length === 1
                          ? 'Solo 1 partida'
                          : 'Sin historial directo'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Card: Hourly Win Probability (12h + Green/Yellow/Red) */}
                <div className="lg:col-span-7 bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-felt" />
                        <h3 className="text-sm font-display font-semibold text-ink">
                          Probabilidad de victoria por hora (local)
                        </h3>
                      </div>
                      <p className="text-xs text-muted mt-0.5">
                        Cruza tu rendimiento frente al de {rivalProfile.username} hora a hora. Toca una barra para ver el detalle.
                      </p>
                    </div>
                    <span className="text-xs text-muted font-mono">12 AM – 11 PM</span>
                  </div>

                  {/* 24-Bar Hourly Chart with 50% Midline */}
                  <div>
                    <div className="relative h-36 flex items-end gap-0.5 sm:gap-1 pt-4">
                      {/* 50% even reference line */}
                      <div
                        className="absolute left-0 right-0 border-t border-dashed border-line pointer-events-none"
                        style={{ bottom: '50%' }}
                        aria-hidden="true"
                      />
                      {pred.hourlyPredictions.map((bucket) => {
                        const heightPct = Math.max(10, Math.min(100, bucket.myExpectedPct));
                        const barColor =
                          bucket.favored === 'me'
                            ? 'bg-emerald-500'
                            : bucket.favored === 'rival'
                            ? 'bg-red-500'
                            : 'bg-yellow-400';
                        const isSelected = selectedHour === bucket.hour;

                        return (
                          <button
                            key={bucket.hour}
                            type="button"
                            onClick={() => setSelectedHour(bucket.hour)}
                            onMouseEnter={() => setSelectedHour(bucket.hour)}
                            className="flex-1 flex flex-col items-center justify-end h-full group focus:outline-none"
                            title={`${bucket.label12h} — Tú ${bucket.myExpectedPct.toFixed(0)}% vs ${rivalProfile.username} ${(100 - bucket.myExpectedPct).toFixed(0)}%`}
                            aria-label={`${bucket.label12h}: ${bucket.myExpectedPct.toFixed(0)}% a tu favor`}
                          >
                            <div
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t-sm transition-all ${barColor} ${
                                isSelected
                                  ? 'ring-2 ring-white brightness-110'
                                  : 'opacity-85 hover:opacity-100'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-1.5 flex justify-between text-xs font-mono text-muted">
                      <span>12 AM</span>
                      <span>6 AM</span>
                      <span>12 PM</span>
                      <span>6 PM</span>
                      <span>11 PM</span>
                    </div>
                  </div>

                  {/* Interactive Selected Hour Readout */}
                  {activeHourData && (
                    <div className="bg-well border border-line rounded-lg px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-felt">
                          {activeHourData.label12h}
                        </span>
                        <span
                          className={`font-semibold ${
                            activeHourData.favored === 'me'
                              ? 'text-felt'
                              : activeHourData.favored === 'rival'
                              ? 'text-red-400'
                              : 'text-yellow-300'
                          }`}
                        >
                          {activeHourData.favored === 'me'
                            ? `Ganas tú (${activeHourData.myExpectedPct.toFixed(0)}%)`
                            : activeHourData.favored === 'rival'
                            ? `Gana ${rivalProfile.username} (${(100 - activeHourData.myExpectedPct).toFixed(0)}%)`
                            : `Parejo (${activeHourData.myExpectedPct.toFixed(0)}%)`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-muted">
                        <span>
                          Tú:{' '}
                          <strong className="text-ink">
                            {activeHourData.myGames > 0 && activeHourData.myRawRate !== null
                              ? `${activeHourData.myRawRate.toFixed(0)}% (${activeHourData.myGames} p.)`
                              : 'sin muestra'}
                          </strong>
                        </span>
                        <span>
                          {rivalProfile.username}:{' '}
                          <strong className="text-ink">
                            {activeHourData.rivalGames > 0 && activeHourData.rivalRawRate !== null
                              ? `${activeHourData.rivalRawRate.toFixed(0)}% (${activeHourData.rivalGames} p.)`
                              : 'sin muestra'}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Legend & Peak Summary */}
                  <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                        Favorece a ti (&ge;53%)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-yellow-400" />
                        Parejo (47–52%)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-red-500" />
                        Favorece al rival (&lt;47%)
                      </span>
                    </div>

                    <div className="font-mono tabular-nums text-muted">
                      Mejor: <strong className="text-felt">{bestHour.label12h}</strong> · Difícil:{' '}
                      <strong className="text-red-400">{worstHour.label12h}</strong>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* Exact Move-Tree Collisions Table */}
          <section className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-line">
              <div>
                <h3 className="text-base font-display font-bold text-ink">
                  Variantes exactas donde coinciden sus repertorios
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  Secuencias exactas jugadas al menos 2 veces por ambos. Compara{' '}
                  <span className="text-ink">tus resultados</span> (con{' '}
                  {scenarioColor === 'white' ? 'Blancas' : 'Negras'}) frente a los de{' '}
                  <span className="text-ink">{rivalProfile.username}</span> (con{' '}
                  {scenarioColor === 'white' ? 'Negras' : 'Blancas'}) en esa misma posición.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line">
                  {(
                    [
                      { id: 'all', label: 'Todas' },
                      { id: 'advantage', label: 'Ventaja para ti' },
                      { id: 'balanced', label: 'Equilibradas' },
                      { id: 'danger', label: 'Evitar' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setVerdictFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        verdictFilter === f.id
                          ? 'bg-felt text-white'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SortKey)}
                  aria-label="Ordenar cruces"
                  className="px-2.5 py-1.5 text-xs bg-well border border-line rounded-lg text-ink focus:outline-none focus:border-felt"
                >
                  <option value="relevance">Más frecuentes</option>
                  <option value="best">Mayor ventaja para ti</option>
                  <option value="danger">Mayor riesgo</option>
                </select>

                <div className="relative w-full sm:w-52">
                  <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Filtrar apertura o jugada..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-well border border-line rounded-lg text-ink placeholder:text-muted focus:outline-none focus:border-felt"
                  />
                </div>
              </div>
            </div>

            {filteredCollisions.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted">
                No se encontraron variantes exactas en común con este filtro. Prueba cambiar el
                color o ampliar tu muestra de partidas.
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="md:hidden flex flex-col divide-y divide-line">
                  {visibleCollisions.map((col) => {
                    const vMeta = VERDICT_META[col.verdict];
                    return (
                      <div key={col.id} className="py-3.5 flex flex-col gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-semibold text-ink break-words">
                              {col.movesText}
                            </div>
                            <div className="text-xs text-muted mt-0.5 truncate">
                              <span className="font-mono text-felt mr-1.5">{col.eco}</span>
                              {col.openingName}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`text-xs font-semibold ${vMeta.textClass}`}>
                              {vMeta.label}
                            </div>
                            <div className="text-xs font-mono tabular-nums text-muted">
                              {col.expectedUserEdge.toFixed(0)}% a tu favor
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1">
                              <span className="text-ink">
                                Tú ({scenarioColor === 'white' ? 'B' : 'N'}): {col.myGames} p. (
                                {col.myWins}V·{col.myDraws}T·{col.myLosses}D)
                              </span>
                              <span className="text-felt">{col.myScoreRate.toFixed(0)}%</span>
                            </div>
                            {renderWdlBar(
                              col.myWins,
                              col.myDraws,
                              col.myLosses,
                              `Tus resultados: ${col.myWins}V-${col.myDraws}T-${col.myLosses}D`
                            )}
                          </div>
                          <div>
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1">
                              <span className="text-ink truncate">
                                {rivalProfile.username}: {col.rivalGames} p. ({col.rivalWins}V·
                                {col.rivalDraws}T·{col.rivalLosses}D)
                              </span>
                              <span className="text-muted">
                                {col.rivalScoreRate.toFixed(0)}%
                              </span>
                            </div>
                            {renderWdlBar(
                              col.rivalWins,
                              col.rivalDraws,
                              col.rivalLosses,
                              `Resultados de ${rivalProfile.username}: ${col.rivalWins}V-${col.rivalDraws}T-${col.rivalLosses}D`
                            )}
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => onOpenLineInStudio(col.path, scenarioColor)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors"
                          >
                            Abrir en Estudio
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line text-xs font-medium text-muted">
                        <th className="pb-2.5 pr-3">Línea exacta y apertura</th>
                        <th className="pb-2.5 px-3 w-[195px]">
                          Tus resultados ({scenarioColor === 'white' ? 'Blancas' : 'Negras'})
                        </th>
                        <th className="pb-2.5 px-3 w-[195px]">
                          Resultados de {rivalProfile.username} (
                          {scenarioColor === 'white' ? 'Negras' : 'Blancas'})
                        </th>
                        <th className="pb-2.5 px-3 text-right">Pronóstico para ti</th>
                        <th className="pb-2.5 pl-3 text-right">Practicar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line text-xs">
                      {visibleCollisions.map((col) => {
                        const vMeta = VERDICT_META[col.verdict];
                        return (
                          <tr key={col.id} className="hover:bg-well transition-colors">
                            <td className="py-3 pr-3 min-w-[230px]">
                              <div className="font-mono text-xs font-semibold text-ink">
                                {col.movesText}
                              </div>
                              <div className="text-xs text-muted mt-0.5 truncate max-w-[340px]">
                                <span className="font-mono text-felt mr-1.5">{col.eco}</span>
                                {col.openingName}
                              </div>
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1">
                                <span className="text-ink">
                                  {col.myGames} p. ({col.myWins}V·{col.myDraws}T·{col.myLosses}D)
                                </span>
                                <span className="text-felt">{col.myScoreRate.toFixed(0)}%</span>
                              </div>
                              {renderWdlBar(
                                col.myWins,
                                col.myDraws,
                                col.myLosses,
                                `Tus resultados con ${
                                  scenarioColor === 'white' ? 'Blancas' : 'Negras'
                                }: ${col.myWins} victorias, ${col.myDraws} tablas, ${col.myLosses} derrotas (${col.myScoreRate.toFixed(
                                  1
                                )}% de puntos)`
                              )}
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1">
                                <span className="text-ink">
                                  {col.rivalGames} p. ({col.rivalWins}V·{col.rivalDraws}T·
                                  {col.rivalLosses}D)
                                </span>
                                <span className="text-muted">
                                  {col.rivalScoreRate.toFixed(0)}%
                                </span>
                              </div>
                              {renderWdlBar(
                                col.rivalWins,
                                col.rivalDraws,
                                col.rivalLosses,
                                `Resultados de ${rivalProfile.username} con ${
                                  scenarioColor === 'white' ? 'Negras' : 'Blancas'
                                }: ${col.rivalWins} victorias suyas, ${col.rivalDraws} tablas, ${
                                  col.rivalLosses
                                } derrotas suyas (${col.rivalScoreRate.toFixed(1)}% de puntos)`
                              )}
                            </td>

                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className={`font-semibold ${vMeta.textClass}`}>{vMeta.label}</div>
                              <div className="text-xs font-mono tabular-nums text-muted">
                                {col.expectedUserEdge.toFixed(0)}% a tu favor
                              </div>
                            </td>

                            <td className="py-3 pl-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onOpenLineInStudio(col.path, scenarioColor)}
                                title="Abrir esta variante exacta en el Estudio"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors"
                              >
                                Ver en tablero
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {filteredCollisions.length > 14 && (
              <div className="pt-2 border-t border-line flex items-center justify-between text-xs">
                <span className="text-muted font-mono tabular-nums">
                  Mostrando {visibleCollisions.length} de {filteredCollisions.length} variantes
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllCollisions((v) => !v)}
                  className="px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors"
                >
                  {showAllCollisions
                    ? 'Ver menos'
                    : `Ver todas (${filteredCollisions.length})`}
                </button>
              </div>
            )}
          </section>

          {/* Broader ECO Family Overlaps */}
          {activeScenario.ecoOverlaps.length > 0 && (
            <section className="bg-paper border border-line rounded-xl p-5 flex flex-col gap-4">
              <div className="pb-3 border-b border-line">
                <h3 className="text-base font-display font-bold text-ink">
                  Coincidencias por familia de apertura (ECO)
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  Agrupa todas las partidas bajo el mismo código ECO (≥2 partidas tuyas con{' '}
                  {scenarioColor === 'white' ? 'Blancas' : 'Negras'} y ≥2 de {rivalProfile.username}{' '}
                  con {scenarioColor === 'white' ? 'Negras' : 'Blancas'}), aunque cambie el orden exacto de jugadas.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeScenario.ecoOverlaps.slice(0, 8).map((ov) => {
                  const vMeta = VERDICT_META[ov.verdict];
                  return (
                    <div
                      key={ov.key}
                      className="p-4 rounded-xl bg-well border border-line flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono text-felt">{ov.eco}</span>
                            <span className={`font-semibold ${vMeta.textClass}`}>{vMeta.label}</span>
                          </div>
                          <div className="text-sm font-semibold text-ink truncate mt-0.5">
                            {ov.name}
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold tabular-nums text-ink shrink-0">
                          {ov.expectedUserEdge.toFixed(0)}% a tu favor
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between text-xs font-mono mb-1 text-muted">
                            <span>Tú ({ov.myColor === 'white' ? 'Blancas' : 'Negras'})</span>
                            <span>
                              {ov.myOpening.games} p. · {ov.myOpening.scoreRate.toFixed(0)}%
                            </span>
                          </div>
                          {renderWdlBar(
                            ov.myOpening.wins,
                            ov.myOpening.draws,
                            ov.myOpening.losses,
                            `Tus resultados en ${ov.name}: ${ov.myOpening.wins}V - ${ov.myOpening.draws}T - ${ov.myOpening.losses}D`
                          )}
                          <div className="mt-1 text-xs font-mono text-muted">
                            {ov.myOpening.wins}V · {ov.myOpening.draws}T · {ov.myOpening.losses}D
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-xs font-mono mb-1 text-muted">
                            <span>
                              {rivalProfile.username} (
                              {ov.rivalColor === 'white' ? 'Blancas' : 'Negras'})
                            </span>
                            <span>
                              {ov.rivalOpening.games} p. · {ov.rivalOpening.scoreRate.toFixed(0)}%
                            </span>
                          </div>
                          {renderWdlBar(
                            ov.rivalOpening.wins,
                            ov.rivalOpening.draws,
                            ov.rivalOpening.losses,
                            `Resultados de ${rivalProfile.username} en ${ov.name}: ${ov.rivalOpening.wins}V - ${ov.rivalOpening.draws}T - ${ov.rivalOpening.losses}D`
                          )}
                          <div className="mt-1 text-xs font-mono text-muted">
                            {ov.rivalOpening.wins}V · {ov.rivalOpening.draws}T ·{' '}
                            {ov.rivalOpening.losses}D
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
