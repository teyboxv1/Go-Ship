'use client';
import type { Blueprint, BlueprintItem, BlueprintSection } from '@go-ship/schemas';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { edits, type OnEdit } from '../edits';
import { AddInput } from './add-input';
import { BpSection } from './bp-section';
import { ItemRow } from './item-row';

export interface ListProps {
  items: BlueprintItem[];
  section: BlueprintSection;
  addLabel: string;
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
}

/** Live (non-dropped) items of a section, editable, with an add field. */
export function ItemList({ items, section, addLabel, highlight, busy, onEdit }: ListProps) {
  const live = items.filter((i) => i.status !== 'rejected');
  return (
    <>
      <ul className="space-y-0.5">
        {live.map((i) => (
          <ItemRow
            key={i.id}
            item={i}
            highlighted={highlight.has(i.id)}
            busy={busy}
            onEdit={onEdit}
          />
        ))}
      </ul>
      <AddInput label={addLabel} disabled={busy} onAdd={(t) => onEdit(edits.itemAdd(section, t))} />
    </>
  );
}

const Label = ({ children }: { children: string }) => (
  <p className="px-2.5 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-faint">
    {children}
  </p>
);

/** A. Product overview: name, type, description, purpose, target users (FR-09 A). */
export function OverviewSection({
  blueprint: bp,
  name,
  type,
  highlight,
  busy,
  onEdit,
}: {
  blueprint: Blueprint;
  name: string;
  type: string;
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
}) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  return (
    <BpSection letter="A" title={d.overview}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-2.5 text-sm">
        <dt className="text-ink-faint">{d.name}</dt>
        <dd dir="auto" className="text-ink">
          {name}
        </dd>
        <dt className="text-ink-faint">{d.type}</dt>
        <dd className="text-ink">{type}</dd>
      </dl>
      {bp.summary && (
        <p dir="auto" className="px-2.5 font-serif text-[14px] leading-relaxed text-ink-soft">
          {bp.summary}
        </p>
      )}
      <Label>{d.purpose}</Label>
      <ItemList
        items={bp.goals}
        section="goals"
        addLabel={d.purpose}
        highlight={highlight}
        busy={busy}
        onEdit={onEdit}
      />
      <Label>{d.users}</Label>
      <ItemList
        items={bp.targetUsers}
        section="targetUsers"
        addLabel={d.users}
        highlight={highlight}
        busy={busy}
        onEdit={onEdit}
      />
    </BpSection>
  );
}
