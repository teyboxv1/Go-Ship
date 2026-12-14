import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/section';
import { siteCopy } from '@/content/site';

export default function NotFound() {
  const { notFound } = siteCopy;
  return (
    <main id="main">
      <Section labelledBy="nf-h" className="text-center">
        <h1 id="nf-h" className="text-[clamp(34px,4.6vw,54px)]">
          {notFound.title}
        </h1>
        <p className="mt-4 text-ink2">{notFound.body}</p>
        <div className="mt-8">
          <ButtonLink href="/">{notFound.home}</ButtonLink>
        </div>
      </Section>
    </main>
  );
}
