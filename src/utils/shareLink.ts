import type { Platform, ScoutTimeFilter } from '../types/chess';
import { isValidUsername, parseTimeFilter } from '../shared/scoutCore';

export interface SharedSearch {
  username: string;
  platform: Platform;
  timeClass: ScoutTimeFilter;
  limit: number;
}

/** Lee un análisis compartido, p. ej. `?jugador=EricRosen&plataforma=lichess&limite=300`. */
export function parseSharedSearch(query: string): SharedSearch | null {
  const params = new URLSearchParams(query);
  const username = (params.get('jugador') || '').trim();
  if (!isValidUsername(username)) return null;
  const limit = Math.floor(Number(params.get('limite')));
  return {
    username,
    platform: params.get('plataforma') === 'lichess' ? 'lichess' : 'chesscom',
    timeClass: parseTimeFilter(params.get('ritmo')),
    limit: Number.isFinite(limit) && limit > 0 ? limit : 0,
  };
}

export function buildSharedSearch(search: SharedSearch): string {
  const params = new URLSearchParams({ jugador: search.username, plataforma: search.platform });
  if (search.timeClass !== 'all') params.set('ritmo', search.timeClass);
  if (search.limit > 0) params.set('limite', String(search.limit));
  return `?${params}`;
}
