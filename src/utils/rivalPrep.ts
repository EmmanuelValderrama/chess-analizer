import { useState } from 'react';
import type { PlayerProfile } from '../types/chess';
import { playerKey, readStored, writeStored } from './storage';

const PREP_KEY = 'jaquescout_prep_v1';

export interface PrepLine {
  id: string;
  /** Color que lleva el rival en esta línea. */
  rivalColor: 'white' | 'black';
  moves: string[];
  note: string;
}

export interface RivalPrep {
  checked: Record<string, boolean>;
  notes: string;
  lines: PrepLine[];
}

export const EMPTY_PREP: RivalPrep = { checked: {}, notes: '', lines: [] };

export function normalizePrep(raw: unknown): RivalPrep {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<RivalPrep>;
  return {
    checked: data.checked && typeof data.checked === 'object' ? data.checked : {},
    notes: typeof data.notes === 'string' ? data.notes : '',
    lines: Array.isArray(data.lines)
      ? data.lines.filter((line) => line && Array.isArray(line.moves) && line.moves.length > 0)
      : [],
  };
}

export function addPrepLine(
  prep: RivalPrep,
  rivalColor: PrepLine['rivalColor'],
  moves: string[]
): RivalPrep {
  const id = `${rivalColor}:${moves.join(' ')}`;
  if (moves.length === 0 || prep.lines.some((line) => line.id === id)) return prep;
  return { ...prep, lines: [...prep.lines, { id, rivalColor, moves, note: '' }] };
}

/** 1.e4 c5 2.Nf3 ... */
export function formatLine(moves: string[]): string {
  return moves.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}.${san}` : san)).join(' ');
}

export interface PrepHandle {
  prep: RivalPrep;
  updatePrep: (change: (prev: RivalPrep) => RivalPrep) => void;
  saveFailed: boolean;
}

/** Preparación guardada en este navegador para el rival abierto. */
export function useRivalPrep(profile: PlayerProfile | null): PrepHandle {
  const key = profile ? playerKey(profile) : null;
  const [state, setState] = useState<{ key: string | null; prep: RivalPrep }>({
    key: null,
    prep: EMPTY_PREP,
  });
  const [saveFailed, setSaveFailed] = useState(false);

  let current = state;
  if (state.key !== key) {
    current = { key, prep: key ? normalizePrep(readStored(PREP_KEY)?.[key]) : EMPTY_PREP };
    setState(current);
  }

  const updatePrep: PrepHandle['updatePrep'] = (change) => {
    if (!key) return;
    // Se relee lo guardado para no pisar cambios hechos en otra pestaña con otro rival.
    const all = readStored(PREP_KEY) ?? {};
    const prep = change(current.prep);
    setSaveFailed(!writeStored(PREP_KEY, { ...all, [key]: prep }));
    setState({ key, prep });
  };

  return { prep: current.prep, updatePrep, saveFailed };
}
