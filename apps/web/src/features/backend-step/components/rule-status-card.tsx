import { Badge } from '@/components/ui/badge';
import type { RuleStatusView } from '@/lib/api-client/backend';

const TONE: Record<RuleStatusView['state'], 'success' | 'danger' | 'warn' | 'neutral' | 'brand'> = {
  enforced: 'success',
  enforced_untested: 'neutral',
  requires_implementation: 'brand',
  implemented_not_verified: 'warn',
  reported: 'success',
  failed: 'danger',
  blocked: 'danger',
};

/**
 * V1: what Go Ship enforces, what the coding agent must build, and what the user's own test runs
 * reported, per critical rule (presentational: the states come from core `ruleStatuses`).
 */
export function RuleStatusCard({
  rules,
  copy,
}: {
  rules: RuleStatusView[];
  copy: Record<string, string>;
}) {
  const counts = Object.keys(TONE)
    .map((s) => [s, rules.filter((r) => r.state === s).length] as const)
    .filter(([, n]) => n > 0);
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <h2 className="font-semibold text-ink">{copy.title}</h2>
      <p className="text-sm text-ink-soft">{copy.intro}</p>
      {rules.length === 0 ? (
        <p className="text-sm text-ink-faint">{copy.none}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {counts.map(([s, n]) => (
              <Badge key={s} tone={TONE[s as RuleStatusView['state']]}>
                {copy[s]}: {n}
              </Badge>
            ))}
          </div>
          <ul className="divide-y divide-line">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-2 py-2 text-sm">
                <Badge tone={TONE[r.state]}>{copy[r.state]}</Badge>
                <span className="min-w-0 flex-1 text-ink" dir="auto">
                  <span dir="ltr" className="text-ink-faint">
                    {r.id}
                  </span>{' '}
                  {r.statement}
                  <span className="block text-xs text-ink-faint" dir="auto">
                    {r.detail}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
