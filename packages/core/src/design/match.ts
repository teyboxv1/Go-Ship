import type {
  ArabicFont,
  Blueprint,
  DesignProduct,
  DesignStyle,
  DesignSynonyms,
  FontPairing,
} from '@go-ship/schemas';

const tokenize = (t: string) =>
  t
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 2);

/** Words that describe the product (what it is) and the requested look & feel (how it should feel). */
export function designSignals(
  bp: Blueprint,
  name: string,
  synonyms: DesignSynonyms = { generic: [], map: {}, look: {} },
) {
  const live = <T extends { status: string; text: string }>(xs: T[]) =>
    xs.filter((x) => x.status !== 'rejected').map((x) => x.text);
  const product = [
    name,
    bp.summary,
    ...live(bp.goals),
    ...live(bp.targetUsers),
    ...live(bp.coreFeatures),
    ...live(bp.pages),
  ].join(' ');
  const look = live(bp.uiDirection).join(' ');
  // Back-office words ("admin dashboard", "analytics", "homepage") appear in almost every project;
  // they only describe the product when its name says so ("Sales Analytics Dashboard").
  const nameWords = new Set(tokenize(name));
  const generic = new Set([
    ...synonyms.generic,
    ...[...BACK_OFFICE].filter((w) => !nameWords.has(w)),
  ]);
  const lookList = tokenize(look).filter((w) => !LOOK_FILLER.has(w));
  // Generic words ("shop", "app") say nothing about the product type; synonyms map "coffee" → "cafe".
  const productSet = (t: string) =>
    new Set(
      tokenize(t)
        .filter((w) => !generic.has(w))
        .flatMap((w) => [w, ...(synonyms.map[w] ?? [])]),
    );
  return {
    productText: product.toLowerCase(),
    productWords: productSet(product),
    /** Name + summary: what the product IS — weighs more than individual features. */
    coreWords: productSet(`${name} ${bp.summary}`),
    lookText: look,
    lookWords: new Set(lookList),
    /** Look words plus the colors they imply ("coffee" → brown, cream) — for palette matching only. */
    colorWords: new Set(lookList.flatMap((w) => [w, ...(synonyms.look[w] ?? [])])),
  };
}

const BACK_OFFICE = new Set([
  'admin',
  'admins',
  'administrator',
  'dashboard',
  'dashboards',
  'analytics',
  'statistics',
  'stats',
  'panel',
  'data',
  'home',
  'homepage',
  'manage',
  'management',
]);

/** Words that say nothing about color or mood ("clean colors", "nice look"). */
// "clean", "simple", "minimal" are kept on purpose: they name a style (minimalism / flat).
const LOOK_FILLER = new Set([
  'color',
  'colors',
  'colour',
  'colours',
  'look',
  'looks',
  'feel',
  'style',
  'nice',
  'good',
  'beautiful',
  'design',
  'should',
  'like',
  'want',
  'app',
  'website',
  'and',
  'the',
  // Layout words say where things go, not which visual style to use.
  'layout',
  'layouts',
  'scheme',
  'familiar',
  'similar',
  'typical',
  'sites',
  'site',
]);

const hits = (words: Set<string>, text: string) =>
  tokenize(text).filter((w) => words.has(w)).length;

/** Product types ranked by keyword matches with the product description (best first). */
export function rankProducts(
  products: DesignProduct[],
  text: string,
  words: Set<string>,
  core: Set<string> = new Set(),
) {
  return products
    .map((p) => ({
      p,
      score:
        p.keywords.filter((k) => (k.includes(' ') ? text.includes(k) : words.has(k))).length * 2 +
        p.keywords.filter((k) => core.has(k)).length * 3 +
        hits(words, p.name) +
        // The summary naming the product type ("a cafe") beats shared feature words ("menu", "order").
        hits(core, p.name) * 6,
    }))
    .sort((a, b) => b.score - a.score);
}

/** Resolves a style name from the product data ("Vibrant & Block-based") to a style record. */
export function findStyle(styles: DesignStyle[], name: string): DesignStyle | undefined {
  const n = name.trim().toLowerCase();
  return (
    styles.find((s) => s.name.toLowerCase() === n) ??
    styles.find((s) => s.aliases.some((a) => a.toLowerCase() === n)) ??
    styles.find((s) => s.name.toLowerCase().includes(n) || n.includes(s.name.toLowerCase()))
  );
}

/** Styles named by the product (primary first, then secondary), then by look-&-feel words. */
export function candidateStyles(styles: DesignStyle[], product: DesignProduct, look: Set<string>) {
  const named = [...product.primaryStyle.split('+'), ...product.secondaryStyles]
    .map((n) => findStyle(styles, n))
    .filter((s): s is DesignStyle => !!s);
  const byLook = styles
    .map((s) => ({ s, score: hits(look, s.keywords.join(' ') + ' ' + s.name) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.s);
  return {
    named: [...new Map(named.map((s) => [s.id, s])).values()],
    byLook,
  };
}

const SCRIPTS =
  /\b(hebrew|arabic|japanese|chinese|korean|thai|hindi|devanagari|cyrillic|russian|vietnamese)\b/i;

/** The writing system a pairing is made for ("hebrew"), or null for Latin pairings. */
export const scriptOf = (f: FontPairing): string | null =>
  SCRIPTS.exec(`${f.name} ${f.mood.join(' ')}`)?.[1]?.toLowerCase() ?? null;

/** Font pairings ranked by mood overlap with the product's typography mood and the look words. */
export function rankFonts(
  fonts: FontPairing[],
  mood: string,
  look: Set<string>,
  product: Set<string>,
) {
  const want = new Set([...tokenize(mood), ...look]);
  return fonts
    .map((f) => ({
      f,
      score:
        hits(want, f.mood.join(' ')) * 2 +
        hits(product, f.bestFor) +
        hits(want, f.bestFor) -
        // A Hebrew or Japanese pairing only fits when the product asks for that script.
        (scriptOf(f) && !product.has(scriptOf(f)!) && !want.has(scriptOf(f)!) ? 100 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.f);
}

/** Arabic-capable families matching the pairing's mood (Go Ship addition for RTL projects). */
export function arabicFor(fonts: ArabicFont[], mood: string[]) {
  const want = new Set(mood.map((m) => m.toLowerCase()));
  const best = (role: 'heading' | 'body') =>
    fonts
      .filter((f) => f.role === role || f.role === 'both')
      .map((f) => ({ f, score: f.mood.filter((m) => want.has(m)).length }))
      .sort((a, b) => b.score - a.score)[0]?.f.family ?? null;
  return { heading: best('heading'), body: best('body') };
}
