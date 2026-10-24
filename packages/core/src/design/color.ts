import type { Palette } from '@go-ship/schemas';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c: number[]) =>
  '#' +
  c
    .map((n) =>
      Math.round(Math.max(0, Math.min(255, n)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio, 1–21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi! + 0.05) / (lo! + 0.05)) * 100) / 100;
}

/** Black or white text, whichever reads better on the background. */
export const readableOn = (bg: string) =>
  contrast(bg, '#FFFFFF') >= contrast(bg, '#0F172A') ? '#FFFFFF' : '#0F172A';

/** Mix two colors; weight = share of `b`. */
export const mix = (a: string, b: string, weight: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return toHex(x.map((v, i) => v * (1 - weight) + y[i]! * weight));
};

export const isDark = (hex: string) => luminance(hex) < 0.2;

/** Dark version of a light palette: brand colors kept, surfaces tinted from the primary. */
export function darkPalette(p: Palette): Palette {
  if (isDark(p.background)) return p;
  const base = '#05070D';
  return {
    ...p,
    background: mix(p.primary, base, 0.92),
    foreground: '#F8FAFC',
    card: mix(p.primary, base, 0.86),
    cardForeground: '#F8FAFC',
    muted: mix(p.primary, base, 0.8),
    mutedForeground: '#A3AAB8',
    border: mix(p.primary, base, 0.72),
  };
}

const PAIRS: [keyof Palette, keyof Palette, number][] = [
  ['foreground', 'background', 4.5],
  ['cardForeground', 'card', 4.5],
  ['mutedForeground', 'background', 4.5],
  ['onPrimary', 'primary', 4.5],
  ['onSecondary', 'secondary', 4.5],
  ['onAccent', 'accent', 4.5],
  ['onDestructive', 'destructive', 4.5],
];

/**
 * Enforces WCAG AA text contrast (Go Ship addition to the reference palettes):
 * any failing text token is replaced by black or white. Returns the checks after fixing.
 */
export function ensureContrast(p: Palette): {
  palette: Palette;
  checks: { pair: string; ratio: number; passes: boolean }[];
} {
  const fixed = { ...p };
  for (const [fg, bg, min] of PAIRS) {
    if (contrast(fixed[fg], fixed[bg]) < min) {
      const alt = readableOn(fixed[bg]);
      // Muted text keeps its tint when a softer mix still passes.
      const soft = fg === 'mutedForeground' ? mix(alt, fixed[bg], 0.3) : alt;
      fixed[fg] = contrast(soft, fixed[bg]) >= min ? soft : alt;
    }
  }
  return {
    palette: fixed,
    checks: PAIRS.map(([fg, bg, min]) => {
      const ratio = contrast(fixed[fg], fixed[bg]);
      return { pair: `${fg} on ${bg}`, ratio, passes: ratio >= min };
    }),
  };
}
