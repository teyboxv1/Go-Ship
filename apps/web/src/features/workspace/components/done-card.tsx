'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/language-provider';
import { AssistantMessage } from './message';

/** End of the grill-me session: confirm the shared understanding (or ask for more). */
export function DoneCard({
  understanding,
  busy,
  onMore,
}: {
  understanding: string;
  busy: boolean;
  onMore: () => void;
}) {
  const { t } = useI18n();
  const [confirmed, setConfirmed] = useState(false);
  return (
    <AssistantMessage>
      <p className="font-serif text-lg text-ink">{t.doneTitle}</p>
      <blockquote
        dir="auto"
        className="border-s-2 border-accent/60 ps-3 text-[15px] leading-relaxed text-ink-soft"
      >
        {understanding}
      </blockquote>
      {confirmed ? (
        <p className="text-sm text-emerald-800">✓ {t.confirmed}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => setConfirmed(true)}>
            {t.doneConfirm}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onMore}>
            {t.askMore}
          </Button>
        </div>
      )}
    </AssistantMessage>
  );
}
