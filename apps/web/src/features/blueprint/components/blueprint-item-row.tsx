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
      className={`flex items-start gap-2 rounded-md px-2 py-1.5 text-sm transition-colors ${highlighted ? 'bg-amber-50 ring-1 ring-amber-200' : ''}`}
    >
      <span
        dir="auto"
        className={`min-w-0 flex-1 break-words ${rejected ? 'text-muted line-through' : ''}`}
      >
        {item.text}
      </span>
      <span className="flex shrink-0 flex-wrap justify-end gap-1">
        {item.priority && <Badge tone="brand">{item.priority}</Badge>}
        {item.tag === 'conflict' && (
          <Badge tone="danger">{item.status === 'confirmed' ? 'resolved' : 'conflict'}</Badge>
        )}
        {isQuestion && (
          <Badge tone={item.status === 'confirmed' ? 'success' : 'neutral'}>
            {item.status === 'confirmed' ? 'answered' : 'open'}
          </Badge>
        )}
        {isGuess && item.status === 'unconfirmed' && <Badge tone="warn">AI guess</Badge>}
        {isGuess && item.status === 'confirmed' && <Badge tone="success">confirmed</Badge>}
        {actions}
      </span>
    </li>
  );
}
