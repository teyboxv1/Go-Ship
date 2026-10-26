import type { BuildCheck } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';

const TONE = { blocker: 'danger', major: 'warn', minor: 'neutral' } as const;

/** One check: phase, verdict, score and the findings with their file locations. */
export function BuildCheckCard({ check, t }: { check: BuildCheck; t: Record<string, string> }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">
          {t.phase} {check.phase}/{check.totalPhases}: {check.phaseTitle}
        </span>
        <Badge tone={check.passed ? 'success' : 'warn'}>
          {check.passed ? t.passed : t.needsFixes}
        </Badge>
        <span className="text-xs text-ink-faint">
          {t.score} {check.score} · {check.stats.files} {t.files} ·{' '}
          {check.stats.aiReviewed ? t.aiReviewed : t.staticOnly}
        </span>
      </div>
      <p className="text-sm text-ink-soft">{check.summary}</p>
      {check.findings.length > 0 && (
        <ul className="space-y-2">
          {check.findings.map((f) => (
            <li key={f.id} className="rounded-xl border border-line bg-surface px-3 py-2">
              <div className="flex items-start gap-2">
                <Badge tone={TONE[f.severity]}>{f.severity}</Badge>
                <span dir="auto" className="text-sm font-medium text-ink">
                  {f.title}
                </span>
              </div>
              {f.evidence.length > 0 && (
                <p className="mt-1 font-mono text-[11px] text-ink-faint" dir="ltr">
                  {f.evidence
                    .slice(0, 3)
                    .map((e) => `${e.path}${e.line ? `:${e.line}` : ''}`)
                    .join('  ·  ')}
                </p>
              )}
              <p dir="auto" className="mt-1 text-xs text-ink-soft">
                {f.fix}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
