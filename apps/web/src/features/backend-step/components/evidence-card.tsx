import type { OperationVerification } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';

const OP_TONE = { granted: 'success', default: 'neutral', held: 'danger' } as const;

/**
 * C2-E: what is checked for each action, as separate facts (presentational). There is no single
 * "verified" badge: a decision, enforcement, generated tests, a test run and a deployed database
 * are different things, and untested or unsupported cases are always shown.
 */
export function EvidenceCard({
  operations,
  t,
}: {
  operations: OperationVerification[];
  t: Record<string, string>;
}) {
  const yes = (b: boolean) => <Badge tone={b ? 'success' : 'warn'}>{b ? t.yes : t.no}</Badge>;
  return (
    <details className="rounded-xl border border-line bg-surface p-5">
      <summary className="cursor-pointer font-semibold text-ink">{t.evidence}</summary>
      <p className="mt-2 text-sm text-ink-soft">{t.evidenceIntro}</p>
      <ul className="mt-3 space-y-2">
        {operations.map((o) => (
          <li key={o.operation} className="space-y-1 rounded-lg border border-line p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span dir="ltr" className="text-sm font-medium text-ink">
                {o.operation}
              </span>
              <Badge tone={OP_TONE[o.access]}>{t[`op_${o.access}`]}</Badge>
            </div>
            <div className="grid gap-1 text-ink-soft sm:grid-cols-2">
              <div>
                {t.evConfirmed}: {yes(o.confirmed)}
              </div>
              <div>
                {t.evEnforceable}: {yes(o.enforceable)}
              </div>
              <div>
                {t.evTests}: <strong>{o.tests.generated}</strong>
                {o.tests.untested > 0 && (
                  <>
                    {' '}
                    · {o.tests.untested} {t.evUntested}
                  </>
                )}
                {o.tests.unsupportedBehavior > 0 && (
                  <>
                    {' '}
                    · {o.tests.unsupportedBehavior} {t.evUnsupported}
                  </>
                )}
                {o.tests.notApplicable > 0 && (
                  <>
                    {' '}
                    · {o.tests.notApplicable} {t.evNotApplicable}
                  </>
                )}
              </div>
              <div>
                {t.evExecuted}: {t[`executed_${o.executed.replace(/-/g, '_')}`]}
              </div>
              <div>
                {t.evDeployed}: {t.deployedNotVerified}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
