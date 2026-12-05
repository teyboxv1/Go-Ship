import { EmphasisText } from '@/components/ui/emphasis-text';
import type { BackendContract } from '@go-ship/schemas';

/** Failed checks (block the prompts), decisions for the user, and what Go Ship fixed itself. */
export function DecisionsCard({
  contract,
  copy,
}: {
  contract: BackendContract;
  copy: Record<string, string>;
}) {
  const failed = contract.validation.filter((f) => f.status === 'failed');
  const judgment = contract.validation.filter((f) => f.status === 'judgment');
  const fixed = contract.validation.filter((f) => f.status === 'autofix');
  const blocked = contract.blocked;
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <h2 className="font-semibold text-ink">{copy.decisions}</h2>
      {failed.length > 0 && (
        <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-3">
          <p className="mb-1 text-sm font-medium text-red-400">{copy.mustFix}</p>
          <ul className="list-disc space-y-1 ps-5 text-sm text-red-300">
            {failed.map((f) => (
              <li key={`${f.code}-${f.subject}-${f.message}`}>
                <EmphasisText text={f.message} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {blocked.length + judgment.length > 0 ? (
        <ul className="list-disc space-y-1 ps-5 text-sm text-amber-300">
          {blocked.map((b) => (
            <li key={b.capability}>
              <strong>{b.need}</strong>: {b.why}
            </li>
          ))}
          {judgment.map((f) => (
            <li key={`${f.code}-${f.subject}-${f.message}`}>
              <EmphasisText text={f.message} />
            </li>
          ))}
        </ul>
      ) : (
        failed.length === 0 && <p className="text-sm text-ink-soft">{copy.noDecisions}</p>
      )}
      {fixed.length > 0 && (
        <details className="text-sm text-ink-soft">
          <summary className="cursor-pointer text-ink-faint">
            {copy.fixed} ({fixed.length})
          </summary>
          <ul className="mt-2 list-disc space-y-1 ps-5">
            {fixed.map((f) => (
              <li key={`${f.code}-${f.subject}-${f.message}`}>
                <EmphasisText text={f.message} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
