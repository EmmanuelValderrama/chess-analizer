import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  BookOpen,
  Bot,
  CircleHelp,
  NotebookPen,
  Medal,
  Crown,
  LayoutDashboard,
  List,
  Search,
  Swords,
  Users,
  RotateCw,
  Square,
  ChevronLeft,
  ChevronRight,
  History,
  X,
} from 'lucide-react';
import type {
  NormalizedGame,
  OpeningSummary,
  Platform,
  PlayerProfile,
  ScoutResponse,
  ScoutTimeFilter,
} from './types/chess';
import {
  buildOpeningTree,
  computeOpeningsSummary,
  computePsychologicalMetrics,
  parseGameFastForAnalytics,
  parseGamesChunked,
  type ParsedGameData,
} from './utils/chessAnalytics';
import { ChessBoard } from './components/ChessBoard';
import { ThemeToggle } from './components/ThemeToggle';
import { detectGambitsAndTraps } from './utils/gambitDetector';
import {
  analyzeEndgamesChunked,
  type EndgameSummaryReport,
} from './utils/endgameAnalytics';
import {
  analyzeTimeManagementChunked,
  type TimeManagementReport,
} from './utils/timeAnalytics';
import { startScoutStream, type ScoutStreamHandle } from './utils/clientChessApi';
import { buildSharedSearch, parseSharedSearch } from './utils/shareLink';
import { buildPreMatchPlan } from './utils/preMatchPlan';
import { digestRepertoire } from './utils/repertoireDigest';
import { useRivalPrep } from './utils/rivalPrep';
import { listDueReviews } from './utils/spacedReview';
import type { PlayerRef } from './utils/storage';
import { ErrorBoundary } from './components/ErrorBoundary';

// Cada pestaña se descarga al abrirla: la portada no necesita su código.
const PlayerOverview = lazy(() =>
  import('./components/PlayerOverview').then((m) => ({ default: m.PlayerOverview }))
);
const OpeningsReport = lazy(() =>
  import('./components/OpeningsReport').then((m) => ({ default: m.OpeningsReport }))
);
const EndgamesReport = lazy(() =>
  import('./components/EndgamesReport').then((m) => ({ default: m.EndgamesReport }))
);
const StudioWorkspace = lazy(() =>
  import('./components/StudioWorkspace').then((m) => ({ default: m.StudioWorkspace }))
);
const TwinMatch = lazy(() =>
  import('./components/TwinMatch').then((m) => ({ default: m.TwinMatch }))
);
const GamesTable = lazy(() =>
  import('./components/GamesTable').then((m) => ({ default: m.GamesTable }))
);
const RepertoireCrossView = lazy(() =>
  import('./components/RepertoireCrossView').then((m) => ({ default: m.RepertoireCrossView }))
);
const PreMatchQuiz = lazy(() =>
  import('./components/PreMatchQuiz').then((m) => ({ default: m.PreMatchQuiz }))
);
const PrepView = lazy(() =>
  import('./components/PrepView').then((m) => ({ default: m.PrepView }))
);
const RivalSheet = lazy(() =>
  import('./components/RivalSheet').then((m) => ({ default: m.RivalSheet }))
);
const TournamentView = lazy(() =>
  import('./components/TournamentView').then((m) => ({ default: m.TournamentView }))
);

type ActiveTab =
  | 'overview'
  | 'cross'
  | 'quiz'
  | 'openings'
  | 'endgames'
  | 'studio'
  | 'twin'
  | 'games'
  | 'prep'
  | 'sheet'
  | 'tournament';

interface QuickPlayer {
  username: string;
  platform: Platform;
}

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: ActiveTab; label: string; Icon: typeof Search }>;
}> = [
  {
    title: 'Conoce a tu rival',
    items: [
      { id: 'overview', label: 'Resumen', Icon: LayoutDashboard },
      { id: 'openings', label: 'Aperturas', Icon: BookOpen },
      { id: 'endgames', label: 'Finales', Icon: Crown },
      { id: 'games', label: 'Partidas', Icon: List },
    ],
  },
  {
    title: 'Prepárate',
    items: [
      { id: 'cross', label: 'Tú vs. rival', Icon: Users },
      { id: 'studio', label: 'Tablero', Icon: Swords },
      { id: 'quiz', label: 'Quiz', Icon: CircleHelp },
      { id: 'twin', label: 'Gemelo', Icon: Bot },
      { id: 'prep', label: 'Preparación', Icon: NotebookPen },
    ],
  },
  {
    title: 'Torneo',
    items: [{ id: 'tournament', label: 'Rivales', Icon: Medal }],
  },
];

interface StreamProgress {
  phase: 'connecting' | 'downloading' | 'parsing';
  fetchedCount: number;
  totalExpected: number;
  archiveIndex?: number;
  totalArchives?: number;
  parsedCount: number;
}

interface RecentOpponent {
  username: string;
  platform: Platform;
  rating?: number | null;
  lastSearchedAt: number;
}

const RECENT_OPPONENTS_KEY = 'jaquescout_recent_opponents_v1';

function loadRecentOpponents(): RecentOpponent[] {
  try {
    const raw = window.localStorage.getItem(RECENT_OPPONENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentOpponent =>
        Boolean(item) &&
        typeof item.username === 'string' &&
        (item.platform === 'chesscom' || item.platform === 'lichess')
    );
  } catch {
    return [];
  }
}

function saveRecentOpponents(items: RecentOpponent[]) {
  try {
    window.localStorage.setItem(RECENT_OPPONENTS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

const MY_PLAYER_KEY = 'jaquescout_my_player_v1';

function loadSavedMyPlayer(): { username: string; platform: Platform } {
  try {
    const raw = window.localStorage.getItem(MY_PLAYER_KEY);
    if (!raw) return { username: '', platform: 'chesscom' };
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.username === 'string' &&
      (parsed.platform === 'chesscom' || parsed.platform === 'lichess')
    ) {
      return { username: parsed.username, platform: parsed.platform };
    }
  } catch {
    // Ignore
  }
  return { username: '', platform: 'chesscom' };
}

function saveMyPlayer(username: string, platform: Platform) {
  try {
    window.localStorage.setItem(MY_PLAYER_KEY, JSON.stringify({ username, platform }));
  } catch {
    // Ignore
  }
}

const QUICK_PLAYERS: QuickPlayer[] = [
  { username: 'Hikaru', platform: 'chesscom' },
  { username: 'DanielNaroditsky', platform: 'chesscom' },
  { username: 'GothamChess', platform: 'chesscom' },
  { username: 'DrNykterstein', platform: 'lichess' },
  { username: 'penguingim1', platform: 'lichess' },
  { username: 'EricRosen', platform: 'lichess' },
];

const INTERRUPTED_NOTICE =
  'La descarga se interrumpió: el análisis usa solo las partidas recibidas hasta ese momento.';

function describeMissingArchives(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? 'No se pudo descargar 1 mes del historial: el análisis no incluye sus partidas.'
    : `No se pudieron descargar ${count} meses del historial: el análisis no incluye sus partidas.`;
}

const HERO_DEMO_FEN = 'r1bqkb1r/1p2pppp/p1np1n2/8/3NP3/2N1B3/PPP2PPP/R2QKB1R w KQkq - 2 7';

export default function App() {
  const [platform, setPlatform] = useState<Platform>('chesscom');
  const [username, setUsername] = useState('');
  const [timeClass, setTimeClass] = useState<ScoutTimeFilter>('all');
  // 0 = todas. Por defecto 1.000: suficientes para el informe y tardan segundos, no minutos.
  const [limit, setLimit] = useState<number>(1000);
  const [showSearch, setShowSearch] = useState<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<StreamProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Aviso de que el análisis se hizo con un historial incompleto.
  const [notice, setNotice] = useState<string | null>(null);
  const [scoutData, setScoutData] = useState<ScoutResponse | null>(null);
  const [parsedMap, setParsedMap] = useState<Map<string, ParsedGameData>>(new Map());

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  // Pestaña que se abrirá al terminar el análisis en curso.
  const nextTabRef = useRef<ActiveTab>('overview');
  const [sheetBackTab, setSheetBackTab] = useState<ActiveTab>('overview');
  const [homeView, setHomeView] = useState<'search' | 'tournament'>('search');
  const prepHandle = useRivalPrep(scoutData?.profile ?? null);
  const [selectedGame, setSelectedGame] = useState<NormalizedGame | null>(null);
  const [gamesOpponentFilter, setGamesOpponentFilter] = useState<string>('');
  const [studioInitGamePly, setStudioInitGamePly] = useState<number>(0);
  const [studioInitColor, setStudioInitColor] = useState<'white' | 'black'>('white');
  const [studioInitPath, setStudioInitPath] = useState<
    Array<{ san: string; fen: string; from: string; to: string }> | undefined
  >(undefined);

  const [endgameReport, setEndgameReport] = useState<EndgameSummaryReport | null>(null);
  const [endgameAnalyzing, setEndgameAnalyzing] = useState<boolean>(false);
  const [endgameProgress, setEndgameProgress] = useState<{ processed: number; total: number } | null>(
    null
  );
  const [timeReport, setTimeReport] = useState<TimeManagementReport | null>(null);
  const [timeAnalyzing, setTimeAnalyzing] = useState<boolean>(false);

  const [demoHistory, setDemoHistory] = useState<
    Array<{ fen: string; lastMove: { from: string; to: string } | null }>
  >([{ fen: HERO_DEMO_FEN, lastMove: { from: 'c1', to: 'e3' } }]);
  const [demoIndex, setDemoIndex] = useState<number>(0);

  const demoFen = demoHistory[demoIndex]?.fen ?? HERO_DEMO_FEN;
  const demoLastMove = demoHistory[demoIndex]?.lastMove ?? null;

  const [recentOpponents, setRecentOpponents] = useState<RecentOpponent[]>(() =>
    loadRecentOpponents()
  );
  const [showRecentDropdown, setShowRecentDropdown] = useState<boolean>(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<ScoutStreamHandle | null>(null);
  const activeRunIdRef = useRef<number>(0);
  const partialGamesRef = useRef<NormalizedGame[]>([]);
  const partialProfileRef = useRef<PlayerProfile | null>(null);
  const partialParsedMapRef = useRef<Map<string, ParsedGameData>>(new Map());
  const partialParseCursorRef = useRef<number>(0);
  const partialParseRunningRef = useRef<boolean>(false);

  const [savedMyPlayer, setSavedMyPlayer] = useState<{ username: string; platform: Platform }>(
    () => loadSavedMyPlayer()
  );
  const [myScoutData, setMyScoutData] = useState<ScoutResponse | null>(null);
  const [myParsedMap, setMyParsedMap] = useState<Map<string, ParsedGameData>>(new Map());
  const [myLoading, setMyLoading] = useState<boolean>(false);
  const [myProgressText, setMyProgressText] = useState<string | null>(null);
  const [myError, setMyError] = useState<string | null>(null);
  const myEventSourceRef = useRef<ScoutStreamHandle | null>(null);
  const myRunIdRef = useRef<number>(0);
  const myPartialGamesRef = useRef<NormalizedGame[]>([]);
  const myPartialProfileRef = useRef<PlayerProfile | null>(null);
  const myPartialParsedMapRef = useRef<Map<string, ParsedGameData>>(new Map());
  const myPartialParseCursorRef = useRef<number>(0);
  const myPartialParseRunningRef = useRef<boolean>(false);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(e.target as Node)) {
        setShowRecentDropdown(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const recordRecentOpponent = (profile: PlayerProfile) => {
    const rating =
      profile.ratings.blitz?.rating ??
      profile.ratings.rapid?.rating ??
      profile.ratings.bullet?.rating ??
      profile.ratings.classical?.rating ??
      null;
    setRecentOpponents((prev) => {
      const filtered = prev.filter(
        (item) =>
          !(
            item.platform === profile.platform &&
            item.username.toLowerCase() === profile.username.toLowerCase()
          )
      );
      const next: RecentOpponent[] = [
        {
          username: profile.username,
          platform: profile.platform,
          rating,
          lastSearchedAt: Date.now(),
        },
        ...filtered,
      ].slice(0, 10);
      saveRecentOpponents(next);
      return next;
    });
  };

  const removeRecentOpponent = (target: RecentOpponent) => {
    setRecentOpponents((prev) => {
      const next = prev.filter(
        (item) =>
          !(
            item.platform === target.platform &&
            item.username.toLowerCase() === target.username.toLowerCase()
          )
      );
      saveRecentOpponents(next);
      return next;
    });
  };

  const clearRecentOpponents = () => {
    setRecentOpponents([]);
    saveRecentOpponents([]);
    setShowRecentDropdown(false);
  };

  const pumpBackgroundParse = async (
    runId: number,
    gamesRef: React.MutableRefObject<NormalizedGame[]>,
    parsedMapRef: React.MutableRefObject<Map<string, ParsedGameData>>,
    cursorRef: React.MutableRefObject<number>,
    runningRef: React.MutableRefObject<boolean>,
    runIdRef: React.MutableRefObject<number>
  ) => {
    if (runningRef.current || runIdRef.current !== runId) return;
    runningRef.current = true;
    try {
      while (runIdRef.current === runId && cursorRef.current < gamesRef.current.length) {
        const sliceStart = performance.now();
        while (cursorRef.current < gamesRef.current.length) {
          const g = gamesRef.current[cursorRef.current++];
          if (g && !parsedMapRef.current.has(g.id)) {
            parsedMapRef.current.set(g.id, parseGameFastForAnalytics(g));
          }
          if ((cursorRef.current & 15) === 0 && performance.now() - sliceStart >= 8) {
            break;
          }
        }
        if (runIdRef.current === runId && cursorRef.current < gamesRef.current.length) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    } finally {
      runningRef.current = false;
    }
  };

  const finalizeAnalysis = async (
    runId: number,
    profile: PlayerProfile,
    collectedGames: NormalizedGame[],
    incompleteNotice: string | null = null
  ) => {
    if (activeRunIdRef.current !== runId) return;

    const orderedGames =
      collectedGames.length > 1
        ? [...collectedGames].sort((a, b) => b.endTime - a.endTime)
        : collectedGames;

    if (orderedGames.length === 0) {
      setError(
        `El jugador "${profile.username}" existe, pero no tiene partidas estándar en el ritmo seleccionado.`
      );
      setScoutData({
        profile,
        games: [],
        fetchedAt: Date.now(),
        sourceGameCount: 0,
      });
      setParsedMap(new Map());
      setLoading(false);
      setProgress(null);
      return;
    }

    setProgress((prev) => ({
      phase: 'parsing',
      fetchedCount: orderedGames.length,
      totalExpected: prev?.totalExpected || orderedGames.length,
      archiveIndex: prev?.archiveIndex,
      totalArchives: prev?.totalArchives,
      parsedCount: Math.min(orderedGames.length, partialParsedMapRef.current.size),
    }));

    const parsed = await parseGamesChunked(
      orderedGames,
      partialParsedMapRef.current,
      (done) => {
        if (activeRunIdRef.current !== runId) return;
        setProgress((prev) =>
          prev ? { ...prev, phase: 'parsing', parsedCount: done } : null
        );
      },
      () => activeRunIdRef.current !== runId
    );

    if (activeRunIdRef.current !== runId) return;

    recordRecentOpponent(profile);
    setNotice(incompleteNotice);

    setParsedMap(parsed);
    setScoutData({
      profile,
      games: orderedGames,
      fetchedAt: Date.now(),
      sourceGameCount: orderedGames.length,
    });
    setActiveTab(nextTabRef.current);
    setHomeView('search');
    setSelectedGame(null);
    setGamesOpponentFilter('');
    setStudioInitPath(undefined);
    setLoading(false);
    setProgress(null);
  };

  const handleStopAndAnalyzeLoaded = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    const profile = partialProfileRef.current;
    const collected = [...partialGamesRef.current];
    if (profile && collected.length > 0) {
      finalizeAnalysis(activeRunIdRef.current, profile, collected);
    } else {
      setLoading(false);
      setProgress(null);
    }
  };

  const runScout = async (
    targetUsername: string,
    targetPlatform: Platform,
    targetTimeClass: ScoutTimeFilter = timeClass,
    targetLimit: number = limit
  ) => {
    const clean = targetUsername.trim();
    if (!clean) {
      setError('Introduce el nombre de usuario de tu rival para comenzar.');
      searchInputRef.current?.focus();
      return;
    }

    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    const runId = Date.now();
    activeRunIdRef.current = runId;
    nextTabRef.current = 'overview';
    partialGamesRef.current = [];
    partialProfileRef.current = null;
    partialParsedMapRef.current = new Map();
    partialParseCursorRef.current = 0;
    partialParseRunningRef.current = false;

    setShowRecentDropdown(false);
    setShowSearch(false);
    setLoading(true);
    setError(null);
    setNotice(null);
    window.history.replaceState(
      null,
      '',
      buildSharedSearch({
        username: clean,
        platform: targetPlatform,
        timeClass: targetTimeClass,
        limit: targetLimit,
      })
    );
    setProgress({
      phase: 'connecting',
      fetchedCount: 0,
      totalExpected: targetLimit > 0 ? targetLimit : 0,
      parsedCount: 0,
    });

    const handle = startScoutStream(
      {
        platform: targetPlatform,
        username: clean,
        timeClass: targetTimeClass,
        limit: targetLimit,
      },
      {
        onProfile: (msg) => {
          if (activeRunIdRef.current !== runId) {
            handle.close();
            return;
          }
          partialProfileRef.current = msg.profile;
          setProgress({
            phase: 'downloading',
            fetchedCount: 0,
            totalExpected: msg.totalExpected || 0,
            archiveIndex: 0,
            totalArchives: msg.totalArchives,
            parsedCount: 0,
          });
        },
        onGames: (msg) => {
          if (activeRunIdRef.current !== runId) {
            handle.close();
            return;
          }
          if (msg.games.length > 0) {
            partialGamesRef.current.push(...msg.games);
            pumpBackgroundParse(
              runId,
              partialGamesRef,
              partialParsedMapRef,
              partialParseCursorRef,
              partialParseRunningRef,
              activeRunIdRef
            );
          }
          setProgress((prev) => ({
            phase: 'downloading',
            fetchedCount: partialGamesRef.current.length,
            totalExpected: msg.totalExpected || prev?.totalExpected || 0,
            archiveIndex: msg.archiveIndex ?? prev?.archiveIndex,
            totalArchives: msg.totalArchives ?? prev?.totalArchives,
            parsedCount: 0,
          }));
        },
        onDone: ({ failedArchives }) => {
          if (activeRunIdRef.current !== runId) return;
          eventSourceRef.current = null;
          if (partialProfileRef.current) {
            finalizeAnalysis(
              runId,
              partialProfileRef.current,
              [...partialGamesRef.current],
              describeMissingArchives(failedArchives)
            );
          } else {
            setLoading(false);
            setProgress(null);
          }
        },
        onError: (message) => {
          if (activeRunIdRef.current !== runId) return;
          eventSourceRef.current = null;
          if (partialProfileRef.current && partialGamesRef.current.length > 0) {
            finalizeAnalysis(
              runId,
              partialProfileRef.current,
              [...partialGamesRef.current],
              INTERRUPTED_NOTICE
            );
          } else {
            setError(message || 'No pudimos obtener los datos del jugador.');
            setLoading(false);
            setProgress(null);
          }
        },
      }
    );
    eventSourceRef.current = handle;
  };

  // Enlace compartido: lanza el análisis indicado en la URL al abrir la página.
  useEffect(() => {
    const shared = parseSharedSearch(window.location.search);
    if (!shared) return;
    setPlatform(shared.platform);
    setUsername(shared.username);
    setTimeClass(shared.timeClass);
    setLimit(shared.limit);
    runScout(shared.username, shared.platform, shared.timeClass, shared.limit);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runScout(username, platform, timeClass, limit);
  };

  const finalizeMyRepertoire = async (
    runId: number,
    profile: PlayerProfile,
    collectedGames: NormalizedGame[],
    incompleteNotice: string | null = null
  ) => {
    if (myRunIdRef.current !== runId) return;
    const orderedGames =
      collectedGames.length > 1
        ? [...collectedGames].sort((a, b) => b.endTime - a.endTime)
        : collectedGames;

    if (orderedGames.length === 0) {
      setMyError(
        `El usuario "${profile.username}" existe, pero no tiene partidas estándar en ese ritmo.`
      );
      setMyLoading(false);
      setMyProgressText(null);
      return;
    }

    setMyProgressText(`Analizando tus ${orderedGames.length.toLocaleString('es-ES')} partidas...`);
    const parsed = await parseGamesChunked(
      orderedGames,
      myPartialParsedMapRef.current,
      (done) => {
        if (myRunIdRef.current !== runId) return;
        setMyProgressText(
          `Analizando tu repertorio: ${done.toLocaleString('es-ES')} / ${orderedGames.length.toLocaleString('es-ES')} partidas`
        );
      },
      () => myRunIdRef.current !== runId
    );
    if (myRunIdRef.current !== runId) return;

    saveMyPlayer(profile.username, profile.platform);
    setMyError(incompleteNotice);
    setSavedMyPlayer({ username: profile.username, platform: profile.platform });
    setMyParsedMap(parsed);
    setMyScoutData({
      profile,
      games: orderedGames,
      fetchedAt: Date.now(),
      sourceGameCount: orderedGames.length,
    });
    setMyLoading(false);
    setMyProgressText(null);
  };

  const loadMyRepertoire = (
    targetUsername: string,
    targetPlatform: Platform,
    targetTimeClass: ScoutTimeFilter,
    targetLimit: number
  ) => {
    const clean = targetUsername.trim();
    if (!clean) return;

    if (myEventSourceRef.current) {
      myEventSourceRef.current.close();
      myEventSourceRef.current = null;
    }

    const runId = Date.now();
    myRunIdRef.current = runId;
    myPartialGamesRef.current = [];
    myPartialProfileRef.current = null;
    myPartialParsedMapRef.current = new Map();
    myPartialParseCursorRef.current = 0;
    myPartialParseRunningRef.current = false;

    setMyLoading(true);
    setMyError(null);
    setMyProgressText(`Conectando con ${targetPlatform === 'chesscom' ? 'Chess.com' : 'Lichess'}...`);

    const handle = startScoutStream(
      {
        platform: targetPlatform,
        username: clean,
        timeClass: targetTimeClass,
        limit: targetLimit,
      },
      {
        onProfile: (msg) => {
          if (myRunIdRef.current !== runId) {
            handle.close();
            return;
          }
          myPartialProfileRef.current = msg.profile;
          setMyProgressText(`Descargando partidas de ${msg.profile.username}...`);
        },
        onGames: (msg) => {
          if (myRunIdRef.current !== runId) {
            handle.close();
            return;
          }
          if (msg.games.length > 0) {
            myPartialGamesRef.current.push(...msg.games);
            pumpBackgroundParse(
              runId,
              myPartialGamesRef,
              myPartialParsedMapRef,
              myPartialParseCursorRef,
              myPartialParseRunningRef,
              myRunIdRef
            );
          }
          setMyProgressText(
            `Descargando tu historial: ${myPartialGamesRef.current.length.toLocaleString('es-ES')} partidas`
          );
        },
        onDone: ({ failedArchives }) => {
          if (myRunIdRef.current !== runId) return;
          myEventSourceRef.current = null;
          if (myPartialProfileRef.current) {
            finalizeMyRepertoire(
              runId,
              myPartialProfileRef.current,
              [...myPartialGamesRef.current],
              describeMissingArchives(failedArchives)
            );
          } else {
            setMyLoading(false);
            setMyProgressText(null);
          }
        },
        onError: (message) => {
          if (myRunIdRef.current !== runId) return;
          myEventSourceRef.current = null;
          if (myPartialProfileRef.current && myPartialGamesRef.current.length > 0) {
            finalizeMyRepertoire(
              runId,
              myPartialProfileRef.current,
              [...myPartialGamesRef.current],
              INTERRUPTED_NOTICE
            );
          } else {
            setMyError(message || 'No se pudo cargar tu historial.');
            setMyLoading(false);
            setMyProgressText(null);
          }
        },
      }
    );
    myEventSourceRef.current = handle;
  };

  const handleResetToSearch = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    // Invalida también un análisis en curso, que si no reaparecería al terminar.
    activeRunIdRef.current = 0;
    window.history.replaceState(null, '', window.location.pathname);
    setNotice(null);
    setHomeView('search');
    setShowSearch(false);
    setLoading(false);
    setProgress(null);
    setScoutData(null);
    setParsedMap(new Map());
    setError(null);
    setSelectedGame(null);
    setGamesOpponentFilter('');
    setStudioInitGamePly(0);
    setStudioInitPath(undefined);
    setEndgameReport(null);
    setEndgameAnalyzing(false);
    setEndgameProgress(null);
    setTimeReport(null);
    setTimeAnalyzing(false);
    setTimeout(() => searchInputRef.current?.focus(), 50);
  };

  useEffect(() => {
    if (!scoutData?.games || scoutData.games.length === 0) {
      setEndgameReport(null);
      setEndgameAnalyzing(false);
      setEndgameProgress(null);
      setTimeReport(null);
      setTimeAnalyzing(false);
      return;
    }

    let cancelled = false;
    setEndgameAnalyzing(true);
    setEndgameProgress({ processed: 0, total: scoutData.games.length });
    setTimeAnalyzing(true);

    analyzeEndgamesChunked(
      scoutData.games,
      (processed, total, partial) => {
        if (cancelled) return;
        setEndgameProgress({ processed, total });
        if (processed === total || processed % 90 === 0 || processed <= 45) {
          setEndgameReport(partial);
        }
      },
      () => cancelled
    ).then((finalReport) => {
      if (cancelled) return;
      setEndgameReport(finalReport);
      setEndgameAnalyzing(false);
      setEndgameProgress(null);
    });

    analyzeTimeManagementChunked(
      scoutData.games,
      (partialTime) => {
        if (cancelled) return;
        setTimeReport(partialTime);
      },
      () => cancelled
    ).then((finalTime) => {
      if (cancelled) return;
      setTimeReport(finalTime);
      setTimeAnalyzing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [scoutData]);

  const whiteTree = useMemo(() => {
    if (!scoutData?.games) return new Map();
    return buildOpeningTree(scoutData.games, parsedMap, 'white');
  }, [scoutData, parsedMap]);

  const blackTree = useMemo(() => {
    if (!scoutData?.games) return new Map();
    return buildOpeningTree(scoutData.games, parsedMap, 'black');
  }, [scoutData, parsedMap]);

  const openingsSummary = useMemo(() => {
    if (!scoutData?.games) {
      return { white: [], black: [], weaknesses: [], strengths: [] };
    }
    return computeOpeningsSummary(scoutData.games, parsedMap);
  }, [scoutData, parsedMap]);

  const myWhiteTree = useMemo(() => {
    if (!myScoutData?.games) return new Map();
    return buildOpeningTree(myScoutData.games, myParsedMap, 'white');
  }, [myScoutData, myParsedMap]);

  const myBlackTree = useMemo(() => {
    if (!myScoutData?.games) return new Map();
    return buildOpeningTree(myScoutData.games, myParsedMap, 'black');
  }, [myScoutData, myParsedMap]);

  const myOpeningsSummary = useMemo(() => {
    if (!myScoutData?.games) {
      return { white: [], black: [], weaknesses: [], strengths: [] };
    }
    return computeOpeningsSummary(myScoutData.games, myParsedMap);
  }, [myScoutData, myParsedMap]);

  const psychMetrics = useMemo(() => {
    if (!scoutData?.games) return null;
    return computePsychologicalMetrics(scoutData.games, parsedMap);
  }, [scoutData, parsedMap]);

  const repertoire = useMemo(
    () => digestRepertoire(whiteTree, blackTree),
    [whiteTree, blackTree]
  );

  const preMatchPlan = useMemo(() => {
    if (!scoutData || !psychMetrics) return [];
    return buildPreMatchPlan(
      scoutData.profile,
      psychMetrics,
      openingsSummary.weaknesses,
      openingsSummary.strengths
    );
  }, [scoutData, psychMetrics, openingsSummary]);

  const gambitsByRole = useMemo(() => {
    if (!scoutData?.games) {
      return {
        usedAsWhite: [],
        sufferedAsWhite: [],
        usedAsBlack: [],
        sufferedAsBlack: [],
      };
    }
    return detectGambitsAndTraps(scoutData.games, parsedMap);
  }, [scoutData, parsedMap]);

  const openLineInStudio = (sans: string[], rivalColor: 'white' | 'black') => {
    const chess = new Chess();
    const path: Array<{ san: string; fen: string; from: string; to: string }> = [];
    for (const san of sans) {
      try {
        const res = chess.move(san);
        if (!res) break;
        path.push({ san: res.san, fen: res.after, from: res.from, to: res.to });
      } catch {
        break;
      }
    }
    setSelectedGame(null);
    setStudioInitColor(rivalColor);
    setStudioInitPath(path);
    setActiveTab('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExploreOpening = (opening: OpeningSummary) =>
    openLineInStudio(opening.sampleMoves, opening.color);

  const handleWatchGame = (game: NormalizedGame) => {
    setStudioInitGamePly(0);
    setSelectedGame(game);
    setActiveTab('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInspectEndgameInStudio = (game: NormalizedGame, entryPly: number) => {
    setStudioInitGamePly(entryPly);
    setSelectedGame(game);
    setActiveTab('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectGameById = (gameId: string) => {
    const found = scoutData?.games.find((g) => g.id === gameId);
    if (found) {
      handleWatchGame(found);
    }
  };

  const hasDossier = Boolean(scoutData && scoutData.games.length > 0 && psychMetrics);

  const filteredRecent = useMemo(() => {
    const q = username.trim().toLowerCase();
    if (!q) return recentOpponents;
    return recentOpponents.filter((r) => r.username.toLowerCase().includes(q));
  }, [recentOpponents, username]);

  const handleSelectPlayer = (item: QuickPlayer) => {
    setShowRecentDropdown(false);
    setPlatform(item.platform);
    setUsername(item.username);
    runScout(item.username, item.platform, timeClass, limit);
  };

  const scoutPlayer = (player: PlayerRef) => {
    setHomeView('search');
    handleSelectPlayer(player);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSheet = (from: ActiveTab) => {
    setSheetBackTab(from);
    setActiveTab('sheet');
    window.scrollTo({ top: 0 });
  };

  const renderRecentDropdown = () => {
    if (!showRecentDropdown || filteredRecent.length === 0) return null;
    return (
      <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-paper border border-line rounded-xl shadow-xl overflow-hidden">
        <div className="px-3 py-2 bg-well border-b border-line flex items-center justify-between text-xs text-muted">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <History className="w-3 h-3 text-felt" />
            Oponentes recientes
          </span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={clearRecentOpponents}
            className="text-muted hover:text-flag transition-colors"
          >
            Limpiar
          </button>
        </div>
        <div className="max-h-60 overflow-y-auto divide-y divide-line">
          {filteredRecent.map((item) => (
            <div
              key={`${item.platform}-${item.username.toLowerCase()}`}
              className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-well transition-colors"
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelectPlayer(item)}
                className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="text-xs font-semibold text-ink truncate">
                    {item.username}
                  </span>
                  <span className="text-xs text-felt shrink-0">
                    {item.platform === 'chesscom' ? 'Chess.com' : 'Lichess'}
                  </span>
                </div>
                {item.rating ? (
                  <span className="text-xs font-mono tabular-nums text-muted shrink-0">
                    {item.rating}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  removeRecentOpponent(item);
                }}
                aria-label={`Quitar a ${item.username} de recientes`}
                className="p-1 text-muted hover:text-flag transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  };

  useEffect(() => {
    if (hasDossier) return;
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
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setDemoIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setDemoIndex((i) => Math.min(demoHistory.length - 1, i + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasDossier, demoHistory.length]);

  const renderProgressBanner = () => {
    if (!loading || !progress) return null;
    const pct =
      progress.phase === 'parsing' && progress.fetchedCount > 0
        ? Math.min(100, Math.round((progress.parsedCount / progress.fetchedCount) * 100))
        : progress.totalArchives && progress.totalArchives > 0 && progress.archiveIndex !== undefined
        ? Math.min(100, Math.round((progress.archiveIndex / progress.totalArchives) * 100))
        : progress.totalExpected > 0
        ? Math.min(100, Math.round((progress.fetchedCount / progress.totalExpected) * 100))
        : 0;

    return (
      <div className="bg-paper text-ink rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-ink">
            <RotateCw className="w-4 h-4 text-felt animate-spin shrink-0" />
            {progress.phase === 'connecting' && <span>Conectando con la plataforma...</span>}
            {progress.phase === 'downloading' && (
              <span>
                Descargando historial:{' '}
                <span className="font-mono font-semibold tabular-nums text-felt">
                  {progress.fetchedCount.toLocaleString('es-ES')}
                </span>{' '}
                partidas encontradas
                {progress.totalArchives
                  ? ` (mes ${progress.archiveIndex ?? 0} de ${progress.totalArchives})`
                  : progress.totalExpected > 0
                  ? ` de ~${progress.totalExpected.toLocaleString('es-ES')}`
                  : ''}
              </span>
            )}
            {progress.phase === 'parsing' && (
              <span>
                Analizando aperturas y relojes:{' '}
                <span className="font-mono font-semibold tabular-nums text-felt">
                  {progress.parsedCount.toLocaleString('es-ES')}
                </span>{' '}
                / {progress.fetchedCount.toLocaleString('es-ES')} partidas
              </span>
            )}
          </div>

          {progress.phase === 'downloading' && progress.fetchedCount >= 20 && (
            <button
              type="button"
              onClick={handleStopAndAnalyzeLoaded}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3 h-3 fill-current" />
              Analizar las {progress.fetchedCount.toLocaleString('es-ES')} cargadas
            </button>
          )}
        </div>

        <div className="h-2 w-full rounded-full overflow-hidden bg-well">
          <div
            style={{ width: `${Math.max(4, pct)}%` }}
            className="h-full bg-felt transition-all duration-200"
          />
        </div>
      </div>
    );
  };

  const renderSearchForm = () => (
    <form
      onSubmit={handleSubmit}
      className="bg-paper text-ink rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="flex p-1 bg-well rounded-xl shrink-0" role="group" aria-label="Plataforma">
          {(['chesscom', 'lichess'] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={platform === p}
              onClick={() => setPlatform(p)}
              className={`flex-1 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors ${
                platform === p ? 'bg-felt text-white' : 'text-muted hover:text-ink'
              }`}
            >
              {p === 'chesscom' ? 'Chess.com' : 'Lichess'}
            </button>
          ))}
        </div>

        <div ref={searchWrapperRef} className="relative flex-1 min-w-0">
          <Search className="w-5 h-5 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Usuario de tu rival"
            value={username}
            onFocus={() => setShowRecentDropdown(true)}
            onChange={(e) => {
              setUsername(e.target.value);
              setShowRecentDropdown(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setShowRecentDropdown(false);
            }}
            placeholder="Usuario de tu rival"
            className="w-full h-full min-h-12 pl-11 pr-4 text-base bg-well border border-line rounded-xl placeholder:text-muted focus:outline-none focus:border-felt focus:ring-2 focus:ring-felt/25"
          />
          {renderRecentDropdown()}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
        <label className="flex-1 text-xs text-muted">
          Partidas
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="mt-1 block w-full px-3 py-2.5 text-sm text-ink bg-paper border border-line rounded-xl"
          >
            <option value={100}>Últimas 100</option>
            <option value={300}>Últimas 300</option>
            <option value={1000}>Últimas 1.000</option>
            <option value={3000}>Últimas 3.000</option>
            <option value={10000}>Últimas 10.000</option>
            <option value={25000}>Últimas 25.000</option>
            <option value={0}>Todas (puede tardar)</option>
          </select>
        </label>
        <label className="flex-1 text-xs text-muted">
          Ritmo
          <select
            value={timeClass}
            onChange={(e) => setTimeClass(e.target.value as ScoutTimeFilter)}
            className="mt-1 block w-full px-3 py-2.5 text-sm text-ink bg-paper border border-line rounded-xl"
          >
            <option value="all">Todos</option>
            <option value="no_bullet">Todos menos bullet</option>
            <option value="bullet">Bullet</option>
            <option value="blitz">Blitz</option>
            <option value="rapid">Rápidas</option>
            <option value="classical">Clásicas</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-2.5 text-base font-semibold text-white bg-felt hover:bg-felt-dark disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap"
        >
          {loading ? 'Analizando...' : 'Analizar rival'}
        </button>
      </div>

      {error && (
        <div role="alert" className="px-4 py-3 text-sm text-flag bg-flag/8 rounded-xl">
          {error}
        </div>
      )}
    </form>
  );

  const goToTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0 });
  };

  const renderPlayerChips = () => {
    const players = recentOpponents.length > 0 ? recentOpponents.slice(0, 6) : QUICK_PLAYERS;
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-white/85">
        <span className="mr-1">{recentOpponents.length > 0 ? 'Recientes:' : 'Prueba con:'}</span>
        {players.map((p) => (
          <button
            key={`${p.platform}-${p.username}`}
            type="button"
            disabled={loading}
            title={p.platform === 'chesscom' ? 'Chess.com' : 'Lichess'}
            onClick={() => handleSelectPlayer(p)}
            className="px-3 py-1.5 font-semibold text-white bg-white/12 hover:bg-white/25 rounded-lg transition-colors disabled:opacity-50"
          >
            {p.username}
          </button>
        ))}
      </div>
    );
  };

  const renderDueReviews = () => {
    const reviews = listDueReviews(Date.now());
    if (reviews.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-white/85">
        <span className="mr-1">Para repasar hoy:</span>
        {reviews.slice(0, 5).map((review) => (
          <button
            key={`${review.platform}-${review.username}`}
            type="button"
            onClick={() => {
              handleSelectPlayer(review);
              nextTabRef.current = 'quiz';
            }}
            className="px-3 py-1.5 font-semibold text-[#17281f] bg-brass hover:bg-white rounded-lg transition-colors"
          >
            {review.username} ({review.due})
          </button>
        ))}
      </div>
    );
  };

  if (!hasDossier && homeView === 'tournament') {
    return (
      <div className="min-h-screen">
        <header className="bg-table text-white">
          <div className="w-full max-w-[1240px] mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setHomeView('search')}
              title="Volver al inicio"
              className="text-2xl font-display font-bold"
            >
              JaqueScout
            </button>
            <ThemeToggle />
          </div>
        </header>
        <main className="w-full max-w-[1240px] mx-auto px-3 sm:px-8 py-4 sm:py-8">
          <ErrorBoundary>
            <Suspense
              fallback={
                <div role="status" className="py-16 text-center text-sm text-muted">
                  Cargando torneo...
                </div>
              }
            >
              <TournamentView onScout={scoutPlayer} />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    );
  }

  if (!hasDossier) {
    return (
      <div className="min-h-screen bg-table text-white flex flex-col">
        <header className="w-full max-w-[1240px] mx-auto px-4 sm:px-8 pt-6 flex items-center justify-between gap-3">
          <span className="text-2xl font-display font-bold">JaqueScout</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => setHomeView('tournament')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-white/12 hover:bg-white/25 rounded-xl transition-colors disabled:opacity-50"
            >
              <Medal className="w-4 h-4" />
              Modo torneo
            </button>
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-8 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-10 lg:gap-16 items-center">
          <div className="flex flex-col gap-6 min-w-0">
            <div>
              <h1 className="text-[2.6rem] sm:text-6xl font-display font-bold leading-[1.02] text-balance">
                Conoce a tu rival antes de sentarte a jugar
              </h1>
              <p className="mt-4 text-lg text-white/85 max-w-[52ch]">
                Escribe su usuario y te decimos qué aperturas juega, dónde falla y cómo ganarle.
              </p>
            </div>
            {renderSearchForm()}
            {renderProgressBanner()}
            {!loading && renderDueReviews()}
            {!loading && renderPlayerChips()}
          </div>

          <div className="min-w-0 w-full max-w-[560px] mx-auto">
            <ChessBoard
              fen={demoFen}
              orientation="white"
              lastMove={demoLastMove}
              interactive={true}
              onMoveAttempt={(from, to, _san, nextFen) => {
                setDemoHistory((prev) => [
                  ...prev.slice(0, demoIndex + 1),
                  { fen: nextFen, lastMove: { from, to } },
                ]);
                setDemoIndex((i) => i + 1);
              }}
            />
            <div className="mt-3 flex items-center justify-between gap-3 text-sm text-white/85">
              <span>Siciliana Najdorf. Mueve las piezas.</span>
              {demoHistory.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDemoIndex((i) => Math.max(0, i - 1))}
                    disabled={demoIndex === 0}
                    aria-label="Jugada anterior"
                    className="p-2 hover:bg-white/15 rounded-lg disabled:opacity-35"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoIndex((i) => Math.min(demoHistory.length - 1, i + 1))}
                    disabled={demoIndex >= demoHistory.length - 1}
                    aria-label="Jugada siguiente"
                    className="p-2 hover:bg-white/15 rounded-lg disabled:opacity-35"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </main>

        <footer className="w-full max-w-[1240px] mx-auto px-4 sm:px-8 pb-6 text-sm text-white/75">
          Usa las partidas públicas de Chess.com y Lichess. No necesitas cuenta.
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)] print:block">
      <aside className="print:hidden bg-table text-white lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto px-4 lg:px-5 py-3 lg:py-6 flex flex-col gap-3 lg:gap-7">
        <div className="flex lg:flex-col items-center lg:items-stretch justify-between gap-3">
          <button
            type="button"
            onClick={handleResetToSearch}
            title="Volver al inicio"
            className="text-left text-xl lg:text-2xl font-display font-bold"
          >
            JaqueScout
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-expanded={showSearch}
              onClick={() => setShowSearch((v) => !v)}
              className="px-4 py-2.5 text-sm font-semibold text-[#17281f] bg-brass hover:bg-white rounded-xl transition-colors lg:flex-1"
            >
              Cambiar rival
            </button>
            <ThemeToggle />
          </div>
        </div>

        <nav aria-label="Secciones" className="grid grid-cols-4 lg:flex lg:flex-col gap-1">
          {NAV_GROUPS.map((group) => (
            <React.Fragment key={group.title}>
              <h2 className="hidden lg:block px-3 pt-3 pb-1 text-sm text-white/75">{group.title}</h2>
              {group.items.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={activeTab === id ? 'page' : undefined}
                  onClick={() => goToTab(id)}
                  className={`flex flex-col lg:flex-row items-center gap-1 lg:gap-3 px-1 lg:px-3 py-2 lg:py-2.5 text-xs lg:text-base font-semibold rounded-xl transition-colors ${
                    activeTab === id
                      ? 'bg-paper text-felt'
                      : 'text-white/90 hover:bg-white/12'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {label}
                </button>
              ))}
            </React.Fragment>
          ))}
        </nav>
      </aside>

      <main className="min-w-0 w-full max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 print:p-0">
        {showSearch && <div className="mb-6">{renderSearchForm()}</div>}

        {/* Live streaming progress when refreshing inside an existing dossier */}
        {renderProgressBanner()}

        {/* Inline error on populated workspace */}
        {error && !showSearch && (
          <div
            role="alert"
            className="mb-6 px-4 py-3 text-xs text-ink bg-flag/15 border border-flag/40 rounded-lg"
          >
            {error}
          </div>
        )}

        {!loading && notice && (
          <div
            role="status"
            className="mb-6 px-4 py-3 text-xs text-ink bg-felt/12 border border-felt/40 rounded-lg"
          >
            {notice}
          </div>
        )}

        {/* Populated Dossier Views */}
        {!loading && hasDossier && scoutData && psychMetrics && (
          <ErrorBoundary resetKey={activeTab}>
          <Suspense
            fallback={
              <div role="status" className="py-16 text-center text-sm text-muted">
                Cargando sección...
              </div>
            }
          >
            {activeTab === 'overview' && (
              <PlayerOverview
                profile={scoutData.profile}
                games={scoutData.games}
                parsedMap={parsedMap}
                metrics={psychMetrics}
                weaknesses={openingsSummary.weaknesses}
                strengths={openingsSummary.strengths}
                gambits={gambitsByRole}
                timeReport={timeReport}
                timeAnalyzing={timeAnalyzing}
                analyzedCount={scoutData.games.length}
                prepHandle={prepHandle}
                onOpenSheet={() => openSheet('overview')}
                onExploreOpening={handleExploreOpening}
                onWatchGame={handleWatchGame}
                onScoutOpponent={(oppUsername, oppPlatform) => {
                  setPlatform(oppPlatform);
                  setUsername(oppUsername);
                  runScout(oppUsername, oppPlatform, timeClass, limit);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onFilterGamesByOpponent={(oppName) => {
                  setGamesOpponentFilter(oppName);
                  setActiveTab('games');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onPlayTwin={() => {
                  setActiveTab('twin');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenQuiz={() => {
                  setActiveTab('quiz');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeTab === 'cross' && (
              <RepertoireCrossView
                rivalProfile={scoutData.profile}
                rivalGames={scoutData.games}
                rivalWhiteTree={whiteTree}
                rivalBlackTree={blackTree}
                rivalOpenings={openingsSummary}
                myProfile={myScoutData?.profile ?? null}
                myGames={myScoutData?.games ?? []}
                myWhiteTree={myWhiteTree}
                myBlackTree={myBlackTree}
                myOpenings={myOpeningsSummary}
                myLoading={myLoading}
                myProgressText={myProgressText}
                myError={myError}
                savedMyUsername={savedMyPlayer.username}
                savedMyPlatform={savedMyPlayer.platform}
                onLoadMyRepertoire={loadMyRepertoire}
                onOpenLineInStudio={(path, userColor) => {
                  setSelectedGame(null);
                  setStudioInitColor(userColor === 'white' ? 'black' : 'white');
                  setStudioInitPath(path);
                  setActiveTab('studio');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onWatchGame={handleWatchGame}
              />
            )}

            {activeTab === 'quiz' && (
              <PreMatchQuiz
                profile={scoutData.profile}
                games={scoutData.games}
                parsedMap={parsedMap}
                gambits={gambitsByRole}
                weaknesses={openingsSummary.weaknesses}
                whiteTree={whiteTree}
                blackTree={blackTree}
                onInspectGameInStudio={handleInspectEndgameInStudio}
                onPlayTwin={() => {
                  setActiveTab('twin');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeTab === 'openings' && (
              <OpeningsReport
                playerUsername={scoutData.profile.username}
                whiteOpenings={openingsSummary.white}
                blackOpenings={openingsSummary.black}
                onExploreOpening={handleExploreOpening}
              />
            )}

            {activeTab === 'endgames' && (
              <EndgamesReport
                playerUsername={scoutData.profile.username}
                report={endgameReport}
                analyzing={endgameAnalyzing}
                progress={endgameProgress}
                onInspectEndgameInStudio={handleInspectEndgameInStudio}
              />
            )}

            {activeTab === 'studio' && (
              <StudioWorkspace
                playerUsername={scoutData.profile.username}
                whiteTree={whiteTree}
                blackTree={blackTree}
                selectedGame={selectedGame}
                parsedMap={parsedMap}
                initialRepertoireColor={studioInitColor}
                initialPath={studioInitPath}
                initialGamePly={studioInitGamePly}
                prepHandle={prepHandle}
                onClearSelectedGame={() => {
                  setSelectedGame(null);
                  setStudioInitGamePly(0);
                }}
                onSelectGameById={handleSelectGameById}
              />
            )}

            {activeTab === 'twin' && (
              <TwinMatch
                profile={scoutData.profile}
                whiteTree={whiteTree}
                blackTree={blackTree}
                onOpenInStudio={(playedMoves, twinColor) => {
                  setSelectedGame(null);
                  setStudioInitColor(twinColor);
                  setStudioInitPath(playedMoves);
                  setActiveTab('studio');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {activeTab === 'prep' && (
              <PrepView
                rivalName={scoutData.profile.username}
                plan={preMatchPlan}
                prepHandle={prepHandle}
                onOpenLine={(line) => openLineInStudio(line.moves, line.rivalColor)}
                onOpenStudio={() => goToTab('studio')}
                onOpenPlan={() => goToTab('overview')}
                onOpenSheet={() => openSheet('prep')}
              />
            )}

            {activeTab === 'sheet' && (
              <RivalSheet
                profile={scoutData.profile}
                gamesCount={scoutData.games.length}
                metrics={psychMetrics}
                weaknesses={openingsSummary.weaknesses}
                strengths={openingsSummary.strengths}
                gambits={gambitsByRole}
                repertoire={repertoire}
                plan={preMatchPlan}
                prep={prepHandle.prep}
                onBack={() => goToTab(sheetBackTab)}
              />
            )}

            {activeTab === 'tournament' && <TournamentView onScout={scoutPlayer} />}

            {activeTab === 'games' && (
              <GamesTable
                games={scoutData.games}
                playerUsername={scoutData.profile.username}
                platform={scoutData.profile.platform}
                initialSearchFilter={gamesOpponentFilter}
                onWatchGame={handleWatchGame}
              />
            )}
          </Suspense>
          </ErrorBoundary>
        )}
      </main>

    </div>
  );
}
