'use client';
import { BLUEPRINT_SECTIONS, type Blueprint, type BlueprintItem } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import type { OnEdit } from '../edits';
import { BpSection } from './bp-section';
import { ItemRow } from './item-row';

/** Sections whose proposals are shown here (A–D list them in place too; these are the rest). */
const ELSEWHERE = new Set(['pages', 'userFlows', 'constraints', 'assumptions']);

function Group({
  title,
  items,
  highlight,
  busy,
  onEdit,
}: {
  title: string;
  items: BlueprintItem[];
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
}) {
  if (!items.length) return null;
  return (
    <div>
      <p className="px-2.5 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-faint">
        {title} · {items.length}
      </p>
      <ul className="space-y-0.5">
        {items.map((i) => (
          <ItemRow
            key={i.id}
            item={i}
            highlighted={highlight.has(i.id)}
            busy={busy}
            onEdit={onEdit}
          />
        ))}
      </ul>
    </div>
  );
}

/** E. Unresolved requirements: conflicts, open questions, unconfirmed assumptions, dropped items (FR-09 E). */
export function UnresolvedSection({
  blueprint: bp,
  highlight,
  busy,
  onEdit,
}: {
  blueprint: Blueprint;
  highlight: Set<string>;
  busy: boolean;
  onEdit: OnEdit;
}) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  const conflicts = bp.openQuestions.filter(
    (i) => i.tag === 'conflict' && i.status === 'unconfirmed',
  );
  const questions = bp.openQuestions.filter((i) => !i.tag && i.status === 'unconfirmed');
  const toConfirm = BLUEPRINT_SECTIONS.filter((s) => ELSEWHERE.has(s)).flatMap((s) =>
    bp[s].filter((i) => i.status === 'unconfirmed'),
  );
  const dropped = BLUEPRINT_SECTIONS.filter((s) => s !== 'openQuestions').flatMap((s) =>
    bp[s].filter((i) => i.status === 'rejected'),
  );
  const count = conflicts.length + questions.length + toConfirm.length;
  return (
    <BpSection
      letter="E"
      title={d.unresolved}
      count={count}
      action={conflicts.length > 0 && <Badge tone="danger">{conflicts.length}</Badge>}
    >
      {count === 0 && dropped.length === 0 && (
        <p className="px-2.5 text-sm text-ink-faint">{d.empty}</p>
      )}
      <Group
        title={d.conflicts}
        items={conflicts}
        highlight={highlight}
        busy={busy}
        onEdit={onEdit}
      />
      <Group
        title={d.openQuestions}
        items={questions}
        highlight={highlight}
        busy={busy}
        onEdit={onEdit}
      />
      <Group
        title={d.toConfirm}
        items={toConfirm}
        highlight={highlight}
        busy={busy}
        onEdit={onEdit}
      />
      <Group title={d.dropped} items={dropped} highlight={highlight} busy={busy} onEdit={onEdit} />
    </BpSection>
  );
}
