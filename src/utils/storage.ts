import type { Platform } from '../types/chess';

/** Lee un objeto guardado en el navegador; devuelve null si falta o está dañado. */
export function readStored(key: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Devuelve false si el navegador no deja guardar (sin espacio o almacenamiento bloqueado). */
export function writeStored(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export interface PlayerRef {
  platform: Platform;
  username: string;
}

export function playerKey({ platform, username }: PlayerRef): string {
  return `${platform}:${username.trim().toLowerCase()}`;
}

export function platformLabel(platform: Platform): string {
  return platform === 'chesscom' ? 'Chess.com' : 'Lichess';
}
