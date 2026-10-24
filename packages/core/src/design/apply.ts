import type { DesignChooseInput, DesignOption, DesignSystem } from '@go-ship/schemas';
import { darkPalette, ensureContrast, readableOn } from './color';

type Overrides = NonNullable<DesignChooseInput['overrides']>;

/**
 * The user's pick plus their tweaks (primary/accent color, fonts, mode).
 * Text colors on changed brand colors are recomputed so contrast stays WCAG AA.
 */
export function applyDesignChoice(
  projectId: string,
  option: DesignOption,
  o: Overrides,
  confirmed = true,
): DesignSystem {
  let palette = { ...option.palette };
  const customized: string[] = [];
  if (o.primary) {
    palette = { ...palette, primary: o.primary, onPrimary: readableOn(o.primary), ring: o.primary };
    customized.push('primary');
  }
  if (o.accent) {
    palette = { ...palette, accent: o.accent, onAccent: readableOn(o.accent) };
    customized.push('accent');
  }
  const mode = o.mode ?? option.mode;
  if (mode !== option.mode) customized.push('mode');
  if (mode === 'dark') palette = darkPalette(palette);
  const { palette: fixed, checks } = ensureContrast(palette);
  const fonts = {
    ...option.fonts,
    ...(o.headingFont ? { heading: o.headingFont } : {}),
    ...(o.bodyFont ? { body: o.bodyFont } : {}),
  };
  if (o.headingFont) customized.push('headingFont');
  if (o.bodyFont) customized.push('bodyFont');
  if (o.headingFont || o.bodyFont)
    fonts.googleFontsUrl = googleFontsUrl([fonts.heading, fonts.body]);
  return {
    ...option,
    projectId,
    palette: fixed,
    mode,
    fonts,
    contrast: checks,
    confirmed,
    customized,
  };
}

/** Google Fonts CSS URL for the given families (400/500/600/700). */
export const googleFontsUrl = (families: (string | null)[]) =>
  `https://fonts.googleapis.com/css2?${[...new Set(families.filter(Boolean))]
    .map((f) => `family=${f!.trim().replace(/\s+/g, '+')}:wght@400;500;600;700`)
    .join('&')}&display=swap`;
