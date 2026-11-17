import type { CheckContext, Draft } from './context';
import { codeFiles, findAll, styleFiles } from './text';

const BREAKPOINT = /\b(sm|md|lg|xl|2xl):|@media|@container|useMediaQuery|matchMedia/;
/** Unprefixed Tailwind widths like `w-[480px]` (a `sm:`/`md:` prefix means it is desktop-only). */
const TW_FIXED = /(?<![\w:-])(?:min-)?w-\[(\d{3,4})px\]/g;
/** CSS `width: 600px` / `min-width: 600px` (not max-width; CSS files with media queries are skipped — the width may be desktop-only). */
const CSS_FIXED = /(?<![\w-])(?:min-)?width:\s*(\d{3,4})px/g;
/** Fixed full height only: `min-h-screen` just makes a page a little taller, which is harmless. */
const VH = /(?<!min-)height:\s*100vh\b|(?<![\w-])h-screen\b|(?<![\w-])h-\[100vh\]/;
const TABLE = /<table\b|<Table\b/;
const TABLE_OK =
  /overflow-(x-)?auto|overflow-x-scroll|hidden\s+(sm|md|lg):table|(sm|md|lg):table\b|(sm|md|lg):hidden/;
const PHONE = 400;

/**
 * Mobile checks the code can prove: some responsive styles exist, nothing is fixed wider than a
 * phone, plain HTML/Vite pages set the viewport, tables have a phone layout, and full-height
 * screens avoid `100vh`.
 */
export function checkResponsive(ctx: CheckContext): {
  findings: Draft[];
  /** true = responsive styles found and nothing blocks phones; false = a phone blocker. */
  ok: boolean;
  /** Responsive styles were found at all. */
  found: boolean;
} {
  const code = codeFiles(ctx.snapshot);
  const styles = styleFiles(ctx.snapshot);
  const found = styles.some((f) => BREAKPOINT.test(f.content));
  const findings: Draft[] = [];

  const wide = [
    ...findAll(styles, TW_FIXED, 100),
    ...findAll(
      styles.filter((f) => /\.(css|scss|sass|less)$/.test(f.path) && !/@media/.test(f.content)),
      CSS_FIXED,
      100,
    ),
  ].filter((m) => Number(/(\d{3,4})px/.exec(m.match)?.[1]) > PHONE);
  if (wide.length)
    findings.push({
      category: 'responsive',
      severity: 'major',
      title: `${wide.length} fixed width(s) wider than a phone screen`,
      detail: `Elements fixed wider than ${PHONE}px make a 360px phone scroll sideways.`,
      evidence: wide.slice(0, 4).map(({ path, line, excerpt }) => ({ path, line, excerpt })),
      fix: 'Use `w-full` with a `max-w-[…]` (or `max-width` in CSS) instead of a fixed width, or apply the fixed width only from `md:` up.',
    });

  const html = ctx.snapshot.files.filter((f) => /(^|\/)index\.html$/.test(f.path));
  if (html.length && !html.some((f) => /name=["']viewport["']/.test(f.content)))
    findings.push({
      category: 'responsive',
      severity: 'major',
      title: 'Viewport meta tag missing',
      detail: 'Without it phones render the page at desktop width and shrink it.',
      evidence: html.slice(0, 1).map((f) => ({ path: f.path })),
      fix: 'Add `<meta name="viewport" content="width=device-width, initial-scale=1" />` to the `<head>` of index.html.',
    });

  if (!found && code.length >= 3)
    findings.push({
      category: 'responsive',
      severity: 'major',
      title: 'No responsive styles found',
      detail:
        'No breakpoints (`sm:`/`md:`/`lg:`), media or container queries anywhere — the layout is the same on a phone and a desktop.',
      evidence: [],
      fix: 'Style each screen for a 360px phone first, then add `md:` and `lg:` layouts (navigation, grids, sidebars) for tablet and desktop.',
    });

  const tables = code.filter((f) => TABLE.test(f.content) && !TABLE_OK.test(f.content));
  if (tables.length)
    findings.push({
      category: 'responsive',
      severity: 'minor',
      title: `${tables.length} table(s) with no phone layout`,
      detail: 'Wide tables get squeezed or scroll the whole page on phones.',
      evidence: tables.slice(0, 4).map((f) => ({ path: f.path })),
      fix: 'Show stacked cards on phones (`md:hidden` cards + `hidden md:table`), or wrap the table in `overflow-x-auto`.',
    });

  const vh = findAll(styles, VH, 20);
  if (vh.length)
    findings.push({
      category: 'responsive',
      severity: 'minor',
      title: `${vh.length} full-height style(s) use 100vh`,
      detail: 'On phones `100vh` is taller than the visible screen, so the bottom gets cut off.',
      evidence: vh.slice(0, 4).map(({ path, line, excerpt }) => ({ path, line, excerpt })),
      fix: 'Use `h-dvh` (or `100dvh` in CSS) instead of `h-screen` / `100vh`.',
    });

  return { findings, found, ok: found && !findings.some((f) => f.severity === 'major') };
}
