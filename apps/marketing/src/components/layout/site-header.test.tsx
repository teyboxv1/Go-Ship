import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { siteCopy } from '@/content/site';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

describe('site chrome', () => {
  const header = renderToStaticMarkup(<SiteHeader brandName="Brand X" copy={siteCopy} />);
  const footer = renderToStaticMarkup(
    <SiteFooter brandName="Brand X" copy={siteCopy} year={2030} />,
  );

  it('uses the configured brand name, not a hard-coded one', () => {
    expect(header).toContain('Brand X');
    expect(footer).toContain('© 2030 Brand X');
  });

  it('labels the main and legal navigation landmarks', () => {
    expect(header).toContain(`aria-label="${siteCopy.navLabel}"`);
    expect(footer).toContain(`aria-label="${siteCopy.footer.legalLabel}"`);
  });

  it('sends the header CTA to the early-access section', () => {
    expect(header).toContain('href="#early-access"');
  });

  it('renders a neutral theme-toggle label before hydration', () => {
    expect(header).toContain(`aria-label="${siteCopy.theme.fallback}"`);
  });

  it('shows no pricing on the launch site', () => {
    expect(`${header}${footer}`).not.toMatch(/pricing|\$\d/i);
  });
});
