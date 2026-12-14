import type { ReactNode } from 'react';
import { Kicker } from '@/components/ui/kicker';
import { Section } from '@/components/ui/section';
import type { BenefitsCopy } from '@/content/types';

/* Line illustrations from the reference, one per benefit (decorative). */
const art: [ReactNode, ReactNode, ReactNode] = [
  <svg key="rules" width="72" height="56" viewBox="0 0 72 56" fill="none" strokeWidth="1.5">
    <path d="M4 10c8-6 14 4 22-2s12 6 18 0" stroke="var(--ink3)" strokeDasharray="3 4" />
    <rect x="18" y="24" width="50" height="28" rx="6" fill="var(--acc-soft)" stroke="var(--acc)" />
    <path d="M26 33h24M26 41h32" stroke="var(--acc)" />
  </svg>,
  <svg key="tests" width="72" height="56" viewBox="0 0 72 56" fill="none" strokeWidth="1.5">
    <circle cx="12" cy="28" r="7" fill="var(--acc-soft)" stroke="var(--acc)" />
    <circle cx="60" cy="12" r="6" stroke="var(--ink)" />
    <circle cx="60" cy="44" r="6" stroke="var(--ink)" />
    <path d="M19 28h16l19-16M35 28l19 16" stroke="var(--ink)" />
  </svg>,
  <svg key="hold" width="72" height="56" viewBox="0 0 72 56" fill="none" strokeWidth="1.5">
    <path d="M6 44c6-30 12-30 16 0s10-30 16 0" stroke="var(--ink3)" strokeDasharray="3 4" />
    <path d="M42 44 66 14" stroke="var(--acc)" strokeWidth="2" />
    <circle cx="66" cy="14" r="3.5" fill="var(--acc)" />
  </svg>,
];

export function Benefits({ id, copy }: { id: string; copy: BenefitsCopy }) {
  return (
    <Section id={id} labelledBy="benefits-h">
      <Kicker>{copy.kicker}</Kicker>
      <h2 id="benefits-h" className="max-w-[18ch] text-[clamp(34px,4.6vw,54px)]">
        {copy.title}
      </h2>
      <div className="mt-14 grid gap-[clamp(24px,3vw,48px)] border-t border-line pt-10 min-[821px]:grid-cols-3">
        {copy.items.map((item, n) => (
          <article key={item.title}>
            <div aria-hidden="true" className="mb-[26px]">
              {art[n]}
            </div>
            <h3 className="mb-3 text-[30px]">{item.title}</h3>
            <p className="max-w-[36ch] text-ink2">{item.body}</p>
          </article>
        ))}
      </div>
    </Section>
  );
}
