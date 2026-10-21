'use client';
import type { Message } from '@go-ship/schemas';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/language-provider';
import { AssistantMessage } from './message';

export interface AckMessageProps {
  message: Message;
  /** Show the two actions (only on the latest acknowledgment, before Grill Up). */
  actions: boolean;
  busy: boolean;
  onRefine: () => void;
  onAddMore: () => void;
}

/** FR-06: short acknowledgment + Refine my idea (primary) / Add more details (secondary). */
export function AckMessage({ message, actions, busy, onRefine, onAddMore }: AckMessageProps) {
  const { t } = useI18n();
  return (
    <AssistantMessage>
      <p dir="auto" className="text-[16px] leading-relaxed">
        {message.text}
      </p>
      {actions && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button disabled={busy} onClick={onRefine}>
            {t.refine}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onAddMore}>
            {t.addMore}
          </Button>
        </div>
      )}
    </AssistantMessage>
  );
}
