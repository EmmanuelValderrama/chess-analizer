import React, { useEffect, useRef, useState } from 'react';
import { Plus, RotateCw, Trash2 } from 'lucide-react';
import type { NormalizedGame, Platform, PlayerProfile, ScoutTimeFilter } from '../types/chess';
import { parseGamesChunked } from '../utils/chessAnalytics';
import { startScoutStream } from '../utils/clientChessApi';
import { formatShares } from '../utils/repertoireDigest';
import { platformLabel, playerKey, type PlayerRef } from '../utils/storage';
import {
  addRivals,
  loadTournament,
  MAX_RIVALS,
  saveTournament,
  summarizeRival,
  type RatedClass,
  type RivalSummary,
  type Tournament,
} from '../utils/tournament';

const GAMES_PER_RIVAL = 200;

const TIME_OPTIONS: Array<[ScoutTimeFilter, string]> = [
  ['all', 'Todos los ritmos'],
  ['no_bullet', 'Todos menos bullet'],
  ['bullet', 'Bullet'],
  ['blitz', 'Blitz'],
  ['rapid', 'Rápidas'],
  ['classical', 'Clásicas'],
];

const CLASS_LABELS: Record<RatedClass, string> = {
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rápidas',
  classical: 'clásicas',
};

type SortKey = 'added' | 'rating' | 'white' | 'black';

function sortValue(summary: RivalSummary | null, key: SortKey): number {
  if (!summary) return Number.POSITIVE_INFINITY;
  if (key === 'rating') return -(summary.rating ?? 0);
  return key === 'white' ? summary.whiteScore : summary.blackScore;
}

interface TournamentViewProps {
  onScout: (player: PlayerRef) => void;
}

export const TournamentView: React.FC<TournamentViewProps> = ({ onScout }) => {
  const [tournament, setTournament] = useState<Tournament>(loadTournament);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [platform, setPlatform] = useState<Platform>('chesscom');
  const [sortKey, setSortKey] = useState<SortKey>('added');
  const [message, setMessage] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const firstRender = useRef(true);

  const { rivals, timeClass } = tournament;

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSaveFailed(!saveTournament(tournament));
  }, [tournament]);

  // De uno en uno: las plataformas limitan las descargas simultáneas.
  const next = rivals.find((r) => !r.summary && !errors[playerKey(r)]);
  const nextKey = next ? playerKey(next) : null;

  useEffect(() => {
    if (!next || !nextKey) return;
    let cancelled = false;
    let profile: PlayerProfile | null = null;
    const games: NormalizedGame[] = [];
    const fail = (reason: string) => {
      if (!cancelled) setErrors((prev) => ({ ...prev, [nextKey]: reason }));
    };

    const handle = startScoutStream(
      {
        username: next.username,
        platform: next.platform,
        timeClass,
        limit: GAMES_PER_RIVAL,
      },
      {
        onProfile: (payload) => {
          profile = payload.profile;
        },
        onGames: (payload) => {
          games.push(...payload.games);
        },
        onDone: async () => {
          if (cancelled) return;
          if (!profile || games.length === 0) {
            fail('Sin partidas en este ritmo');
            return;
          }
          const loaded = profile;
          try {
            const parsed = await parseGamesChunked(games, undefined, undefined, () => cancelled);
            if (cancelled) return;
            const summary = summarizeRival(loaded, games, parsed, Date.now());
            setTournament((prev) => ({
              ...prev,
              rivals: prev.rivals.map((r) =>
                playerKey(r) === nextKey ? { ...r, username: loaded.username, summary } : r
              ),
            }));
          } catch {
            fail('No se pudieron analizar sus partidas');
          }
        },
        onError: fail,
      }
    );
    return () => {
      cancelled = true;
      handle.close();
    };
  }, [nextKey, timeClass]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const result = addRivals(rivals, text, platform);
    setTournament((prev) => ({ ...prev, rivals: result.rivals }));
    setText('');
    setMessage(
      [
        result.invalid.length > 0 ? `Usuarios no válidos: ${result.invalid.join(', ')}.` : '',
        result.overflow > 0
          ? `Caben ${MAX_RIVALS} rivales; quedaron fuera ${result.overflow}.`
          : '',
      ]
        .filter(Boolean)
        .join(' ') || null
    );
  };

  const reload = (matches: (key: string) => boolean) => {
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => !matches(key))));
    setTournament((prev) => ({
      ...prev,
      rivals: prev.rivals.map((r) => (matches(playerKey(r)) ? { ...r, summary: null } : r)),
    }));
  };

  const remove = (key: string) => {
    setErrors(({ [key]: _removed, ...others }) => others);
    setTournament((prev) => ({
      ...prev,
      rivals: prev.rivals.filter((r) => playerKey(r) !== key),
    }));
  };

  const sorted =
    sortKey === 'added'
      ? rivals
      : [...rivals].sort((a, b) => {
          const left = sortValue(a.summary, sortKey);
          const right = sortValue(b.summary, sortKey);
          return left === right ? 0 : left < right ? -1 : 1;
        });
  const loadedCount = rivals.filter((r) => r.summary).length;

  return (
    <div className="flex flex-col gap-6 text-ink">
      <section className="bg-paper border border-line rounded-xl p-4 sm:p-6 flex flex-col gap-4">
        <div>
          <h2 className="text-xl font-display font-bold">Modo torneo</h2>
          <p className="mt-1 text-xs text-muted">
            Añade a tus posibles rivales y compáralos con sus últimas {GAMES_PER_RIVAL} partidas.
          </p>
        </div>

        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2.5">
          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as Platform)}
            aria-label="Plataforma"
            className="px-3 py-2.5 text-sm bg-paper border border-line rounded-xl"
          >
            <option value="chesscom">Chess.com</option>
            <option value="lichess">Lichess</option>
          </select>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            aria-label="Usuarios de tus rivales"
            placeholder="Uno o varios usuarios, separados por comas"
            className="flex-1 min-w-0 px-4 py-2.5 text-sm bg-well border border-line rounded-xl placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-felt hover:bg-felt-dark disabled:opacity-60 rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" />
            Añadir
          </button>
        </form>
        {message && (
          <p role="status" className="text-xs text-flag">
            {message}
          </p>
        )}
        {saveFailed && (
          <p role="alert" className="text-xs text-flag">
            El navegador no dejó guardar la lista: se perderá al cerrar la página.
          </p>
        )}
      </section>

      {rivals.length === 0 ? (
        <section className="bg-paper border border-line rounded-xl p-10 text-center text-sm text-muted">
          Todavía no hay rivales en la lista.
        </section>
      ) : (
        <section className="bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap gap-3">
              <label className="text-xs text-muted">
                Ritmo
                <select
                  value={timeClass}
                  onChange={(e) => {
                    const value = e.target.value as ScoutTimeFilter;
                    reload(() => true);
                    setTournament((prev) => ({ ...prev, timeClass: value }));
                  }}
                  className="mt-1 block px-3 py-2 text-sm text-ink bg-paper border border-line rounded-lg"
                >
                  {TIME_OPTIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-muted">
                Ordenar por
                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SortKey)}
                  className="mt-1 block px-3 py-2 text-sm text-ink bg-paper border border-line rounded-lg"
                >
                  <option value="added">Orden de la lista</option>
                  <option value="rating">Más Elo</option>
                  <option value="white">Más flojo con Blancas</option>
                  <option value="black">Más flojo con Negras</option>
                </select>
              </label>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted">
              <span role="status">
                {nextKey
                  ? `Analizando a ${next?.username} (${loadedCount} de ${rivals.length})`
                  : `${loadedCount} de ${rivals.length} analizados`}
              </span>
              <button
                type="button"
                onClick={() => reload(() => true)}
                disabled={Boolean(nextKey)}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-ink bg-well hover:bg-line border border-line rounded-lg disabled:opacity-45 transition-colors"
              >
                <RotateCw className={`w-3.5 h-3.5 ${nextKey ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>
          </div>

          <div className="relative overflow-x-auto border border-line rounded-lg">
            <table className="w-full min-w-[900px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-well text-muted border-b border-line">
                  <th className="py-2.5 px-3 font-medium">Rival</th>
                  <th className="py-2.5 px-3 font-medium">Elo</th>
                  <th className="py-2.5 px-3 font-medium">Con Blancas</th>
                  <th className="py-2.5 px-3 font-medium">Con Negras</th>
                  <th className="py-2.5 px-3 font-medium">Estilo</th>
                  <th className="py-2.5 px-3 font-medium">Punto débil</th>
                  <th className="py-2.5 px-3">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sorted.map((rival) => {
                  const key = playerKey(rival);
                  const summary = rival.summary;
                  return (
                    <tr key={key} className="align-top">
                      <td className="py-3 px-3">
                        <div className="text-sm font-semibold">
                          {summary?.title ? `${summary.title} ` : ''}
                          {rival.username}
                        </div>
                        <div className="text-muted">
                          {platformLabel(rival.platform)}
                          {summary ? ` · ${summary.games} partidas` : ''}
                        </div>
                      </td>
                      {summary ? (
                        <>
                          <td className="py-3 px-3 tabular-nums">
                            <div className="text-sm font-bold">{summary.rating ?? '—'}</div>
                            <div className="text-muted">{CLASS_LABELS[summary.ratingClass]}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-sm font-bold tabular-nums">
                              {summary.whiteGames > 0 ? `${summary.whiteScore.toFixed(0)}%` : '—'}
                            </div>
                            <div className="text-muted">
                              {formatShares(summary.repertoire.white.slice(0, 2))}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-sm font-bold tabular-nums">
                              {summary.blackGames > 0 ? `${summary.blackScore.toFixed(0)}%` : '—'}
                            </div>
                            {summary.repertoire.black.slice(0, 2).map((entry) => (
                              <div key={entry.against} className="text-muted">
                                1.{entry.against}: {formatShares(entry.replies.slice(0, 1))}
                              </div>
                            ))}
                          </td>
                          <td className="py-3 px-3">
                            {summary.style.map((trait) => (
                              <div key={trait}>{trait}</div>
                            ))}
                          </td>
                          <td className="py-3 px-3 max-w-[240px]">
                            {summary.weakPoints.length > 0
                              ? summary.weakPoints.map((point) => <div key={point}>{point}</div>)
                              : 'Nada claro en esta muestra'}
                          </td>
                        </>
                      ) : (
                        <td colSpan={5} className="py-3 px-3 text-muted">
                          {errors[key] ? (
                            <span className="text-flag">
                              {errors[key]}{' '}
                              <button
                                type="button"
                                onClick={() => reload((other) => other === key)}
                                className="font-semibold underline"
                              >
                                Reintentar
                              </button>
                            </span>
                          ) : key === nextKey ? (
                            'Descargando y analizando...'
                          ) : (
                            'En espera'
                          )}
                        </td>
                      )}
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onScout(rival)}
                            className="px-2.5 py-1.5 font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors whitespace-nowrap"
                          >
                            Ver informe
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(key)}
                            aria-label={`Quitar a ${rival.username} del torneo`}
                            className="p-2 text-muted hover:text-flag transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">
            El Elo es el del ritmo que más juega cada uno. Los de Chess.com y Lichess no son
            equivalentes.
          </p>
        </section>
      )}
    </div>
  );
};
