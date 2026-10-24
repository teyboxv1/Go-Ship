'use client';
import type { Journey } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { edits, type OnEdit } from '../edits';
import { AddInput } from './add-input';
import { BpSection } from './bp-section';
import { InlineEdit } from './inline-edit';

const act =
  'rounded px-1 text-[11px] text-ink-faint hover:bg-hover hover:text-ink-soft disabled:opacity-30';

/** One journey as a diagram of connected steps; edit, reorder, add, remove (FR-08, 5.4). */
function JourneyDiagram({
  journey: j,
  highlight,
  busy,
  onEdit,
}: {
  journey: Journey;
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
}) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  const op = edits.structure;
  return (
    <div
      className={`rounded-xl p-2 ${j.status === 'confirmed' ? 'bg-white' : 'border border-dashed border-amber-300/70'}`}
    >
      <div className="mb-2 flex items-center gap-1.5 px-1">
        <span dir="auto" className="text-sm font-semibold text-ink">
          {j.role}
        </span>
        <Badge tone={j.status === 'confirmed' ? 'success' : 'warn'}>
          {j.status === 'confirmed' ? d.confirmed : d.proposed}
        </Badge>
        <span className="ms-auto flex gap-0.5">
          {j.status !== 'confirmed' && (
            <button
              className={act}
              disabled={busy}
              onClick={() => onEdit(op({ op: 'journey.confirm', journeyId: j.id }))}
            >
              ✓ {d.confirm}
            </button>
          )}
          <button
            className={act}
            disabled={busy}
            aria-label={d.remove}
            onClick={() => onEdit(op({ op: 'journey.remove', journeyId: j.id }))}
          >
            ✕
          </button>
        </span>
      </div>
      <ol className="flex flex-wrap items-center gap-y-2" aria-label={j.role}>
        {j.steps.map((s, i) => (
          <li key={s.id} className="flex items-center">
            <div
              className={`group flex items-center gap-0.5 rounded-lg border px-2 py-1 text-[13px] ${highlight.has(s.id) ? 'border-accent bg-[#fbeee8]' : 'border-line bg-canvas'}`}
            >
              <span className="me-1 text-[10px] text-ink-faint">{i + 1}</span>
              <InlineEdit
                value={s.label}
                label={d.rename}
                disabled={busy}
                className="text-ink"
                onSave={(label) =>
                  onEdit(op({ op: 'step.edit', journeyId: j.id, stepId: s.id, label }))
                }
              />
              <span className="flex sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <button
                  className={act}
                  disabled={busy || i === 0}
                  aria-label={d.moveEarlier}
                  onClick={() =>
                    onEdit(op({ op: 'step.move', journeyId: j.id, stepId: s.id, delta: -1 }))
                  }
                >
                  ‹
                </button>
                <button
                  className={act}
                  disabled={busy || i === j.steps.length - 1}
                  aria-label={d.moveLater}
                  onClick={() =>
                    onEdit(op({ op: 'step.move', journeyId: j.id, stepId: s.id, delta: 1 }))
                  }
                >
                  ›
                </button>
                <button
                  className={act}
                  disabled={busy}
                  aria-label={d.remove}
                  onClick={() => onEdit(op({ op: 'step.remove', journeyId: j.id, stepId: s.id }))}
                >
                  ✕
                </button>
              </span>
            </div>
            {i < j.steps.length - 1 && (
              <span aria-hidden className="mx-1 text-accent rtl:rotate-180">
                →
              </span>
            )}
          </li>
        ))}
      </ol>
      <AddInput
        label={d.addStep}
        disabled={busy}
        onAdd={(label) => onEdit(op({ op: 'step.add', journeyId: j.id, label }))}
      />
    </div>
  );
}

/** C. User journey: AI-generated, labelled as a proposal until confirmed; one per role when needed. */
export function JourneySection({
  journeys,
  highlight,
  busy,
  onEdit,
}: {
  journeys: Journey[];
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
}) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  return (
    <BpSection letter="C" title={d.journey} count={journeys.length}>
      {journeys.length === 0 && <p className="px-2.5 text-sm text-ink-faint">{d.empty}</p>}
      {journeys.map((j) => (
        <JourneyDiagram key={j.id} journey={j} highlight={highlight} busy={busy} onEdit={onEdit} />
      ))}
      <AddInput
        label={d.addJourney}
        placeholder={d.rolePlaceholder}
        disabled={busy}
        onAdd={(role) => onEdit(edits.structure({ op: 'journey.add', role }))}
      />
    </BpSection>
  );
}
