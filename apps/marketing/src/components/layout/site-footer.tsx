import { LogoMark } from '@/components/ui/icons';
import { Wrap } from '@/components/ui/section';
import type { SiteCopy } from '@/content/types';

export function SiteFooter({
  brandName,
  copy,
  year,
}: {
  brandName: string;
  copy: SiteCopy;
  year: number;
}) {
  return (
    <footer className="pb-12 pt-10">
      <Wrap>
        <div className="flex flex-wrap items-center justify-between gap-5 border-t border-line pt-8 text-sm text-ink3">
          <a
            href="/"
            className="flex items-center gap-2.5 font-serif text-xl font-semibold text-ink no-underline"
          >
            <LogoMark size={24} />
            {brandName}
          </a>
          <span>{copy.footer.tagline}</span>
          <nav aria-label={copy.footer.legalLabel} className="flex gap-[22px]">
            {copy.footer.legal.map((item) => (
              <a key={item.href} href={item.href} className="no-underline hover:text-ink">
                {item.label}
              </a>
            ))}
          </nav>
          <span>
            © {year} {brandName}
          </span>
        </div>
        <p className="mt-6 text-[13px] text-ink3">{copy.footer.notAffiliated}</p>
      </Wrap>
    </footer>
  );
}
