import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { SkipLink } from '@/components/layout/skip-link';
import { ButtonLink } from '@/components/ui/button';
import { Kicker } from '@/components/ui/kicker';
import { Section } from '@/components/ui/section';
import { SECTION, siteCopy } from '@/content/site';
import { siteConfig } from '@/lib/site-config';

/** M1 shell: header, a temporary hero and the early-access placeholder. M2 adds the sections. */
export default function HomePage() {
  const { home } = siteCopy;
  return (
    <>
      <SkipLink label={siteCopy.skipLink} />
      <SiteHeader brandName={siteConfig.brandName} copy={siteCopy} />
      <main id="main" tabIndex={-1}>
        <Section labelledBy="hero-h" className="text-center">
          <h1
            id="hero-h"
            className="mx-auto max-w-[16ch] text-[clamp(42px,5.2vw,76px)] leading-[1.02] tracking-[-0.03em] text-balance"
          >
            {home.title}
          </h1>
          <p className="mx-auto mt-7 max-w-[54ch] text-[clamp(17px,1.5vw,19px)] text-ink2 text-pretty">
            {home.lead}
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <ButtonLink href={home.primaryCta.href}>
              {home.primaryCta.label} <span aria-hidden="true">→</span>
            </ButtonLink>
          </div>
        </Section>
        <Section id={SECTION.earlyAccess} labelledBy="early-access-h" className="bg-bg2">
          <Kicker>{siteCopy.headerCta.label}</Kicker>
          <h2 id="early-access-h" className="max-w-[18ch] text-[clamp(34px,4.6vw,54px)]">
            {home.earlyAccessTitle}
          </h2>
          <p className="mt-[18px] max-w-[58ch] text-ink2">{home.earlyAccessBody}</p>
        </Section>
      </main>
      <SiteFooter
        brandName={siteConfig.brandName}
        copy={siteCopy}
        year={new Date().getFullYear()}
      />
    </>
  );
}
