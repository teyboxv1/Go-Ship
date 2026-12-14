import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import HomePage from '@/app/page';

/*
 * The whole home page, rendered to static HTML: structure, CTA targets and the honest-content
 * rules from plan §11.4 (release-blocking).
 */
const html = renderToStaticMarkup(<HomePage />);
const text = html
  .replace(/<svg[\s\S]*?<\/svg>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#x27;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ');
const all = (re: RegExp) => [...html.matchAll(re)].map((m) => m[1] ?? '');

describe('home page structure', () => {
  it('has exactly one h1 and no skipped heading levels', () => {
    const levels = all(/<h([1-6])[\s>]/g).map(Number);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    levels.forEach((level, n) => {
      if (n > 0) expect(level - (levels[n - 1] ?? 1)).toBeLessThanOrEqual(1);
    });
  });

  it('points every in-page link at a section that exists', () => {
    const ids = new Set(all(/\sid="([^"]+)"/g));
    const targets = all(/href="#([^"]+)"/g);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) expect(ids, `#${target}`).toContain(target);
  });

  it('sends every major CTA to the same waitlist section', () => {
    const ctas = all(/<a[^>]*href="(#[^"]+)"[^>]*>Join the waitlist/g);
    expect(ctas.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ctas)).toEqual(new Set(['#early-access']));
  });

  it('labels every landmark section by its heading', () => {
    for (const id of all(/<section[^>]*aria-labelledby="([^"]+)"/g)) {
      expect(html).toContain(`id="${id}"`);
    }
  });

  it('keeps the hero artifacts decorative', () => {
    expect(html).toMatch(/<div class="floaters" aria-hidden="true">/);
  });
});

describe('honest content (plan §11.4)', () => {
  it('shows no pricing, credits, money or plan names', () => {
    expect(text).not.toMatch(
      /pric|credit|\$|€|£|per month|\/mo\b|starter|\bpro\b plan|subscription/i,
    );
  });

  it('shows no metrics, percentages, testimonials or unverified claims', () => {
    expect(text).not.toMatch(/\d+\s?%|\d+x faster|testimonial|trusted by|customers say/i);
    expect(text).not.toMatch(/production-ready|\bsecure\b|guarantee|success rate|bug-free/i);
  });

  it('labels the not-yet-built codebase connection as planned', () => {
    expect(text).toMatch(/codebase as it grows is planned/);
  });

  it('keeps the non-affiliation note next to the tool names', () => {
    expect(text).toMatch(/isn't affiliated with or endorsed by them/);
  });
});

describe('FAQ', () => {
  it('uses native details/summary with the first answer open', () => {
    const items = all(/<details([^>]*)>/g);
    expect(items.length).toBeGreaterThanOrEqual(5);
    expect(items[0]).toContain('open');
    expect(items.slice(1).every((attrs) => !attrs.includes('open'))).toBe(true);
  });
});

describe('early access shell (form disabled until M5)', () => {
  const form = /<form[^>]*>[\s\S]*?<\/form>/.exec(html)?.[0] ?? '';

  it('cannot send anything: no action, no method, a disabled fieldset', () => {
    expect(form).not.toMatch(/\saction=|\smethod=/);
    expect(form).toMatch(/<fieldset disabled=""/);
  });

  it('labels the email field and leaves the updates box unticked', () => {
    expect(form).toMatch(/<label for="ea-email"/);
    expect(form).toMatch(/<input id="ea-email" type="email"/);
    expect(form).not.toMatch(/checked/);
  });

  it('tells the visitor it is not open yet, in a status region', () => {
    expect(form).toMatch(/role="status"[^>]*>The waitlist opens here soon\./);
  });
});

describe('how it works (tabs island)', () => {
  it('has three tabs, the first selected, each controlling a panel', () => {
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map((m) => m[0]);
    const outer = tabs.filter((t) => !t.includes('gs-step'));
    expect(outer).toHaveLength(3);
    expect(outer[0]).toContain('aria-selected="true"');
    for (const tab of outer) {
      const panel = /aria-controls="([^"]+)"/.exec(tab)![1];
      expect(html).toContain(`id="${panel}"`);
    }
    expect(outer.filter((t) => t.includes('tabindex="0"'))).toHaveLength(1);
  });

  it('walks through four steps with exactly one selected', () => {
    const steps = [...html.matchAll(/<button[^>]*role="tab"[^>]*gs-step[^>]*>/g)].map((m) => m[0]);
    expect(steps).toHaveLength(4);
    expect(steps.filter((s) => s.includes('aria-selected="true"'))).toHaveLength(1);
  });

  it('labels the examples as illustrative, not measured', () => {
    expect(text).toMatch(/Illustrative example, not a real test result/);
    expect(text).toMatch(/Illustrative mockups, not test results/);
  });

  it('compares the six areas the plan changes', () => {
    for (const area of [
      'Product requirements',
      'User journeys',
      'Business rules',
      'Backend constraints',
      'Permissions and access',
      'Verification',
    ])
      expect(html).toMatch(new RegExp(`<th scope="row">${area}</th>`));
  });
});

describe('technical proof', () => {
  it('names a repository source and a check for every excerpt', () => {
    const section = /<section id="proof"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
    expect(section.match(/<article/g)).toHaveLength(6);
    expect(section.match(/<dt[^>]*>Source<\/dt>/g)).toHaveLength(6);
    expect(section.match(/<dt[^>]*>Checked by<\/dt>/g)).toHaveLength(6);
  });
});
