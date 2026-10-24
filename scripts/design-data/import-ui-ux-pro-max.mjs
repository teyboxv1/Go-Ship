#!/usr/bin/env node
/* global process, console */
/**
 * Imports design data from UI UX Pro Max (https://github.com/nextlevelbuilder/ui-ux-pro-max-skill, MIT)
 * into packages/content/src/design/*.json, keeping only the fields Go Ship uses.
 *
 * Usage: node scripts/design-data/import-ui-ux-pro-max.mjs <dir-with-csvs-and-LICENSE>
 * The directory must contain: colors.csv, products.csv, ui-reasoning.csv, typography.csv,
 * styles.csv, ux-guidelines.csv, LICENSE (all from the repo's src/ui-ux-pro-max/data + root).
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src) {
  console.error('Usage: node scripts/design-data/import-ui-ux-pro-max.mjs <data-dir>');
  process.exit(1);
}
const out = join(dirname(fileURLToPath(import.meta.url)), '../../packages/content/src/design');
mkdirSync(out, { recursive: true });

/** RFC 4180 CSV → array of objects keyed by header. */
function csv(file) {
  const t = readFileSync(join(src, file), 'utf8');
  const rows = [];
  let row = [];
  let f = '';
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(f);
      f = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
    } else f += c;
  }
  if (f || row.length) rows.push([...row, f]);
  const [head, ...body] = rows.filter((r) => r.length > 1);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const list = (s, sep = ',') =>
  s
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean);
const json = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
};

/** rgba(r,g,b,a) blended over a hex background → solid hex, so every token is a 6-digit hex. */
function solid(value, background) {
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)$/i.exec(value);
  if (!m) return value;
  const a = m[4] === undefined ? 1 : Number(m[4]);
  const bg = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  return (
    '#' +
    [1, 2, 3]
      .map((i, k) => Math.round(Number(m[i]) * a + bg[k] * (1 - a)))
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** Relative luminance (WCAG) of a #RRGGBB color. */
function luminance(hex) {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = ch.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Go Ship picks for palettes whose original accent disappears into the background. */
const ACCENT_PICKS = { 'bakery-cafe': '#D97706' };

/**
 * Upstream replaces an accent that fails text contrast with the primary color.
 * Go Ship fixes text contrast itself (onAccent), so it keeps a distinct accent:
 * the original when it stands out from the background, otherwise a Go Ship pick.
 */
function accentFor(id, c) {
  if (ACCENT_PICKS[id]) return ACCENT_PICKS[id];
  const original = /Accent adjusted from (#[0-9A-Fa-f]{6})/.exec(c.Notes ?? '')?.[1]?.toUpperCase();
  if (c.Accent.toUpperCase() !== c.Primary.toUpperCase() || !original) return c.Accent;
  return contrast(original, c.Background) >= 1.3 ? original : c.Accent;
}

const colors = csv('colors.csv');
const reasoning = csv('ui-reasoning.csv');
const products = csv('products.csv').map((p, i) => {
  const c = colors[i];
  const r = reasoning[i];
  if (c['Product Type'] !== p['Product Type'] || r.UI_Category !== p['Product Type'])
    throw new Error(`Row ${i + 1}: product, color and reasoning rows do not line up`);
  return {
    id: slug(p['Product Type']),
    name: p['Product Type'],
    keywords: list(p.Keywords),
    primaryStyle: p['Primary Style Recommendation'],
    secondaryStyles: list(p['Secondary Styles']),
    pattern: r.Recommended_Pattern,
    colorMood: r.Color_Mood,
    typographyMood: r.Typography_Mood,
    effects: r.Key_Effects,
    antiPatterns: list(r.Anti_Patterns, '+'),
    decisionRules: json(r.Decision_Rules),
    considerations: p['Key Considerations'],
    palette: {
      primary: c.Primary,
      onPrimary: c['On Primary'],
      secondary: c.Secondary,
      onSecondary: c['On Secondary'],
      accent: accentFor(slug(p['Product Type']), c),
      onAccent: c['On Accent'],
      background: c.Background,
      foreground: c.Foreground,
      card: c.Card,
      cardForeground: c['Card Foreground'],
      muted: c.Muted,
      mutedForeground: c['Muted Foreground'],
      border: solid(c.Border, c.Background),
      destructive: c.Destructive,
      onDestructive: c['On Destructive'],
      ring: c.Ring,
    },
    paletteNotes: c.Notes,
  };
});

const styles = csv('styles.csv')
  .filter((s) => s.Status === 'active')
  .map((s) => ({
    id: s['Style ID'] || slug(s['Style Category']),
    name: s['Style Category'],
    type: s.Type,
    aliases: list(s.Aliases, '|'),
    keywords: list(s.Keywords),
    effects: s['Effects & Animation'],
    bestFor: s['Best For'],
    doNotUseFor: s['Do Not Use For'],
    lightMode: s['Light Mode ✓'],
    darkMode: s['Dark Mode ✓'],
    accessibility: s.Accessibility,
    complexity: s.Complexity,
    checklist: list(s['Implementation Checklist'].replace(/☐/g, ',')),
    cssVariables: s['Design System Variables'],
  }));

const fonts = csv('typography.csv').map((f) => ({
  id: slug(f['Font Pairing Name']),
  name: f['Font Pairing Name'],
  category: f.Category,
  heading: f['Heading Font'],
  body: f['Body Font'],
  mood: list(f['Mood/Style Keywords']),
  bestFor: f['Best For'],
  googleFontsUrl: f['Google Fonts URL'],
  notes: f.Notes,
}));

const uxRules = csv('ux-guidelines.csv')
  .filter((g) => /^(web|all)$/i.test(g.Platform))
  .map((g) => ({
    category: g.Category,
    issue: g.Issue,
    description: g.Description,
    do: g.Do,
    dont: g["Don't"],
    severity: g.Severity,
  }));

const write = (name, data) => {
  writeFileSync(join(out, name), JSON.stringify(data, null, 1) + '\n');
  console.log(`${name}: ${data.length}`);
};
write('products.json', products);
write('styles.json', styles);
write('fonts.json', fonts);
write('ux-rules.json', uxRules);
copyFileSync(join(src, 'LICENSE'), join(out, 'LICENSE-ui-ux-pro-max.txt'));
console.log('LICENSE-ui-ux-pro-max.txt copied');
