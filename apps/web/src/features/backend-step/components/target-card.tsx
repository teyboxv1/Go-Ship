import type { BackendContract } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';

const TARGET_NAME: Record<BackendContract['target'], string> = {
  supabase: 'Supabase',
  typescript: 'TypeScript API + Postgres',
  laravel: 'Laravel + Postgres',
  builtin: 'Built-in database',
  none: '—',
};

/** Where the backend lives, why, and what the app needs (only dimensions that are not "none"). */
export function TargetCard({
  contract,
  copy,
}: {
  contract: BackendContract;
  copy: Record<string, string>;
}) {
  const needs = Object.entries(contract.capabilities).filter(([, v]) => v.level !== 'none');
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-ink-faint">{copy.target}</p>
        <span className="text-xs text-ink-faint">
          {copy.revision} {contract.revision}
        </span>
      </div>
      <p className="font-semibold text-lg text-ink">{TARGET_NAME[contract.target]}</p>
      <ul className="list-disc space-y-1 ps-5 text-sm text-ink-soft">
        {contract.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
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
