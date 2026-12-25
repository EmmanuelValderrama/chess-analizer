import type { NormalizedGame } from '../types/chess';

function parseClockComments(pgn: string): number[] {
  const clocks: number[] = [];
  const regex = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(pgn)) !== null) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = Number(match[3]);
    clocks.push(h * 3600 + m * 60 + s);
  }
  return clocks;
}

/** Segundos restantes tras cada jugada; vacío si la partida no incluye relojes. */
export function getClockSeconds(game: NormalizedGame): number[] {
  if (Array.isArray(game.clocks) && game.clocks.length > 0) {
    return game.clocks.map((cs) => cs / 100);
  }
  return parseClockComments(game.pgn);
}

/** Jugadas en SAN de un PGN completo o de una lista simple separada por espacios. */
export function extractSanTokens(pgn: string): string[] {
  if (!pgn) return [];
  let body = pgn;
  if (body.charCodeAt(0) === 91 /* '[' */) {
    const dblLf = body.indexOf('\n\n');
    const dblCrLf = body.indexOf('\r\n\r\n');
    if (dblLf !== -1) body = body.slice(dblLf + 2);
    else if (dblCrLf !== -1) body = body.slice(dblCrLf + 4);
    else {
      const lastBracket = body.lastIndexOf(']');
      if (lastBracket !== -1) body = body.slice(lastBracket + 1);
    }
  }

  if (!body.includes('{') && !body.includes('(') && !body.includes('.') && !body.includes('$')) {
    const trimmed = body.trim();
    if (!trimmed) return [];
    const tokens = trimmed.split(/\s+/);
    const last = tokens[tokens.length - 1];
    if (last === '1-0' || last === '0-1' || last === '1/2-1/2' || last === '*') {
      tokens.pop();
    }
    return tokens;
  }

  const cleaned = body
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.+/g, ' ')
    .replace(/1-0|0-1|1\/2-1\/2|\*/g, ' ')
    .trim();

  if (!cleaned) return [];
  return cleaned.split(/\s+/).filter(Boolean);
}
