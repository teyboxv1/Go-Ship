'use client';
import type { BlueprintItem } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { edits, type OnEdit } from '../edits';
import { InlineEdit } from './inline-edit';

const act =
  'rounded px-1.5 py-0.5 text-[11px] text-ink-faint hover:bg-hover hover:text-ink-soft disabled:opacity-40';

/** One requirement: editable text, proposed/confirmed state, confirm / drop / restore / remove (FR-10). */
export function ItemRow({
  item,
  highlighted,
  busy,
  onEdit,
}: {
  item: BlueprintItem;
  highlighted?: boolean;
  busy: boolean;
  onEdit: OnEdit;
}) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  const rejected = item.status === 'rejected';
  const proposed = item.status === 'unconfirmed';
  return (
    <li
      className={`group flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-sm transition-colors duration-700 ${highlighted ? 'bg-selected' : 'hover:bg-surface'} ${proposed ? 'border border-dashed border-amber-500/25' : 'border border-transparent'}`}
    >
      <span
        className={`flex min-w-0 flex-1 ${rejected ? 'text-ink-faint line-through' : 'text-ink'}`}
      >
        <InlineEdit
          value={item.text}
          label={d.rename}
          disabled={busy || rejected}
          onSave={(text) => onEdit(edits.itemText(item.id, text))}
        />
      </span>
      <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
        {item.priority && <Badge>{item.priority === 'must' ? d.core : d.optional}</Badge>}
        {proposed && <Badge tone="warn">{d.proposed}</Badge>}
        {proposed && (
          <button
            className={act}
            disabled={busy}
            onClick={() => onEdit(edits.itemStatus(item.id, 'confirmed'))}
          >
            ✓ {d.confirm}
          </button>
        )}
        {!rejected && (
          <button
            className={act}
            disabled={busy}
            onClick={() => onEdit(edits.itemStatus(item.id, 'rejected'))}
          >
            {d.reject}
          </button>
        )}
        {rejected && (
          <button
            className={act}
            disabled={busy}
            onClick={() => onEdit(edits.itemStatus(item.id, 'confirmed'))}
          >
            {d.restore}
          </button>
        )}
      </span>
    </li>
  );
}
