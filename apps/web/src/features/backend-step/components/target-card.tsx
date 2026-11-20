'use client';
import { useState } from 'react';
import type { BackendContract } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { StackId, StackView } from '@/lib/api-client/backend';

/**
 * "Your backend: <stack>" with Go Ship's plain reasons, the server variant, what the tool cannot do
 * and what the app needs. Technical users get a "change stack" picker (the choice is sent up).
 */
export function TargetCard({
  contract,
  stack,
  copy,
  busy,
  onChooseStack,
}: {
  contract: BackendContract;
  stack: StackView;
  copy: Record<string, string>;
  busy: boolean;
  onChooseStack: (stack: StackId) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<StackId | null>(null);
  const needs = Object.entries(contract.capabilities).filter(([, v]) => v.level !== 'none');
  const others = stack.options.filter((o) => o.target !== stack.target);
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-faint">{copy.target}</p>
        <span className="text-xs text-ink-faint">
          {copy.revision} {contract.revision}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-lg text-ink" data-testid="backend-stack">
          {stack.label}
        </p>
        {stack.canChange && !open && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setOpen(true)}>
            {copy.changeStack}
          </Button>
        )}
      </div>
      {stack.variant && (
        <p className="text-sm text-ink-soft">
          {copy.variant}: {stack.variant === 'next' ? copy.variantNext : copy.variantHono}
        </p>
      )}
      <ul className="list-disc space-y-1 ps-5 text-sm text-ink-soft">
        {stack.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {stack.blocked.length > 0 && (
        <div>
          <p className="mb-1 text-xs text-ink-faint">{copy.stackBlocked}</p>
          <ul className="list-disc space-y-1 ps-5 text-sm text-ink-soft">
            {stack.blocked.map((b) => (
              <li key={b.capability + b.need}>
                <span className="font-medium text-ink">{b.need}:</span> {b.why}
              </li>
            ))}
          </ul>
        </div>
      )}
      {open && (
        <fieldset className="space-y-2 rounded-lg border border-line p-3">
          <legend className="px-1 text-xs text-ink-faint">{copy.changeStackHint}</legend>
          {others.map((o) => (
            <label key={o.target} className="flex items-center gap-2 text-sm text-ink">
              <input
                type="radio"
                name="backend-stack"
                value={o.target}
                checked={pick === o.target}
                onChange={() => setPick(o.target as StackId)}
              />
              {o.label}
            </label>
          ))}
          <div className="flex gap-2 pt-1">
            <Button
              size="sm"
              disabled={busy || !pick}
              onClick={() => {
                if (pick) onChooseStack(pick);
                setOpen(false);
              }}
            >
              {copy.useStack}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {copy.cancel}
            </Button>
          </div>
        </fieldset>
      )}
      {needs.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs text-ink-faint">{copy.needs}</p>
          <div className="flex flex-wrap gap-1.5">
            {needs.map(([k, v]) => (
              <span key={k} title={v.evidence.join('\n')}>
                <Badge tone={v.level === 'high' ? 'brand' : 'neutral'}>
                  {k}: {v.level}
                </Badge>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
