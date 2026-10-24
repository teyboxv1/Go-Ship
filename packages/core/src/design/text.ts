import type { DesignData, DesignSystem, Palette } from '@go-ship/schemas';
import { googleFontsUrl } from './apply';

/** shadcn/Tailwind CSS variable names for each token. */
const CSS_VARS: [keyof Palette, string][] = [
  ['background', '--background'],
  ['foreground', '--foreground'],
  ['card', '--card'],
  ['cardForeground', '--card-foreground'],
  ['primary', '--primary'],
  ['onPrimary', '--primary-foreground'],
  ['secondary', '--secondary'],
  ['onSecondary', '--secondary-foreground'],
  ['accent', '--accent'],
  ['onAccent', '--accent-foreground'],
  ['muted', '--muted'],
  ['mutedForeground', '--muted-foreground'],
  ['border', '--border'],
  ['destructive', '--destructive'],
  ['onDestructive', '--destructive-foreground'],
  ['ring', '--ring'],
];

export const CREDIT =
  'Design data adapted from UI UX Pro Max (github.com/nextlevelbuilder/ui-ux-pro-max-skill, MIT License).';

const tokensCss = (p: Palette) =>
  ['```css', ':root {', ...CSS_VARS.map(([k, v]) => `  ${v}: ${p[k]};`), '}', '```'].join('\n');

function fontLines(ds: DesignSystem): string[] {
  const f = ds.fonts;
  return [
    `- Headings: **${f.heading}** · Body: **${f.body}** (${f.pairing})`,
    ...(f.arabicBody
      ? [
          `- Arabic text: headings **${f.arabicHeading ?? f.arabicBody}**, body **${f.arabicBody}** — put them after the Latin font in the stack, e.g. \`font-family: '${f.body}', '${f.arabicBody}', sans-serif\``,
        ]
      : []),
    `- Load: ${f.arabicBody ? googleFontsUrl([f.heading, f.body, f.arabicHeading, f.arabicBody]) : f.googleFontsUrl}`,
  ];
}

const topRules = (data: DesignData, n: number) =>
  data.uxRules
    .filter((r) => /critical|high/i.test(r.severity))
    .slice(0, n)
    .map((r) => `- **${r.issue}** — do: ${r.do}; avoid: ${r.dont}`);

/** "## Design System" for the frontend prompt and phases: exact tokens, fonts, style, avoid-list, checklist. */
export function designSection(ds: DesignSystem, data: DesignData): string {
  return [
    '## Design System',
    `Style: **${ds.style.name}** (${ds.mode} mode) — ${ds.style.effects}`,
    `Built for: ${ds.productType}. Use ONLY these tokens — no ad-hoc colors or font sizes.`,
    tokensCss(ds.palette),
    '### Typography',
    ...fontLines(ds),
    '### Avoid',
    ...[
      ...ds.antiPatterns,
      'Emoji as icons (use Lucide/Heroicons SVG)',
      'Purple/pink "AI" gradients unless they are the brand',
    ].map((a) => `- ${a}`),
    '### UI quality checklist',
    ...data.checklist.map((c) => `- [ ] ${c.rule}`),
    '',
  ].join('\n');
}

/**
 * A project-specific UI/UX skill for the user's AI coding tool (Go Ship's adaptation of UI UX Pro Max):
 * the chosen design system as rules + a workflow + the priority checklist, applied on every UI change.
 */
export function designSkill(ds: DesignSystem, data: DesignData, projectName: string): string {
  return [
    '---',
    'name: ui-ux',
    `description: ${projectName} design system and UI quality rules. Use whenever creating or changing any screen, component, style, layout or copy in the UI.`,
    '---',
    '',
    `# ${projectName} — UI/UX rules`,
    '',
    '## Workflow (every UI change)',
    '1. Reuse existing components first; new ones follow the tokens and style below.',
    '2. Use only the design tokens and fonts listed here.',
    '3. Build all states: loading, empty, error, success, disabled.',
    '4. Before finishing, go through the checklist at the end and fix anything that fails.',
    '',
    designSection(ds, data).replace('## Design System', '## Design system'),
    '## Key UX rules',
    ...topRules(data, 12),
    '',
    ...(ds.fonts.arabicBody
      ? [
          '## Right-to-left (Arabic)',
          '- Set `dir="rtl"` on <html> for Arabic; use logical CSS (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`) — never left/right.',
          '- Mirror directional icons (arrows, chevrons); never mirror logos, media controls or numbers.',
          '- Allow ~25% more room for text; test long Arabic labels in buttons, chips and tables.',
          '',
        ]
      : []),
    `_${CREDIT}_`,
    '',
  ].join('\n');
}

/** Phase 1 setup: exact tokens and fonts to wire into the app shell. */
export function designSetup(ds: DesignSystem): string {
  return [
    `Use the **${ds.style.name}** style (${ds.mode} mode). Set these design tokens as CSS variables (Tailwind/shadcn names) and use only them:`,
    tokensCss(ds.palette),
    ...fontLines(ds),
  ].join('\n');
}

/** Short design summary for rules / knowledge files. */
export function designSummary(ds: DesignSystem): string[] {
  const p = ds.palette;
  return [
    `Style: ${ds.style.name} (${ds.mode} mode)`,
    `Colors: primary ${p.primary}, accent ${p.accent}, background ${p.background}, text ${p.foreground}`,
    `Fonts: ${ds.fonts.heading} / ${ds.fonts.body}${ds.fonts.arabicBody ? ` · Arabic: ${ds.fonts.arabicBody}` : ''}`,
  ];
}
