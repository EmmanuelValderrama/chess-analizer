import React from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import type { OpeningSummary, PlayerProfile, PsychologicalMetrics } from '../types/chess';
import type { GambitsByRole } from '../utils/gambitDetector';
import type { ChecklistItem } from '../utils/preMatchPlan';
import { formatShares, type RepertoireDigest } from '../utils/repertoireDigest';
import { formatLine, type RivalPrep } from '../utils/rivalPrep';
import { platformLabel } from '../utils/storage';

interface RivalSheetProps {
  profile: PlayerProfile;
  gamesCount: number;
  metrics: PsychologicalMetrics;
  weaknesses: OpeningSummary[];
  strengths: OpeningSummary[];
  gambits: GambitsByRole;
  repertoire: RepertoireDigest;
  plan: ChecklistItem[];
  prep: RivalPrep;
  onBack: () => void;
}

const SPEEDS = [
  ['bullet', 'Bullet'],
  ['blitz', 'Blitz'],
  ['rapid', 'Rápidas'],
  ['classical', 'Clásicas'],
] as const;

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h3 className="pb-1 mb-1.5 text-sm font-display font-bold text-ink border-b border-line">
        {title}
      </h3>
      {children}
    </section>
  );
}

function OpeningList({ openings, empty }: { openings: OpeningSummary[]; empty: string }) {
  if (openings.length === 0) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {openings.map((op) => (
        <li key={op.key} className="text-xs text-ink">
          <div className="flex justify-between gap-3">
            <strong>
              {op.name} ({op.eco})
            </strong>
            <span className="shrink-0 tabular-nums">
              {op.scoreRate.toFixed(0)}% en {op.games}
            </span>
          </div>
          <div className="text-muted">{formatLine(op.sampleMoves.slice(0, 8))}</div>
        </li>
      ))}
    </ul>
  );
}

export const RivalSheet: React.FC<RivalSheetProps> = ({
  profile,
  gamesCount,
  metrics,
  weaknesses,
  strengths,
  gambits,
  repertoire,
  plan,
  prep,
  onBack,
}) => {
  const ratings = SPEEDS.flatMap(([key, label]) => {
    const rating = profile.ratings[key]?.rating;
    return rating ? [`${label} ${rating}`] : [];
  });
  const usedGambits = [...gambits.usedAsWhite, ...gambits.usedAsBlack]
    .sort((a, b) => b.games - a.games)
    .slice(0, 4);

  return (
    <div className="flex flex-col gap-4">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-felt hover:text-ink"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-muted">Para un PDF, elige «Guardar como PDF».</span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors"
          >
            <Printer className="w-4 h-4" />
            Imprimir
          </button>
        </div>
      </div>

      <article className="w-full max-w-[820px] mx-auto bg-paper border border-line rounded-xl p-5 sm:p-8 flex flex-col gap-4 print:max-w-none print:border-0 print:rounded-none print:p-0">
        <header className="pb-3 border-b-2 border-ink">
          <h2 className="text-2xl font-display font-bold text-ink">
            {profile.title ? `${profile.title} ` : ''}
            {profile.username}
          </h2>
          <p className="text-xs text-muted">
            {platformLabel(profile.platform)} · {ratings.join(' · ') || 'Sin Elo'} · {gamesCount}{' '}
            partidas analizadas · {new Date().toLocaleDateString('es-ES')}
          </p>
          <p className="text-xs text-muted">
            Los porcentajes de las aperturas son los puntos que consigue {profile.username}.
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-7 gap-y-4 items-start">
          <Block title="Si llevas Blancas, busca">
            <OpeningList
              openings={weaknesses.filter((op) => op.color === 'black').slice(0, 3)}
              empty="Ninguna línea floja clara con Negras."
            />
          </Block>
          <Block title="Si llevas Negras, busca">
            <OpeningList
              openings={weaknesses.filter((op) => op.color === 'white').slice(0, 3)}
              empty="Ninguna línea floja clara con Blancas."
            />
          </Block>
          <Block title="Evita">
            <OpeningList
              openings={strengths.slice(0, 3)}
              empty="Sin aperturas en las que destaque."
            />
          </Block>
          <Block title="Qué suele jugar">
            <ul className="flex flex-col gap-1 text-xs text-ink">
              <li>
                <strong>Con Blancas:</strong> {formatShares(repertoire.white) || 'sin datos'}
              </li>
              {repertoire.black.map((entry) => (
                <li key={entry.against}>
                  <strong>Contra 1.{entry.against}:</strong> {formatShares(entry.replies)}
                </li>
              ))}
              {usedGambits.length > 0 && (
                <li>
                  <strong>Gambitos y trampas:</strong>{' '}
                  {usedGambits.map((g) => `${g.name} (${g.games})`).join(', ')}
                </li>
              )}
              <li>
                <strong>Puntúa:</strong> {metrics.whiteScoreRate.toFixed(0)}% con Blancas,{' '}
                {metrics.blackScoreRate.toFixed(0)}% con Negras
              </li>
            </ul>
          </Block>
        </div>

        <Block title="Durante la partida">
          <ul className="flex flex-col gap-1 text-xs text-ink">
            {plan
              .filter((item) => item.category === 'behavior')
              .map((item) => (
                <li key={item.id}>
                  <strong>{item.title}.</strong> <span className="text-muted">{item.detail}</span>
                </li>
              ))}
          </ul>
        </Block>

        {prep.lines.length > 0 && (
          <Block title="Mis líneas">
            <ul className="flex flex-col gap-1.5 text-xs text-ink">
              {prep.lines.map((line) => (
                <li key={line.id} className="break-words">
                  <strong>{line.rivalColor === 'white' ? 'Con Negras' : 'Con Blancas'}:</strong>{' '}
                  {formatLine(line.moves)}
                  {line.note && <div className="text-muted">{line.note}</div>}
                </li>
              ))}
            </ul>
          </Block>
        )}

        {prep.notes.trim() && (
          <Block title="Mis notas">
            <p className="text-xs text-ink whitespace-pre-wrap break-words">{prep.notes.trim()}</p>
          </Block>
        )}
      </article>
    </div>
  );
};
