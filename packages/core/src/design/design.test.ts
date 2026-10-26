import { describe, expect, it } from 'vitest';
import { designData } from '@go-ship/content';
import { emptyBlueprint } from '../grill-up/test-helpers';
import { applyDesignChoice } from './apply';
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
