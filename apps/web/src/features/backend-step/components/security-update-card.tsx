import { EmphasisText } from '@/components/ui/emphasis-text';
import type { SecurityUpdateView } from '@/lib/api-client/backend';

/** C0: an earlier revision had access this one does not — what changed and how to apply it. */
export function SecurityUpdateCard({
  update,
  copy,
}: {
  update: SecurityUpdateView;
  copy: Record<string, string>;
}) {
  const revs = update.fromRevisions.map((r) => `r${r}`).join(', ');
  const list = (title: string, items: string[]) =>
    items.length > 0 && (
      <div>
        <p className="text-sm font-medium text-amber-200">{title}</p>
        <ul className="list-disc space-y-1 ps-5 text-sm text-amber-100/90">
          {items.map((x) => (
            <li key={x}>
              <EmphasisText text={x} />
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <section
      role="alert"
      className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-5"
    >
      <h2 className="font-semibold text-amber-300">{copy.securityTitle}</h2>
      <p className="text-sm text-amber-100">{copy.securityIntro!.replace('{revs}', revs)}</p>
      {list(copy.securityChanges!, update.changes)}
      {list(copy.securityFunctions!, update.removedFunctions)}
      {list(copy.securityHeld!, update.held)}
      {update.files.length > 0 && (
        <div>
          <p className="text-sm font-medium text-amber-200">{copy.securityFiles}</p>
          <ul dir="ltr" className="space-y-1 text-sm text-amber-100/90">
            {update.files.map((f) => (
              <li key={f}>
                <code className="break-all">{f}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-sm text-amber-100">{copy.securitySteps}</p>
    </section>
  );
}
