import type { Blueprint, BlueprintItem, BlueprintSection } from '@go-ship/schemas';
import type { ReactNode } from 'react';
import { SECTION_LABELS } from '../sections';
import { BlueprintItemRow } from './blueprint-item-row';

export interface BlueprintPanelProps {
  blueprint: Blueprint;
  /** Item ids changed by the last answer — briefly highlighted. */
  highlightIds?: Set<string>;
  /** Optional per-item actions (e.g. confirm/reject buttons). */
  renderActions?: (item: BlueprintItem, section: BlueprintSection) => ReactNode;
  showRejected?: boolean;
}

/** Presentational: renders the Blueprint grouped by section. */
export function BlueprintPanel({
  blueprint,
  highlightIds,
  renderActions,
  showRejected = false,
}: BlueprintPanelProps) {
  return (
    <div className="space-y-5">
      <p dir="auto" className="text-sm leading-relaxed">
        {blueprint.summary}
      </p>
      {SECTION_LABELS.map(([section, label]) => {
        const items = blueprint[section].filter((i) => showRejected || i.status !== 'rejected');
        if (items.length === 0) return null;
        return (
          <section key={section}>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
              {label} <span className="font-normal">({items.length})</span>
            </h3>
            <ul className="space-y-0.5">
              {items.map((item) => (
                <BlueprintItemRow
                  key={item.id}
                  item={item}
                  section={section}
                  highlighted={highlightIds?.has(item.id)}
                  actions={renderActions?.(item, section)}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <p className="text-xs text-muted">Version {blueprint.version}</p>
    </div>
  );
}
