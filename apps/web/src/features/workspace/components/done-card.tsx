'use client';
import type { Readiness } from '@go-ship/schemas';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/language-provider';
import { AssistantMessage } from './message';

export interface DoneCardProps {
  readiness: Readiness;
  /** True while in optional advanced discovery and nothing more is left to ask. */
  advanced: boolean;
  busy: boolean;
  onContinue: (acknowledge: boolean) => void;
  onExplore: () => void;
}

/**
 * End of critical discovery (FR-12): "Core Product Blueprint Ready" with Continue to Tech Stack (primary)
 * and Explore More Details (secondary). Never redirects by itself. If essentials are still open,
 * the user may continue anyway — explicitly acknowledging them (BR-11).
 */
export function DoneCard({ readiness, advanced, busy, onContinue, onExplore }: DoneCardProps) {
  const { t } = useI18n();
  const ready = readiness.ready;
  return (
    <AssistantMessage>
      <div
        className={`rounded-xl border p-5 ${ready ? 'border-emerald-500/25 bg-emerald-500/10' : 'border-amber-500/25 bg-amber-500/10'}`}
      >
        <p className="font-semibold tracking-tight text-[17px] text-ink">
          {ready ? (advanced ? t.advancedDone : t.readyTitle) : t.almostTitle}
        </p>
        <p className="mt-1.5 text-[15px] leading-relaxed text-ink-soft">
          {ready ? t.readyBody : t.almostBody}
        </p>
        {!ready && (
          <ul className="mt-2 list-disc space-y-0.5 ps-5 text-sm text-amber-300">
            {readiness.blockers.map((b) => (
              <li key={b}>{t.blocker[b]}</li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => onContinue(!ready)}>
            {ready ? t.continueTech : t.continueAnyway} →
          </Button>
          {ready && !advanced && (
            <Button variant="secondary" disabled={busy} onClick={onExplore}>
              {t.exploreMore}
            </Button>
          )}
        </div>
        {ready && <p className="mt-2 text-xs text-ink-faint">{t.optionalNote}</p>}
      </div>
    </AssistantMessage>
  );
}
