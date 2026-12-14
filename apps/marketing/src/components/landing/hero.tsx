import { ButtonLink } from '@/components/ui/button';
import { Wrap } from '@/components/ui/section';
import type { HeroCopy } from '@/content/types';
import { HeroArtifacts } from './hero-artifacts';

export function Hero({ copy }: { copy: HeroCopy }) {
  return (
    <div className="relative">
      <HeroArtifacts captions={copy.artifacts} />
      <Wrap className="hero-c relative z-[2] flex flex-col items-center justify-center text-center">
        <h1
          id="hero-h"
          className="max-w-[16ch] text-[clamp(42px,5.2vw,76px)] leading-[1.02] tracking-[-0.03em] text-balance"
        >
          {copy.title}
        </h1>
        <p className="mx-auto mt-7 max-w-[54ch] text-[clamp(17px,1.5vw,19px)] text-ink2 text-pretty">
          {copy.lead}
        </p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <ButtonLink href={copy.primaryCta.href}>
            {copy.primaryCta.label} <span aria-hidden="true">→</span>
          </ButtonLink>
          <ButtonLink href={copy.secondaryCta.href} variant="secondary">
            {copy.secondaryCta.label}
          </ButtonLink>
        </div>
      </Wrap>
    </div>
  );
}
