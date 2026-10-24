'use client';
import Link from 'next/link';
import { ErrorState, Loading } from '@/components/ui/state';
import { blueprintDictionary } from '@/lib/i18n/blueprint-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { ProductSummary } from '../components/product-summary';
import { useProductBlueprint } from '../hooks/use-product-blueprint';

/** Entry of Module 03: shows the Product Blueprint received from Grill Up. */
export function TechStackContainer({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const d = blueprintDictionary[lang];
  const { data, error } = useProductBlueprint(projectId);
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
        <p className="font-serif text-2xl text-ink">{d.techTitle}</p>
        <p className="mt-1 text-[15px] text-ink-soft">{d.techBody}</p>
        <Link
          href={`/projects/${encodeURIComponent(projectId)}`}
          className="mt-3 inline-block text-sm text-accent underline"
        >
          ← {d.backToGrill}
        </Link>
      </div>
      {error && <ErrorState message={error} />}
      {!data && !error && <Loading />}
      {data && (
        <ProductSummary
          data={data}
          labels={{
            modules: d.modules,
            journey: d.journey,
            ui: d.ui,
            users: d.users,
            unresolved: d.unresolved,
          }}
        />
      )}
    </div>
  );
}
