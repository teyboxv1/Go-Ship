import { ButtonLink } from '@/components/ui/button';
import { LogoMark } from '@/components/ui/icons';
import { Wrap } from '@/components/ui/section';
import type { SiteCopy } from '@/content/types';
import { HeaderScroll } from './header-scroll';
import { MobileNav } from './mobile-nav';
import { ThemeToggle } from './theme-toggle';

export function SiteHeader({ brandName, copy }: { brandName: string; copy: SiteCopy }) {
  return (
    <HeaderScroll>
      <Wrap className="flex h-[72px] items-center justify-between gap-4">
        <a
          href="/"
          className="flex items-center gap-2.5 font-serif text-2xl font-semibold tracking-tight text-ink no-underline"
        >
          <LogoMark />
          {brandName}
        </a>
        <nav aria-label={copy.navLabel} className="max-[820px]:hidden">
          <ul className="m-0 flex list-none gap-[30px] p-0">
            {copy.nav.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className="text-[15px] text-ink2 no-underline transition-colors hover:text-ink"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle labels={copy.theme} />
          {/* Below 521px the header CTA moves into the menu (the hero CTA is right below). */}
          <ButtonLink href={copy.headerCta.href} size="sm" className="max-[520px]:hidden">
            {copy.headerCta.label}
          </ButtonLink>
          <MobileNav
            items={copy.nav}
            cta={copy.headerCta}
            labels={{ navLabel: copy.navLabel, ...copy.menu }}
          />
        </div>
      </Wrap>
    </HeaderScroll>
  );
}
