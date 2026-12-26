import React, { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, Swords } from 'lucide-react';
import type {
  OpeningSummary,
  PlayerProfile,
  PsychologicalMetrics,
} from '../types/chess';
import { buildPreMatchPlan, type ChecklistItem } from '../utils/preMatchPlan';
import type { PrepHandle } from '../utils/rivalPrep';

interface PreMatchChecklistProps {
  profile: PlayerProfile;
  metrics: PsychologicalMetrics;
  weaknesses: OpeningSummary[];
  strengths: OpeningSummary[];
  prepHandle: PrepHandle;
  onExploreOpening: (opening: OpeningSummary) => void;
  onPlayTwin?: () => void;
}

export const PreMatchChecklist: React.FC<PreMatchChecklistProps> = ({
  profile,
  metrics,
  weaknesses,
  strengths,
  prepHandle: { prep, updatePrep },
  onExploreOpening,
  onPlayTwin,
}) => {
  const checkedIds = prep.checked;
  const [copied, setCopied] = useState(false);

  const items = useMemo(
    () => buildPreMatchPlan(profile, metrics, weaknesses, strengths),
    [profile, metrics, weaknesses, strengths]
  );

  const toggleItem = (id: string) => {
    updatePrep((prev) => ({
      ...prev,
      checked: { ...prev.checked, [id]: !prev.checked[id] },
    }));
  };

  const completedCount = items.filter((item) => checkedIds[item.id]).length;

  const openingItems = items.filter((i) => i.category === 'openings');
  const behaviorItems = items.filter((i) => i.category === 'behavior');

  const handleCopyChecklist = () => {
    const lines = [
      `Checklist Pre-Partida contra ${profile.username} (${profile.platform === 'chesscom' ? 'Chess.com' : 'Lichess'})`,
      '',
      'APERTURAS:',
      ...openingItems.map(
        (i) => `${checkedIds[i.id] ? '[x]' : '[ ]'} ${i.title} — ${i.detail}`
      ),
      '',
      'PSICOLOGÍA, RELOJ Y HÁBITOS:',
      ...behaviorItems.map(
        (i) => `${checkedIds[i.id] ? '[x]' : '[ ]'} ${i.title} — ${i.detail}`
      ),
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const renderRow = (item: ChecklistItem) => {
    const isChecked = Boolean(checkedIds[item.id]);
    const indicatorColor =
      item.severity === 'target'
        ? 'text-felt'
        : item.severity === 'warning'
        ? 'text-flag'
        : 'text-muted';

    return (
      <div
        key={item.id}
        className={`py-3.5 flex items-start justify-between gap-3 transition-opacity ${
          isChecked ? 'opacity-55' : 'opacity-100'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            role="checkbox"
            aria-checked={isChecked}
            onClick={() => toggleItem(item.id)}
            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
              isChecked
                ? 'bg-felt border-felt text-white'
                : 'bg-well border-line hover:border-felt'
            }`}
            aria-label={`Marcar: ${item.title}`}
          >
            {isChecked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
          </button>

          <div className="min-w-0">
            <button
              type="button"
              onClick={() => toggleItem(item.id)}
              className={`text-left text-sm font-medium leading-snug ${
                isChecked ? 'line-through text-muted' : 'text-ink'
              }`}
            >
              <span className={`mr-1.5 font-mono text-xs ${indicatorColor}`}>
                {item.severity === 'target'
                  ? 'Objetivo'
                  : item.severity === 'warning'
                  ? 'Evitar'
                  : 'Nota'}
              </span>
              {item.title}
            </button>
            <p className="mt-1 text-xs text-muted leading-relaxed">{item.detail}</p>
          </div>
        </div>

        {item.openingRef && (
          <button
            type="button"
            onClick={() => onExploreOpening(item.openingRef!)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Ver en tablero
          </button>
        )}
      </div>
    );
  };

  return (
    <section className="bg-paper border border-line rounded-xl p-6 flex flex-col gap-5">
      {/* Header & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-line">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="text-lg font-display font-semibold text-ink">
              Cómo ganarle a {profile.username}
            </h3>
            <span className="text-xs font-mono tabular-nums text-felt">
              {completedCount} de {items.length} listos
            </span>
          </div>
          <p className="text-xs text-muted mt-1">
            Repasa estos puntos antes de jugar y marca los que ya tengas preparados.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => updatePrep((prev) => ({ ...prev, checked: {} }))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyChecklist}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink bg-well hover:bg-line border border-line rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-felt" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copied ? 'Copiado' : 'Copiar plan'}
          </button>
          {onPlayTwin && (
            <button
              type="button"
              onClick={onPlayTwin}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Swords className="w-3.5 h-3.5" />
              Practicar contra su gemelo
            </button>
          )}
        </div>
      </div>

      {/* Two-Column Checklist Body */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div>
          <h4 className="text-base font-display font-semibold text-ink pb-2 border-b border-line">
            En la apertura
          </h4>
          <div className="divide-y divide-line">
            {openingItems.map(renderRow)}
          </div>
        </div>

        <div>
          <h4 className="text-base font-display font-semibold text-ink pb-2 border-b border-line">
            Durante la partida
          </h4>
          <div className="divide-y divide-line">
            {behaviorItems.map(renderRow)}
          </div>
        </div>
      </div>
    </section>
  );
};
