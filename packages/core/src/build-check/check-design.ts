import type { Palette } from '@go-ship/schemas';
import { darkPalette } from '../design/color';
import type { CheckContext, Draft } from './context';
import { findAll, styleFiles } from './text';

const HEX = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b(?![\w-])/;
const RAW_TW =
  /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|outline)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/;
const NEUTRALS = new Set(['#FFFFFF', '#000000']);
const NEAR = 40; // RGB distance under which a color counts as the same token

const full = (h: string) =>
  (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h).toUpperCase();
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dist = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]!));

function nearestToken(hex: string, palette: Palette): { token: string; distance: number } {
  let best = { token: 'primary', distance: Infinity };
  for (const [token, value] of Object.entries(palette)) {
    const d = dist(hex, value);
    if (d < best.distance) best = { token, distance: d };
  }
  return best;
}

/** Font name as written in CSS, next/font (Playfair_Display) or Google Fonts URLs (Playfair+Display). */
const fontUsed = (ctx: CheckContext, name: string) => {
  const variants = [name, name.replace(/ /g, '_'), name.replace(/ /g, '+')].map((v) =>
    v.toLowerCase(),
  );
  return ctx.snapshot.files.some((f) => variants.some((v) => f.content.toLowerCase().includes(v)));
};

/** The build must use the chosen design system: its color tokens and fonts (set up in Phase 1). */
export function checkDesign(ctx: CheckContext): { findings: Draft[]; ok: boolean } {
  const d = ctx.design;
  if (!d) return { findings: [], ok: true };
  const palettes = [d.palette, darkPalette(d.palette)];
  const tokenValues = new Set(
    palettes.flatMap((p) => Object.values(p).map((v) => v.toUpperCase())),
  );
  const files = styleFiles(ctx.snapshot);
  const findings: Draft[] = [];

  const primaryDefined =
    [...tokenValues].some((v) => files.some((f) => f.content.toUpperCase().includes(v))) ||
    files.some((f) => /--primary\b|primary\s*:/.test(f.content));
  if (!primaryDefined) {
    findings.push({
      category: 'design',
      severity: 'major',
      title: 'Design tokens are not set up',
      detail: 'None of the design system colors appear in the code.',
      evidence: [],
      fix: `Define the design tokens once (CSS variables or Tailwind theme) and use them everywhere: ${Object.entries(
        d.palette,
      )
        .map(([k, v]) => `${k} ${v}`)
        .join(', ')}.`,
    });
  }

  const off = findAll(files, HEX, 400)
    .map((m) => ({ ...m, hex: full(m.match) }))
    .filter((m) => !tokenValues.has(m.hex) && !NEUTRALS.has(m.hex))
    .filter((m) => palettes.every((p) => nearestToken(m.hex, p).distance > NEAR));
  const distinct = [...new Set(off.map((m) => m.hex))];
  if (distinct.length) {
    const mapping = distinct
      .slice(0, 8)
      .map((h) => `${h} → \`${nearestToken(h, d.palette).token}\``);
    findings.push({
      category: 'design',
      severity: distinct.length > 3 || off.length > 6 ? 'major' : 'minor',
      title: `${distinct.length} color(s) outside the design system`,
      detail: `Hard-coded colors that are not design tokens: ${distinct.slice(0, 8).join(', ')}.`,
      evidence: off.slice(0, 6).map(({ path, line, excerpt }) => ({ path, line, excerpt })),
      fix: `Replace hard-coded colors with the closest design token: ${mapping.join(', ')}.`,
    });
  }

  const raw = findAll(files, RAW_TW, 200);
  if (raw.length > 10) {
    findings.push({
      category: 'design',
      severity: 'minor',
      title: `${raw.length} default Tailwind color classes instead of tokens`,
      detail: `Classes like \`${raw[0]!.match}\` bypass the design system.`,
      evidence: raw.slice(0, 4).map(({ path, line, excerpt }) => ({ path, line, excerpt })),
      fix: 'Map colors to the theme (e.g. `bg-primary`, `text-foreground`, `border-border`) instead of default Tailwind colors like `bg-blue-500`.',
    });
  }

  const fonts = [
    d.fonts.heading,
    d.fonts.body,
    ...(ctx.traits.rtl ? [d.fonts.arabicBody, d.fonts.arabicHeading] : []),
  ]
    .filter((x): x is string => !!x)
    .filter((x, i, a) => a.indexOf(x) === i);
  const missingFonts = fonts.filter((f) => !fontUsed(ctx, f));
  if (missingFonts.length) {
    findings.push({
      category: 'design',
      severity: 'major',
      title: `Font${missingFonts.length > 1 ? 's' : ''} not loaded: ${missingFonts.join(', ')}`,
      detail: `The design system uses ${d.fonts.heading} for headings and ${d.fonts.body} for body text.`,
      evidence: [],
      fix: `Load ${missingFonts.join(' and ')} (Google Fonts: ${d.fonts.googleFontsUrl}) and apply them: headings ${d.fonts.heading}, body ${d.fonts.body}${ctx.traits.rtl && d.fonts.arabicBody ? `, Arabic text ${d.fonts.arabicBody}` : ''}.`,
    });
  }
  return { findings, ok: !findings.some((f) => f.severity !== 'minor') };
}
