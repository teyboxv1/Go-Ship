'use client';
import type { Blueprint, BlueprintItem, Module } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { edits, type OnEdit } from '../edits';
import { AddInput } from './add-input';
import { BpSection } from './bp-section';
import { InlineEdit } from './inline-edit';
import { ItemRow } from './item-row';

interface Props {
  blueprint: Blueprint;
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
}

const act =
  'rounded px-1.5 py-0.5 text-[11px] text-ink-faint hover:bg-hover hover:text-ink-soft disabled:opacity-40';

function MoveSelect({
  feature,
  modules,
  current,
  busy,
  onEdit,
}: {
  feature: BlueprintItem;
  modules: Module[];
  current: string | null;
  busy: boolean;
  onEdit: OnEdit;
}) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  return (
    <select
      aria-label={d.moveTo}
      disabled={busy}
      value={current ?? ''}
      onChange={(e) =>
        onEdit(
          edits.structure({
            op: 'feature.assign',
            featureId: feature.id,
            moduleId: e.target.value || null,
          }),
        )
      }
      className="max-w-[7.5rem] shrink-0 rounded-md border border-line bg-white px-1 py-0.5 text-[11px] text-ink-faint"
    >
      <option value="">{d.noModule}</option>
      {modules.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  );
}

/** B. Modules & features: AI-proposed sections, editable, features movable between them (FR-06/07). */
export function ModulesSection({ blueprint: bp, highlight, busy, onEdit }: Props) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  const features = bp.coreFeatures.filter((f) => f.status !== 'rejected');
  const byId = new Map(features.map((f) => [f.id, f]));
  const assigned = new Set(bp.modules.flatMap((m) => m.featureIds));
  const unassigned = features.filter((f) => !assigned.has(f.id));
  const proposed = bp.modules.some((m) => m.status !== 'confirmed');
  const row = (f: BlueprintItem, moduleId: string | null) => (
    <div key={f.id} className="flex items-start gap-1">
      <ul className="min-w-0 flex-1">
        <ItemRow item={f} highlighted={highlight.has(f.id)} busy={busy} onEdit={onEdit} />
      </ul>
      <MoveSelect feature={f} modules={bp.modules} current={moduleId} busy={busy} onEdit={onEdit} />
    </div>
  );
  return (
    <BpSection
      letter="B"
      title={d.modules}
      count={bp.modules.length}
      action={
        proposed && (
          <button
            className={`${act} text-accent`}
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              onEdit(edits.structure({ op: 'module.confirmAll' }));
            }}
          >
            ✓ {d.confirmAll}
          </button>
        )
      }
    >
      {bp.modules.map((m, i) => (
        <div
          key={m.id}
          className={`rounded-xl p-1.5 ${m.status === 'confirmed' ? '' : 'border border-dashed border-amber-300/70'} ${highlight.has(m.id) ? 'bg-[#fbeee8]' : ''}`}
        >
          <div className="flex items-center gap-1.5 px-1">
            <InlineEdit
              value={m.name}
              label={d.rename}
              disabled={busy}
              className="text-sm font-semibold text-ink"
              onSave={(name) =>
                onEdit(edits.structure({ op: 'module.rename', moduleId: m.id, name }))
              }
            />
            {m.status !== 'confirmed' && <Badge tone="warn">{d.proposed}</Badge>}
            <span className="ms-auto flex gap-0.5">
              {m.status !== 'confirmed' && (
                <button
                  className={act}
                  disabled={busy}
                  onClick={() => onEdit(edits.structure({ op: 'module.confirm', moduleId: m.id }))}
                >
                  ✓
                </button>
              )}
              <button
                className={act}
                disabled={busy || i === 0}
                aria-label={d.moveEarlier}
                onClick={() =>
                  onEdit(edits.structure({ op: 'module.move', moduleId: m.id, delta: -1 }))
                }
              >
                ↑
              </button>
              <button
                className={act}
                disabled={busy || i === bp.modules.length - 1}
                aria-label={d.moveLater}
                onClick={() =>
                  onEdit(edits.structure({ op: 'module.move', moduleId: m.id, delta: 1 }))
                }
              >
                ↓
              </button>
              <button
                className={act}
                disabled={busy}
                aria-label={d.remove}
                onClick={() => onEdit(edits.structure({ op: 'module.remove', moduleId: m.id }))}
              >
                ✕
              </button>
            </span>
          </div>
          {m.featureIds
            .map((id) => byId.get(id))
            .filter((f): f is BlueprintItem => !!f)
            .map((f) => row(f, m.id))}
        </div>
      ))}
      {unassigned.length > 0 && (
        <div className="rounded-xl p-1.5">
          <p className="px-1 text-[11px] font-medium uppercase tracking-wider text-ink-faint">
            {d.unassigned}
          </p>
          {unassigned.map((f) => row(f, null))}
        </div>
      )}
      <div className="flex flex-wrap">
        <AddInput
          label={d.addFeature}
          disabled={busy}
          onAdd={(t) => onEdit(edits.itemAdd('coreFeatures', t))}
        />
        <AddInput
          label={d.addModule}
          disabled={busy}
          onAdd={(name) => onEdit(edits.structure({ op: 'module.add', name }))}
        />
      </div>
    </BpSection>
  );
}
