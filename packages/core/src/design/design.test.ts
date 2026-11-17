import { describe, expect, it } from 'vitest';
import { designData } from '@go-ship/content';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { applyDesignChoice } from './apply';
import { designSignals, rankProducts } from './match';
import { contrast, darkPalette, ensureContrast } from './color';
import { buildDesignOptions } from './options';
import { designSection, designSkill } from './text';

const c = (id: string, text: string) => ({
  id,
  text,
  source: 'user' as const,
  status: 'confirmed' as const,
});
const coffee = emptyBlueprint({
  summary: 'A PWA for a small coffee shop: menu, pickup orders, loyalty stars.',
  targetUsers: [c('u', 'Coffee shop customers')],
  coreFeatures: [c('f', 'Menu with prices and pictures'), c('g', 'Order for pickup')],
  uiDirection: [c('ui', 'Clean and warm, coffee colors')],
});
const options = (rtl = true, bp = coffee) =>
  buildDesignOptions({
    blueprint: bp,
    projectName: 'Bean There',
    language: 'en',
    rtl,
    data: designData,
  });

describe('buildDesignOptions', () => {
  it('the user\'s style words win over the category default ("clean" → minimalism)', () => {
    const [rec, alt] = options();
    expect(rec!.style.name).toBe('Minimalism & Swiss Style');
    expect(alt!.style.name).toBe('Vibrant & Block-based'); // the café default stays available
  });

  it('warm palettes get warm neutrals instead of cool slate greys', () => {
    const [rec] = options();
    for (const k of ['muted', 'mutedForeground'] as const) {
      expect(rec!.palette[k]).not.toBe(k === 'muted' ? '#EDEEF0' : '#475569');
    }
    expect(contrast(rec!.palette.mutedForeground, rec!.palette.background)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('returns three distinct directions, best product first', () => {
    const [rec, alt, own] = options();
    expect([rec!.id, alt!.id, own!.id]).toEqual(['recommended', 'alternative', 'your-words']);
    expect(rec!.productType).toBe('Bakery/Cafe');
    expect(own!.palette.primary).not.toBe(rec!.palette.primary);
    expect(alt!.style.id === rec!.style.id && alt!.fonts.pairing === rec!.fonts.pairing).toBe(
      false,
    );
  });

  it("three different styles, all for the user's own product, with whole-word reasons", () => {
    const all = options();
    expect(new Set(all.map((o) => o.style.id)).size).toBe(3);
    expect(all.map((o) => o.productType)).toEqual(['Bakery/Cafe', 'Bakery/Cafe', 'Bakery/Cafe']);
    for (const o of all) {
      expect(o.reasons[0]).toBe('Fits Bean There: a Bakery/Cafe product.');
      for (const r of o.reasons) expect(r).not.toMatch(/…|\.\.\./);
    }
    expect(all[0]!.reasons[1]).toMatch(/because you asked for “.*clean.*”/);
    expect(all[2]!.reasons).toContain(
      'Colors picked from your words: “Clean and warm, coffee colors”.',
    );
  });

  it('ignores generic words like "shop" when matching the product', () => {
    const [rec] = options();
    expect(rec!.productType).not.toMatch(/florist/i);
  });

  it('every palette passes WCAG AA text contrast', () => {
    for (const o of options()) expect(o.contrast.every((x) => x.passes)).toBe(true);
  });

  it('adds Arabic fonts only for RTL projects', () => {
    expect(options(true)[0]!.fonts.arabicBody).toBeTruthy();
    expect(options(false)[0]!.fonts.arabicBody).toBeNull();
  });

  it('uses dark mode when the look words ask for it', () => {
    const dark = emptyBlueprint({ ...coffee, uiDirection: [c('ui', 'Dark and moody')] });
    expect(options(false, dark)[0]!.mode).toBe('dark');
  });

  it('falls back to a general product when nothing matches', () => {
    const [rec] = options(false, emptyBlueprint({ summary: 'xyzzy' }));
    expect(rec!.productType).toBeTruthy();
  });
});

describe('color', () => {
  it('ensureContrast fixes failing text tokens', () => {
    const p = { ...options()[0]!.palette, onPrimary: options()[0]!.palette.primary };
    const { palette, checks } = ensureContrast(p);
    expect(contrast(palette.onPrimary, palette.primary)).toBeGreaterThanOrEqual(4.5);
    expect(checks.every((x) => x.passes)).toBe(true);
  });

  it('darkPalette keeps brand colors and darkens surfaces', () => {
    const light = options()[0]!.palette;
    const dark = darkPalette(light);
    expect(dark.primary).toBe(light.primary);
    expect(contrast(dark.background, '#000000')).toBeLessThan(2);
  });
});

describe('applyDesignChoice', () => {
  it('applies overrides and keeps contrast', () => {
    const ds = applyDesignChoice('p1', options()[0]!, {
      primary: '#FDE68A',
      headingFont: 'Lora',
      mode: 'dark',
    });
    expect(ds.palette.primary).toBe('#FDE68A');
    expect(ds.fonts.heading).toBe('Lora');
    expect(ds.fonts.googleFontsUrl).toContain('family=Lora');
    expect(ds.mode).toBe('dark');
    expect(ds.customized).toEqual(['primary', 'mode', 'headingFont']);
    expect(ds.contrast.every((x) => x.passes)).toBe(true);
  });

  it('marks an untouched default as unconfirmed', () => {
    const ds = applyDesignChoice('p1', options()[0]!, {}, false);
    expect(ds.confirmed).toBe(false);
    expect(ds.customized).toEqual([]);
  });
});

describe('design text', () => {
  const ds = applyDesignChoice('p1', options()[0]!, {});

  it('designSection lists tokens, fonts, Arabic stack and checklist', () => {
    const s = designSection(ds, designData);
    expect(s).toContain('## Design System');
    expect(s).toContain(`--primary: ${ds.palette.primary};`);
    expect(s).toContain(ds.fonts.arabicBody!);
    expect(s).toContain('### UI quality checklist');
  });

  it('designSkill is a skill file with RTL rules and the MIT credit', () => {
    const s = designSkill(ds, designData, 'Bean There');
    expect(s.startsWith('---\nname: ui-ux\n')).toBe(true);
    expect(s).toContain('Right-to-left');
    expect(s).toContain('UI UX Pro Max');
  });
});

describe('palette and font sanity', () => {
  it('turns saturated body text into a dark neutral on light palettes', async () => {
    const { neutralText } = await import('./color');
    const p = neutralText({
      background: '#EFF6FF',
      foreground: '#1E40AF',
      card: '#FFFFFF',
      cardForeground: '#1E40AF',
      primary: '#1E3A8A',
      onPrimary: '#FFFFFF',
      secondary: '#3B82F6',
      onSecondary: '#000000',
      accent: '#EA580C',
      onAccent: '#000000',
      muted: '#E9EEF5',
      mutedForeground: '#475569',
      border: '#BFDBFE',
      destructive: '#DC2626',
      onDestructive: '#FFFFFF',
      ring: '#1E3A8A',
    });
    expect(p.foreground).not.toBe('#1E40AF');
    expect(p.cardForeground).toBe(p.foreground);
    expect(p.primary).toBe('#1E3A8A');
  });

  it('swaps a serif heading pairing for a sans one on a minimal/Swiss style', async () => {
    const { fontForStyle } = await import('./options');
    const serif = {
      id: 's',
      name: 'News',
      category: 'Serif + Sans',
      heading: 'Newsreader',
      body: 'Roboto',
      mood: [],
      bestFor: '',
      googleFontsUrl: '',
      notes: '',
    };
    const sans = { ...serif, id: 'x', category: 'Sans + Sans', heading: 'Inter', body: 'Inter' };
    const swiss = { name: 'Minimalism & Swiss Style' } as Parameters<typeof fontForStyle>[0];
    const editorial = { name: 'Editorial Grid / Magazine' } as Parameters<typeof fontForStyle>[0];
    expect(fontForStyle(swiss, serif, [serif, sans]).heading).toBe('Inter');
    expect(fontForStyle(editorial, serif, [serif, sans]).heading).toBe('Newsreader');
  });
});

describe('product type matching ignores back-office words', () => {
  const mk = (t: string) => ({ id: t, text: t, status: 'confirmed', source: 'user' }) as never;
  const top = (name: string, summary: string, feats: string[]) => {
    const bp = { ...emptyBlueprint(), summary, coreFeatures: feats.map(mk) };
    const s = designSignals(bp as never, name, designData.synonyms);
    return rankProducts(designData.products, s.productText, s.productWords, s.coreWords)[0]!.p.name;
  };

  it('a travel site with an admin dashboard is travel, not an IoT dashboard', () => {
    expect(
      top(
        'Travel Booking Platform',
        'Search and book flights and hotels worldwide, with an admin dashboard for analytics.',
        ['Flight search', 'Admin booking statistics and analytics', 'Homepage destinations'],
      ),
    ).toMatch(/travel/i);
  });

  it('a perfume store is e-commerce', () => {
    expect(
      top('Saudi Perfume Store', 'An online perfume store with an admin dashboard.', [
        'Homepage promotional banner',
        'Shopping cart',
        'Admin store analytics',
      ]),
    ).toMatch(/e-commerce/i);
  });
});

describe('fonts fit the language', () => {
  it('a travel site in English never gets a Hebrew, Arabic or Japanese pairing', () => {
    const travel = {
      ...emptyBlueprint(),
      summary: 'Search and book flights and hotels worldwide.',
      coreFeatures: [
        { id: 'f', text: 'Flight search', status: 'confirmed', source: 'user' },
      ] as never,
      uiDirection: [
        {
          id: 'u',
          text: 'Clean, professional, white and blue',
          status: 'confirmed',
          source: 'user',
        },
      ] as never,
    };
    const all = buildDesignOptions({
      blueprint: travel,
      projectName: 'Travel Booking Platform',
      language: 'en',
      rtl: false,
      data: designData,
    });
    for (const o of all) expect(o.fonts.heading).not.toMatch(/hebrew|arabic|japanese|jp\b/i);
  });
});

describe('readable body font', () => {
  it('a booking or shopping product never gets a serif body font; a blog may', async () => {
    const { readableBody } = await import('./options');
    const base = { mood: [], bestFor: '', googleFontsUrl: '', notes: '' };
    const classic = {
      ...base,
      id: 'c',
      name: 'Editorial Classic',
      category: 'Serif + Serif',
      heading: 'Cormorant Garamond',
      body: 'Libre Baskerville',
    };
    const sans = {
      ...base,
      id: 's',
      name: 'Modern',
      category: 'Sans + Sans',
      heading: 'Inter',
      body: 'Inter',
    };
    expect(readableBody(classic, [classic, sans], 'Travel/Tourism Agency').body).toBe('Inter');
    expect(readableBody(classic, [classic, sans], 'News/Blog').body).toBe('Libre Baskerville');
  });
});

describe('travel booking design (familiar, white and blue)', () => {
  const travel = {
    ...emptyBlueprint(),
    summary: 'Search and book flights and hotels worldwide, with an admin dashboard.',
    coreFeatures: [
      { id: 'f', text: 'Flight search with filters', status: 'confirmed', source: 'user' },
      { id: 'h', text: 'Hotel booking and reviews', status: 'confirmed', source: 'user' },
    ] as never,
    uiDirection: [
      { id: 'u1', text: 'Color scheme of white and blue', status: 'confirmed', source: 'user' },
      {
        id: 'u2',
        text: 'Familiar layout similar to typical flight and hotel booking sites',
        status: 'confirmed',
        source: 'user',
      },
    ] as never,
  };
  const all = buildDesignOptions({
    blueprint: travel,
    projectName: 'Travel Booking Platform',
    language: 'en',
    rtl: false,
    data: designData,
  });

  it('recommends a clean conventional style, not magazine or aurora', () => {
    expect(all[0]!.style.name).toBe('Minimalism & Swiss Style');
    expect(all.map((o) => o.style.name)).not.toContain('Editorial Grid / Magazine');
  });

  it('buttons keep a blue brand color with white text', async () => {
    const { contrast } = await import('./color');
    for (const o of all) {
      if (o.mode === 'light') {
        expect(contrast(o.palette.primary, o.palette.onPrimary)).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(all[0]!.palette.onPrimary).toBe('#FFFFFF');
  });
});

it('a light "white and blue" request gets no dark style among the options', () => {
  const c = (id: string, text: string) =>
    ({ id, text, status: 'confirmed', source: 'user' }) as never;
  const all = buildDesignOptions({
    blueprint: {
      ...emptyBlueprint(),
      summary: 'Book flights and hotels.',
      coreFeatures: [c('f', 'Flight search')],
      uiDirection: [c('a', 'Color scheme of white and blue'), c('b', 'Familiar layout')],
    },
    projectName: 'Travel Booking Platform',
    language: 'en',
    rtl: false,
    data: designData,
  });
  for (const o of all) expect(o.style.name).not.toMatch(/dark/i);
});
