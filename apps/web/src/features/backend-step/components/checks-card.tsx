import type { BackendCheck, VerificationStatus } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';

const TONE: Record<VerificationStatus, 'success' | 'danger' | 'warn' | 'neutral' | 'brand'> = {
  passed: 'success',
  failed: 'danger',
  warning: 'warn',
  not_applicable: 'neutral',
  not_verified: 'brand',
};

/**
 * The latest backend Build Check: statuses per item with where the evidence came from. Checks run
 * from the local MCP server (they read the project folder), so this card only shows results.
 */
export function ChecksCard({
  checks,
  copy,
}: {
  checks: BackendCheck[];
  copy: Record<string, string>;
}) {
  const last = checks[0];
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <h2 className="font-semibold text-ink">{copy.checkTitle}</h2>
      <p className="text-sm text-ink-soft">{copy.checkHowTo}</p>
      <code dir="ltr" className="block break-words rounded-lg bg-canvas p-3 text-xs text-ink-soft">
        {copy.checkSay}
      </code>
      {!last ? (
        <p className="text-sm text-ink-faint">{copy.noChecks}</p>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={last.passed ? 'success' : 'danger'}>
              {last.passed ? copy.checkPassed : copy.checkNotDone}
            </Badge>
            <span className="text-sm text-ink-soft">
              {copy.phase} {last.phase} / {last.totalPhases}: {last.phaseTitle}
            </span>
          </div>
          <p className="text-sm text-ink-soft">{last.summary}</p>
          <ul className="divide-y divide-line">
            {last.items
              .filter((x) => x.status !== 'not_applicable')
              .map((x) => (
                <li key={x.id} className="flex flex-wrap items-start gap-2 py-2 text-sm">
                  <Badge tone={TONE[x.status]}>{x.status.replace('_', ' ')}</Badge>
                  <span className="min-w-0 flex-1 text-ink">
                    {x.title}
                    <span className="block text-xs text-ink-faint">
                      {copy[`evidence_${x.evidence}`]} · {x.detail}
                    </span>
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}
