import type {
  Blueprint,
  DesignData,
  DesignOption,
  DesignProduct,
  DesignStyle,
  FontPairing,
  Language,
} from '@go-ship/schemas';
import {
  darkPalette,
  ensureContrast,
  harmonizeNeutrals,
  neutralText,
  whiteOnPrimary,
} from './color';
import {
  arabicFor,
  candidateStyles,
  designSignals,
  rankFonts,
  rankProducts,
  scriptOf,
} from './match';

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
/** First n comma-separated items — whole words, never cut mid-word. */
const firstItems = (s: string, n: number) =>
  s
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, n)
    .join(', ');

interface Pick {
  id: string;
  label: string;
  /** The user's product type (name, anti-patterns). */
  product: DesignProduct;
  /** Where the colors come from (the product itself, or a palette matched to the user's words). */
  palette: DesignProduct;
  style: DesignStyle | undefined;
  /** Look words that chose this style (empty = the product category's default). */
  styleWords: string[];
  fonts: FontPairing;
  extra?: string[];
}

function option(p: Pick, input: DesignInput, dark: boolean): DesignOption {
  const r = input.data.copy[input.language].reasons;
  const base = whiteOnPrimary(neutralText(harmonizeNeutrals(p.palette.palette)));
  const { palette, checks } = ensureContrast(dark ? darkPalette(base) : base);
  const arabic = input.rtl
    ? arabicFor(input.data.arabicFonts, p.fonts.mood)
    : { heading: null, body: null };
  const style = p.style;
  return {
    id: p.id,
    label: p.label,
    productType: p.product.name,
    style: {
      id: style?.id ?? 'flat-design',
      name: style?.name ?? 'Flat Design',
      effects: style?.effects ?? p.product.effects,
    },
    palette,
    mode: dark ? 'dark' : 'light',
    fonts: {
      pairing: p.fonts.name,
      heading: p.fonts.heading,
      body: p.fonts.body,
      googleFontsUrl: p.fonts.googleFontsUrl,
      arabicHeading: arabic.heading,
      arabicBody: arabic.body,
    },
    reasons: [
      fill(r.product!, { name: input.projectName, x: p.product.name }),
      ...(style
        ? [
            p.styleWords.length
              ? fill(r.styleWords!, { x: style.name, y: p.styleWords.join(', ') })
              : fill(r.style!, { x: style.name, y: p.product.name }),
          ]
        : []),
      fill(r.fonts!, {
        x: `${p.fonts.heading} + ${p.fonts.body}`,
        y: firstItems(p.fonts.mood.join(', '), 3),
      }),
      ...(p.extra ?? []),
      ...(dark ? [r.dark!] : []),
      ...(arabic.body
        ? [
            fill(r.rtl!, {
              x: [...new Set([arabic.heading, arabic.body].filter(Boolean))].join(' + '),
            }),
          ]
        : []),
    ],
    antiPatterns: p.product.antiPatterns,
    contrast: checks,
  };
}

/** Styles built on clean sans type: a serif or script heading font clashes with them. */
const SANS_STYLE = /minimal|swiss|flat|clean|modern|corporate|saas|material/i;
const isSansPairing = (f: FontPairing) =>
  !scriptOf(f) && /^(geometric )?sans\b(?!.*serif)/i.test(f.category);

/** Keeps the ranked font unless it clashes with the style; then the best-ranked sans pairing. */
export function fontForStyle(
  style: DesignStyle | undefined,
  pick: FontPairing,
  ranked: FontPairing[],
): FontPairing {
  if (!style || !SANS_STYLE.test(style.name) || isSansPairing(pick)) return pick;
  return ranked.find(isSansPairing) ?? pick;
}

/** Look words asking for what users already know rather than a striking new look. */
const CONVENTIONAL =
  /\b(familiar|typical|standard|conventional|classic booking|like (other|most|typical))\b|similar to/i;

/** Products where long serif body text is the point (reading, not forms). */
const READING_PRODUCT = /blog|news|magazine|editorial|publish|book|journal|law|wedding|poetry/i;
/** "Serif + Serif", "Script + Serif": the body font (after the "+") is a serif. */
const serifBody = (f: FontPairing) => {
  const body = f.category.split('+').slice(1).join('+') || f.category;
  return /serif/i.test(body) && !/sans/i.test(body);
};

/**
 * Booking, shopping and dashboard screens are forms, filters and prices: a serif body font
 * makes them hard to read. Outside reading products, a serif-body pairing becomes the
 * best-ranked pairing with a sans body (serif headings are still allowed there).
 */
export function readableBody(
  pick: FontPairing,
  ranked: FontPairing[],
  productType: string,
): FontPairing {
  if (!serifBody(pick) || READING_PRODUCT.test(productType)) return pick;
  return ranked.find((f) => !serifBody(f) && !scriptOf(f)) ?? pick;
}

/** Look words that appear in a style's name or keywords. */
const wordsFor = (style: DesignStyle | undefined, look: Set<string>) =>
  style
    ? [...look].filter((w) => `${style.name} ${style.keywords.join(' ')}`.toLowerCase().includes(w))
    : [];

/**
 * Three distinct design directions for this product (UI UX Pro Max reasoning, adapted):
 * 1) recommended — best-matching product type and fonts; the style the user's words name
 *    ("clean" → Minimalism) wins over the category default;
 * 2) alternative — same colors, a different style (the category's own, or the next one);
 * 3) from your words — colors matched to the user's look & feel, with a third style.
 * The three styles are always different. Every palette is contrast-checked (WCAG AA);
 * RTL projects get Arabic-capable fonts.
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
  const thirdPalette =
    lookPalette && lookPalette.score > 0 ? lookPalette.p : (ranked[1]?.p ?? fallback);

  // Three different styles: the user's words first, then the category's own, then any other.
  // "Familiar layout like typical booking sites" = a clean, conventional style first, not the
  // category's showiest one (Aurora, glass, motion).
  const conventional = CONVENTIONAL.test(s.lookText)
    ? (data.styles.find((x) => x.id === 'minimalism-and-swiss-style') ??
      data.styles.find((x) => /flat/i.test(x.name)))
    : undefined;
  const pool = [
    ...new Map(
      [conventional, styles.byLook[0], ...styles.named, ...styles.byLook, ...data.styles]
        .filter((x): x is DesignStyle => !!x)
        .map((x) => [x.id, x]),
    ).values(),
  ];
  const [first, second] = pool;
  // A dark style only when the user asked for dark: "white and blue" must not get Dark Mode.
  const fresh = (x: DesignStyle) =>
    x.id !== first?.id && x.id !== second?.id && (dark || !/dark/i.test(x.name));
  const third = styles.byLook.find(fresh) ?? pool.find(fresh);
  const r = data.copy[input.language].reasons;
  const look = s.lookText.trim().replace(/[.!،,]+$/u, '');

  return [
    {
      id: 'recommended',
      label: labels.recommended!,
      palette: best,
      style: first,
      fonts: fonts[0]!,
    },
    {
      id: 'alternative',
      label: labels.alternative!,
      palette: best,
      style: second,
      fonts: fonts[1] ?? fonts[0]!,
    },
    {
      id: 'your-words',
      label: labels.yourWords!,
      palette: thirdPalette,
      style: third,
      fonts: fonts[2] ?? fonts[0]!,
      extra: look ? [fill(r.palette!, { x: look })] : [],
    },
  ].map((o) =>
    option(
      {
        ...o,
        fonts: readableBody(fontForStyle(o.style, o.fonts, fonts), fonts, best.name),
        product: best,
        styleWords: wordsFor(o.style, s.lookWords),
      },
      input,
      dark,
    ),
  );
}
