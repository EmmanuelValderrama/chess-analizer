import React, { useEffect, useMemo, useState } from 'react';
import { Check, Download, ExternalLink, Play, Search } from 'lucide-react';
import type { GameResult, NormalizedGame, Platform } from '../types/chess';
import { translateOpeningName } from '../utils/ecoNamesEs';
import { downloadOpponentPgn } from '../utils/pgnExport';

interface GamesTableProps {
  games: NormalizedGame[];
  playerUsername: string;
  platform?: Platform;
  initialSearchFilter?: string;
  onWatchGame: (game: NormalizedGame) => void;
}

const TERMINATION_LABELS: Record<string, string> = {
  checkmate: 'Jaque mate',
  resign: 'Abandono',
  timeout: 'Tiempo',
  draw: 'Tablas',
  abandoned: 'Desconexión',
  other: 'Finalizada',
};

const SPEED_LABELS: Record<string, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rápida',
  classical: 'Clásica',
};

export const GamesTable: React.FC<GamesTableProps> = ({
  games,
  playerUsername,
  platform,
  initialSearchFilter = '',
  onWatchGame,
}) => {
  const [resultFilter, setResultFilter] = useState<'all' | GameResult>('all');
  const [colorFilter, setColorFilter] = useState<'all' | 'white' | 'black'>('all');
  const [searchText, setSearchText] = useState(initialSearchFilter);
  const [page, setPage] = useState(0);
  const [exportedTag, setExportedTag] = useState<'all' | 'filtered' | null>(null);
  const pageSize = 100;

  useEffect(() => {
    setSearchText(initialSearchFilter);
  }, [initialSearchFilter]);

  useEffect(() => {
    setPage(0);
  }, [games, resultFilter, colorFilter, searchText]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return games.filter((g) => {
      if (resultFilter !== 'all' && g.result !== resultFilter) return false;
      if (colorFilter !== 'all' && g.playerColor !== colorFilter) return false;
      if (q) {
        const openingEs = translateOpeningName(g.openingName).toLowerCase();
        if (
          !g.opponentName.toLowerCase().includes(q) &&
          !openingEs.includes(q) &&
          !g.eco.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [games, resultFilter, colorFilter, searchText]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginatedRows = useMemo(
    () => filtered.slice(page * pageSize, (page + 1) * pageSize),
    [filtered, page]
  );

  const formatDate = (ts: number) => {
    return new Date(ts * 1000).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
    });
  };

  return (
    <div className="bg-paper border border-line rounded-xl p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-line">
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
            {(['all', 'win', 'draw', 'loss'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setResultFilter(r)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  resultFilter === r
                    ? 'bg-felt text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {r === 'all' ? 'Todas' : r === 'win' ? 'Victorias' : r === 'draw' ? 'Tablas' : 'Derrotas'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-well rounded-lg border border-line overflow-x-auto no-scrollbar max-w-full">
            {(['all', 'white', 'black'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColorFilter(c)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 max-w-[200px] truncate ${
                  colorFilter === c
                    ? 'bg-felt text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {c === 'all'
                  ? 'Ambos colores'
                  : c === 'white'
                  ? `${playerUsername} · Blancas`
                  : `${playerUsername} · Negras`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-64">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar rival, apertura o ECO..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-well border border-line rounded-lg text-ink placeholder:text-muted focus:outline-none focus:border-felt"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {filtered.length > 0 && filtered.length < games.length && (
              <button
                type="button"
                onClick={() => {
                  const count = downloadOpponentPgn(filtered, playerUsername, platform, 'filtradas');
                  if (count > 0) {
                    setExportedTag('filtered');
                    window.setTimeout(() => setExportedTag(null), 2500);
                  }
                }}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink bg-well hover:bg-line border border-felt/35 rounded-lg transition-colors whitespace-nowrap"
                title="Descargar solo las partidas filtradas en un archivo .pgn"
              >
                {exportedTag === 'filtered' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-felt" />
                    Filtradas ({filtered.length.toLocaleString('es-ES')})
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-felt" />
                    Filtradas ({filtered.length.toLocaleString('es-ES')})
                  </>
                )}
              </button>
            )}

            {games.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const count = downloadOpponentPgn(games, playerUsername, platform);
                  if (count > 0) {
                    setExportedTag('all');
                    window.setTimeout(() => setExportedTag(null), 2500);
                  }
                }}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors whitespace-nowrap"
                title={`Descargar todas las ${games.length.toLocaleString('es-ES')} partidas cargadas de ${playerUsername} en un archivo .pgn`}
              >
                {exportedTag === 'all' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    PGN descargado
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    Descargar PGN ({games.length.toLocaleString('es-ES')})
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted">
          No hay partidas que coincidan con los filtros seleccionados.
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="md:hidden flex flex-col divide-y divide-line">
            {paginatedRows.map((g) => (
              <div
                key={g.id}
                onClick={() => onWatchGame(g)}
                className="py-3 flex flex-col gap-2 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`font-semibold ${
                        g.result === 'win'
                          ? 'text-felt'
                          : g.result === 'loss'
                          ? 'text-flag'
                          : 'text-ink'
                      }`}
                    >
                      {g.result === 'win' ? 'Victoria' : g.result === 'loss' ? 'Derrota' : 'Tablas'}
                    </span>
                    <span className="text-muted truncate">
                      · {SPEED_LABELS[g.timeClass] || g.timeClass} {g.timeControl}
                    </span>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-muted shrink-0">
                    {formatDate(g.endTime)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink truncate">
                    {g.playerColor === 'white' ? 'Blancas' : 'Negras'} ({g.playerRating}) vs{' '}
                    <strong className="text-ink">{g.opponentName}</strong> ({g.opponentRating})
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-muted truncate">
                    <span className="font-mono text-felt mr-1.5">{g.eco}</span>
                    {translateOpeningName(g.openingName)}
                  </div>
                  <div className="inline-flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onWatchGame(g);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-md transition-colors"
                    >
                      <Play className="w-3 h-3" />
                      Ver
                    </button>
                    <a
                      href={g.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="p-1 text-muted hover:text-ink"
                      title="Abrir en plataforma original"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[860px] text-left border-collapse">
              <thead>
                <tr className="border-b border-line text-xs font-medium text-muted">
                  <th className="py-2.5 px-2">Fecha</th>
                  <th className="py-2.5 px-2">Ritmo</th>
                  <th className="py-2.5 px-2">Su color</th>
                  <th className="py-2.5 px-2">Rival</th>
                  <th className="py-2.5 px-2">Apertura</th>
                  <th className="py-2.5 px-2">Resultado</th>
                  <th className="py-2.5 px-2 text-right">Tablero</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {paginatedRows.map((g) => (
                  <tr
                    key={g.id}
                    onClick={() => onWatchGame(g)}
                    className="hover:bg-line/55 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-2 font-mono tabular-nums text-muted whitespace-nowrap">
                      {formatDate(g.endTime)}
                    </td>
                    <td className="py-2.5 px-2 text-ink whitespace-nowrap">
                      {SPEED_LABELS[g.timeClass] || g.timeClass}{' '}
                      <span className="font-mono text-muted">{g.timeControl}</span>
                    </td>
                    <td className="py-2.5 px-2 text-ink whitespace-nowrap">
                      {g.playerColor === 'white' ? 'Blancas' : 'Negras'}{' '}
                      <span className="font-mono tabular-nums text-muted">
                        ({g.playerRating})
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-ink font-medium whitespace-nowrap">
                      {g.opponentName}{' '}
                      <span className="font-mono tabular-nums text-muted font-normal">
                        ({g.opponentRating})
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-ink w-full max-w-0 truncate">
                      <span className="font-mono text-felt mr-1.5">{g.eco}</span>
                      {translateOpeningName(g.openingName)}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          g.result === 'win'
                            ? 'text-felt'
                            : g.result === 'loss'
                            ? 'text-flag'
                            : 'text-ink'
                        }`}
                      >
                        {g.result === 'win'
                          ? 'Victoria'
                          : g.result === 'loss'
                          ? 'Derrota'
                          : 'Tablas'}
                      </span>
                      <span className="text-muted ml-1.5">
                        · {TERMINATION_LABELS[g.termination] || g.termination}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onWatchGame(g);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-md transition-colors"
                          title={`Reproducir partida de ${playerUsername}`}
                        >
                          <Play className="w-3 h-3" />
                          Ver
                        </button>
                        <a
                          href={g.url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-1 text-muted hover:text-ink"
                          title="Abrir en plataforma original"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {filtered.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line text-xs text-muted">
          <span className="font-mono tabular-nums">
            Mostrando {page * pageSize + 1}–{Math.min((page + 1) * pageSize, filtered.length)} de{' '}
            {filtered.length.toLocaleString('es-ES')} partidas
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-3 py-1.5 rounded-lg bg-well border border-line text-ink disabled:opacity-40 hover:bg-line"
            >
              Anterior
            </button>
            <span className="font-mono tabular-nums">
              Página {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="px-3 py-1.5 rounded-lg bg-well border border-line text-ink disabled:opacity-40 hover:bg-line"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
