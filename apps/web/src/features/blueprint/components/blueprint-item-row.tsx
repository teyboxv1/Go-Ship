import type { BlueprintItem, BlueprintSection } from '@go-ship/schemas';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';

export function BlueprintItemRow({
  item,
  section,
  highlighted,
  actions,
}: {
  item: BlueprintItem;
  section: BlueprintSection;
  highlighted?: boolean;
  actions?: ReactNode;
}) {
  const rejected = item.status === 'rejected';
  const isQuestion = section === 'openQuestions' && !item.tag;
  const isGuess = item.source === 'inferred' && !item.tag && !isQuestion;
  return (
    <li
      className={`flex items-start gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors duration-700 ${highlighted ? 'bg-selected' : 'hover:bg-surface'}`}
    >
      <span
        dir="auto"
        className={`min-w-0 flex-1 break-words leading-snug ${rejected ? 'text-ink-faint line-through' : 'text-ink'}`}
      >
        {item.text}
      </span>
      <span className="flex shrink-0 flex-wrap justify-end gap-1">
        {item.priority && <Badge>{item.priority}</Badge>}
        {item.tag === 'conflict' && (
          <Badge tone={item.status === 'confirmed' ? 'success' : 'danger'}>
            {item.status === 'confirmed' ? 'resolved' : 'conflict'}
          </Badge>
        )}
        {isQuestion && (
          <Badge tone={item.status === 'confirmed' ? 'success' : 'neutral'}>
            {item.status === 'confirmed' ? 'answered' : 'open'}
          </Badge>
        )}
        {isGuess && item.status === 'unconfirmed' && <Badge tone="warn">guess</Badge>}
        {actions}
      </span>
    </li>
  );
}
