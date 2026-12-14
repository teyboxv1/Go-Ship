import { Benefits } from '@/components/landing/benefits';
import { EarlyAccess } from '@/components/landing/early-access';
import { Faq } from '@/components/landing/faq';
import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { TechnicalProof } from '@/components/landing/technical-proof';
import { ToolCompatibility } from '@/components/landing/tool-compatibility';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { SkipLink } from '@/components/layout/skip-link';
import { homeCopy } from '@/content/en/home';
import { SECTION, siteCopy } from '@/content/site';
import { siteConfig } from '@/lib/site-config';

/** Home page. Client islands: header scroll, theme toggle, mobile menu, How it works tabs. */
export default function HomePage() {
  const { brandName } = siteConfig;
  const home = homeCopy(brandName);
  return (
    <>
      <SkipLink label={siteCopy.skipLink} />
      <SiteHeader brandName={brandName} copy={siteCopy} />
      <main id="main" tabIndex={-1}>
        <section aria-labelledby="hero-h" className="relative overflow-hidden">
          <Hero copy={home.hero} />
          <ToolCompatibility copy={home.tools} />
        </section>
        <HowItWorks id={SECTION.howItWorks} copy={home.howItWorks} />
        <Benefits id={SECTION.benefits} copy={home.benefits} />
        <TechnicalProof id={SECTION.proof} copy={home.proof} />
        <Faq id={SECTION.faq} copy={home.faq} />
        <EarlyAccess id={SECTION.earlyAccess} copy={home.earlyAccess} />
      </main>
      <SiteFooter brandName={brandName} copy={siteCopy} year={new Date().getFullYear()} />
    </>
  );
}
