import type {
  Blueprint,
  DesignData,
  DesignOption,
  DesignProduct,
  DesignStyle,
  FontPairing,
  Language,
} from '@go-ship/schemas';
import { darkPalette, ensureContrast, harmonizeNeutrals } from './color';
import { arabicFor, candidateStyles, designSignals, rankFonts, rankProducts } from './match';

export interface DesignInput {
  blueprint: Blueprint;
  projectName: string;
  language: Language;
  /** Right-to-left content (Arabic) — adds Arabic-capable fonts. */
  rtl: boolean;
  data: DesignData;
}

const fill = (s: string, vars: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function option(
  id: string,
  label: string,
  product: DesignProduct,
  style: DesignStyle | undefined,
  fonts: FontPairing,
  input: DesignInput,
  dark: boolean,
  extra: string[] = [],
): DesignOption {
  const r = input.data.copy[input.language].reasons;
  const base = harmonizeNeutrals(product.palette);
  const { palette, checks } = ensureContrast(dark ? darkPalette(base) : base);
  const arabic = input.rtl
    ? arabicFor(input.data.arabicFonts, fonts.mood)
    : { heading: null, body: null };
  return {
    id,
    label,
    productType: product.name,
    style: {
      id: style?.id ?? 'flat-design',
      name: style?.name ?? 'Flat Design',
      effects: style?.effects ?? product.effects,
    },
    palette,
    mode: dark ? 'dark' : 'light',
    fonts: {
      pairing: fonts.name,
      heading: fonts.heading,
      body: fonts.body,
      googleFontsUrl: fonts.googleFontsUrl,
      arabicHeading: arabic.heading,
      arabicBody: arabic.body,
    },
    reasons: [
      fill(r.product!, { x: product.name }),
      ...(style ? [fill(r.style!, { x: style.name, y: short(style.bestFor) })] : []),
      fill(r.fonts!, {
        x: `${fonts.heading} + ${fonts.body}`,
        y: short(fonts.mood.slice(0, 4).join(', ')),
      }),
      ...extra,
      ...(dark ? [r.dark!] : []),
      ...(arabic.body
        ? [
            fill(r.rtl!, {
              x: [...new Set([arabic.heading, arabic.body].filter(Boolean))].join(' + '),
            }),
          ]
        : []),
    ],
    antiPatterns: product.antiPatterns,
    contrast: checks,
  };
}

/**
 * Three distinct design directions for this product (UI UX Pro Max reasoning, adapted):
 * 1) recommended — best-matching product type and font pairing; the style the user's words name
 *    ("clean" → Minimalism) wins over the category default;
 * 2) alternative — same palette with the category's own style (or the next one);
 * 3) from your words — palette and style that best match the user's look & feel.
 * Every palette is contrast-checked (WCAG AA); RTL projects get Arabic-capable fonts.
 */
export function buildDesignOptions(input: DesignInput): DesignOption[] {
  const { data, blueprint } = input;
  const s = designSignals(blueprint, input.projectName, data.synonyms);
  const ranked = rankProducts(data.products, s.productText, s.productWords, s.coreWords);
  const fallback = data.products.find((p) => p.id === 'saas-general') ?? data.products[0]!;
  const best = ranked[0] && ranked[0].score > 0 ? ranked[0].p : fallback;
  const dark = /\bdark\b|داكن/i.test(s.lookText);
  const labels = data.copy[input.language].labels;
  const styles = candidateStyles(data.styles, best, s.lookWords);
  const fonts = rankFonts(data.fonts, best.typographyMood, s.lookWords, s.productWords);

  // The palette whose mood and keywords match the look words best (e.g. "coffee", "warm", "dark").
  const lookPalette = s.lookWords.size
    ? data.products
        .filter((p) => p.id !== best.id && p.palette.primary !== best.palette.primary)
        .map((p) => ({
          p,
          score: [...s.colorWords].reduce((n, w) => {
            const mood = `${p.colorMood} ${p.paletteNotes}`.toLowerCase();
            const what = `${p.name} ${p.keywords.join(' ')}`.toLowerCase();
            return n + (mood.includes(w) ? 2 : 0) + (what.includes(w) ? 1 : 0);
          }, 0),
        }))
        .sort((a, b) => b.score - a.score)[0]
    : undefined;
  const third = lookPalette && lookPalette.score > 0 ? lookPalette.p : (ranked[1]?.p ?? fallback);
  const thirdStyle =
    styles.byLook.find((x) => x.id !== styles.named[0]?.id) ?? styles.named[1] ?? styles.named[0];
  const r = data.copy[input.language].reasons;
  // The user's own style words decide the style; the product category is only the default.
  const userStyle = styles.byLook[0];

  return [
    option(
      'recommended',
      labels.recommended!,
      best,
      userStyle ?? styles.named[0],
      fonts[0]!,
      input,
      dark,
    ),
    option(
      'alternative',
      labels.alternative!,
      best,
      userStyle ? styles.named[0] : (styles.named[1] ?? styles.byLook[0]),
      fonts[1] ?? fonts[0]!,
      input,
      dark,
    ),
    option(
      'your-words',
      labels.yourWords!,
      third,
      thirdStyle,
      fonts[2] ?? fonts[0]!,
      input,
      dark,
      s.lookText
        ? [fill(r.look!, { x: short(s.lookText.trim().replace(/[.!،,]+$/u, ''), 60) })]
        : [],
    ),
  ];
}
