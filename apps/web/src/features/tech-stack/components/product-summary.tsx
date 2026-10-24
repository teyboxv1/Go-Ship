import type { ProductBlueprint } from '@/lib/api-client/types';

type Labels = Record<'modules' | 'journey' | 'ui' | 'users' | 'unresolved', string>;

const H = ({ children }: { children: string }) => (
  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
    {children}
  </h3>
);

/** Read-only view of the Module 02 output. */
export function ProductSummary({ data, labels }: { data: ProductBlueprint; labels: Labels }) {
  const unresolved = [
    ...data.unresolved.conflicts,
    ...data.unresolved.openQuestions,
    ...data.unresolved.unconfirmedAssumptions,
  ];
  return (
    <div className="space-y-5">
      <div>
        <h2 dir="auto" className="font-serif text-2xl text-ink">
          {data.productOverview.name}
        </h2>
        <p dir="auto" className="mt-1 text-[15px] leading-relaxed text-ink-soft">
          {data.productOverview.description}
        </p>
      </div>
      <section>
        <H>{labels.users}</H>
        <ul className="flex flex-wrap gap-1.5">
          {data.targetUsers.map((u) => (
            <li key={u.text} dir="auto" className="rounded-full bg-hover px-2.5 py-0.5 text-sm">
              {u.text}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <H>{labels.modules}</H>
        <ul className="grid gap-2 sm:grid-cols-2">
          {data.modules.map((m) => (
            <li key={m.name} className="rounded-xl border border-line bg-white p-3">
              <p dir="auto" className="font-semibold text-ink">
                {m.name}
              </p>
              <ul className="mt-1 list-disc ps-4 text-sm text-ink-soft">
                {m.features.map((f) => (
                  <li key={f} dir="auto">
                    {f}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <H>{labels.journey}</H>
        {data.userJourneys.map((j) => (
          <p key={j.role} dir="auto" className="text-sm text-ink">
            <span className="font-semibold">{j.role}:</span> {j.steps.join(' → ')}
          </p>
        ))}
      </section>
      {data.uiDirection.length > 0 && (
        <section>
          <H>{labels.ui}</H>
          <ul className="list-disc ps-5 text-sm text-ink-soft">
            {data.uiDirection.map((u) => (
              <li key={u.text} dir="auto">
                {u.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      {unresolved.length > 0 && (
        <section>
          <H>{labels.unresolved}</H>
          <ul className="list-disc ps-5 text-sm text-amber-900">
            {unresolved.map((u) => (
              <li key={u} dir="auto">
                {u}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
