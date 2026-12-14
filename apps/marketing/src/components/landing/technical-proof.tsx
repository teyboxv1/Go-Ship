import { CodePanel } from '@/components/ui/code-panel';
import { Section } from '@/components/ui/section';
import { SectionHeading } from '@/components/ui/section-heading';
import type { ProofCopy, ProofItem } from '@/content/types';

function ProofCard({ item, copy }: { item: ProofItem; copy: ProofCopy }) {
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-line bg-card p-[clamp(18px,2.2vw,26px)]">
      <p className="m-0 mb-2 text-[13px] font-medium text-acc-ink">{item.label}</p>
      <h3 className="mb-2 text-[23px]/[1.2]">{item.title}</h3>
      <p className="m-0 mb-5 text-[15px] text-ink2">{item.body}</p>
      <div className="mt-auto">
        <CodePanel
          lines={item.excerpt}
          file={item.source.slice(item.source.lastIndexOf('/') + 1)}
        />
        <dl className="m-0 mt-4 grid gap-1.5 text-[12.5px]">
          {[
            [copy.sourceLabel, item.source],
            [copy.checkedByLabel, item.checkedBy],
          ].map(([term, path]) => (
            <div key={term} className="flex min-w-0 gap-2">
              <dt className="w-[76px] flex-none text-ink3">{term}</dt>
              <dd className="m-0 min-w-0 font-mono text-ink2 [overflow-wrap:anywhere]" dir="ltr">
                {path}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </article>
  );
}

/** Technical proof: sourced excerpts from the repository (kept true by proof.test.ts). */
export function TechnicalProof({ id, copy }: { id: string; copy: ProofCopy }) {
  return (
    <Section id={id} labelledBy="proof-h" className="border-t border-line">
      <SectionHeading id="proof-h" kicker={copy.kicker} title={copy.title} lead={copy.lead} />
      <div className="mt-12 grid gap-5 min-[900px]:grid-cols-2">
        {copy.items.map((item) => (
          <ProofCard key={item.label} item={item} copy={copy} />
        ))}
      </div>
      <p className="mt-6 max-w-[70ch] text-sm text-ink3">{copy.note}</p>
    </Section>
  );
}
