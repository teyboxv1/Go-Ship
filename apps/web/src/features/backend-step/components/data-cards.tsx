import type { BackendContract } from '@go-ship/schemas';
import { Badge } from '@/components/ui/badge';

type Copy = Record<string, string>;

/** Tables: name, kind, who owns the rows, and the column groups that must be unique. */
export function TablesCard({ contract, copy }: { contract: BackendContract; copy: Copy }) {
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <h2 className="font-semibold text-ink">
        {copy.tables} ({contract.entities.length})
      </h2>
      <ul className="divide-y divide-line">
        {contract.entities.map((e) => (
          <li key={e.table} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <code dir="ltr" className="break-all font-medium text-ink">
              {e.table}
            </code>
            {e.kind !== 'core' && <Badge>{e.kind}</Badge>}
            <span className="text-ink-faint">
              {copy.owner}: {e.owner.via === 'none' ? copy.public : e.owner.via}
            </span>
            {e.uniques.length > 0 && (
              <span dir="ltr" className="break-all text-ink-faint">
                {copy.unique}:{' '}
                {e.uniques.map((u) => `(${u.map((r) => r.field).join(', ')})`).join(' ')}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every business rule with how it is enforced and how it is tested. */
export function RulesCard({ contract, copy }: { contract: BackendContract; copy: Copy }) {
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
      <h2 className="font-semibold text-ink">
        {copy.rules} ({contract.invariants.length})
      </h2>
      <div className="thin-scroll overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead className="text-xs text-ink-faint">
            <tr>
              <th className="py-1.5 pe-3 font-normal">{copy.rule}</th>
              <th className="py-1.5 pe-3 font-normal" />
              <th className="py-1.5 pe-3 font-normal">{copy.enforced}</th>
              <th className="py-1.5 pe-3 font-normal">{copy.verified}</th>
              <th className="py-1.5 font-normal">{copy.status}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {contract.invariants.map((v) => (
              <tr key={v.id} className="align-top">
                <td dir="ltr" className="py-2 pe-3 text-ink-faint">
                  {v.source}
                </td>
                <td dir="auto" className="py-2 pe-3 text-ink-soft">
                  {v.statement} {v.needsReview && <Badge tone="warn">{copy.review}</Badge>}
                </td>
                <td className="py-2 pe-3 text-ink-soft">{v.enforcement}</td>
                <td className="py-2 pe-3 text-ink-soft">{v.verification}</td>
                <td className="py-2 text-ink-faint">{v.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
