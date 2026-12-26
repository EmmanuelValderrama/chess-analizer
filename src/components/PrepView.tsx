import React from 'react';
import { BookmarkPlus, Printer, Trash2 } from 'lucide-react';
import type { ChecklistItem } from '../utils/preMatchPlan';
import { formatLine, type PrepHandle, type PrepLine } from '../utils/rivalPrep';

interface PrepViewProps {
  rivalName: string;
  plan: ChecklistItem[];
  prepHandle: PrepHandle;
  onOpenLine: (line: PrepLine) => void;
  onOpenStudio: () => void;
  onOpenPlan: () => void;
  onOpenSheet: () => void;
}

export const PrepView: React.FC<PrepViewProps> = ({
  rivalName,
  plan,
  prepHandle: { prep, updatePrep, saveFailed },
  onOpenLine,
  onOpenStudio,
  onOpenPlan,
  onOpenSheet,
}) => {
  const pending = plan.filter((item) => !prep.checked[item.id]);

  const setLineNote = (id: string, note: string) =>
    updatePrep((prev) => ({
      ...prev,
      lines: prev.lines.map((line) => (line.id === id ? { ...line, note } : line)),
    }));

  return (
    <div className="flex flex-col gap-6">
      <section className="bg-paper border border-line rounded-xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-bold text-ink">
            Mi preparación contra {rivalName}
          </h2>
          <p className="mt-1 text-xs text-muted">
            Se guarda sola en este navegador. No se sube a ningún sitio.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSheet}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-felt hover:bg-felt-dark rounded-lg transition-colors"
        >
          <Printer className="w-3.5 h-3.5" />
          Ficha para imprimir
        </button>
      </section>

      {saveFailed && (
        <div role="alert" className="px-4 py-3 text-sm text-flag bg-flag/10 rounded-xl">
          El navegador no dejó guardar el último cambio. Copia tus notas antes de cerrar la página.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-paper border border-line rounded-xl p-4 sm:p-5">
          <label htmlFor="prep-notes" className="text-base font-display font-semibold text-ink">
            Notas
          </label>
          <textarea
            id="prep-notes"
            value={prep.notes}
            onChange={(e) => {
              const notes = e.target.value;
              updatePrep((prev) => ({ ...prev, notes }));
            }}
            rows={9}
            placeholder="Qué plan quieres seguir, qué te preocupa, qué recordar en la partida..."
            className="mt-3 w-full px-3 py-2.5 text-sm text-ink bg-well border border-line rounded-lg placeholder:text-muted resize-y"
          />
        </section>

        <section className="bg-paper border border-line rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-display font-semibold text-ink">Puntos pendientes</h3>
            <span className="text-xs tabular-nums text-muted">
              {plan.length - pending.length} de {plan.length} listos
            </span>
          </div>
          {pending.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Ya marcaste todos los puntos del plan.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {pending.map((item) => (
                <li key={item.id} className="py-2.5 text-sm text-ink">
                  {item.title}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={onOpenPlan}
            className="mt-3 text-xs font-semibold text-felt hover:text-ink"
          >
            Ver el plan completo
          </button>
        </section>
      </div>

      <section className="bg-paper border border-line rounded-xl p-4 sm:p-5">
        <h3 className="text-base font-display font-semibold text-ink">Líneas elegidas</h3>
        {prep.lines.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted">
              Aún no guardaste ninguna. En el tablero, llega a la posición y pulsa «Guardar línea».
            </p>
            <button
              type="button"
              onClick={onOpenStudio}
              className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Ir al tablero
            </button>
          </div>
        ) : (
          <ul className="mt-1 divide-y divide-line">
            {prep.lines.map((line) => (
              <li key={line.id} className="py-3.5 flex flex-col gap-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-muted">
                      Tú con {line.rivalColor === 'white' ? 'Negras' : 'Blancas'}
                    </div>
                    <div className="text-sm font-semibold text-ink break-words">
                      {formatLine(line.moves)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenLine(line)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-felt bg-felt/10 hover:bg-felt/20 rounded-lg transition-colors"
                    >
                      Ver en tablero
                    </button>
                    <button
                      type="button"
                      aria-label={`Quitar la línea ${formatLine(line.moves)}`}
                      onClick={() =>
                        updatePrep((prev) => ({
                          ...prev,
                          lines: prev.lines.filter((other) => other.id !== line.id),
                        }))
                      }
                      className="p-2 text-muted hover:text-flag transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={line.note}
                  onChange={(e) => setLineNote(line.id, e.target.value)}
                  aria-label="Nota de la línea"
                  placeholder="Idea o plan de esta línea"
                  className="w-full px-3 py-2 text-xs text-ink bg-well border border-line rounded-lg placeholder:text-muted"
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
