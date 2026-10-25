import { sameRole } from './role-match';
import type { BuildSpecContent, SpecEntity, SpecRule, SpecScreen } from '@go-ship/schemas';

const list = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');

const entityBlock = (e: SpecEntity) =>
  [
    `### ${e.name} — ${e.description}`,
    ...e.fields.map((f) => `- \`${f.name}\`: ${f.type}${f.notes ? ` — ${f.notes}` : ''}`),
    ...(e.relations.length ? [`- Relations: ${e.relations.join('; ')}`] : []),
    `- Seed **${e.sampleCount}** records${e.sampleExamples.length ? `, e.g. ${e.sampleExamples.map((x) => `“${x}”`).join(', ')}` : ''}`,
  ].join('\n');

/** "## Data Model": typed mock data the whole app shares (Phase 1). */
export function dataModelText(s: BuildSpecContent): string {
  if (!s.entities.length) return '';
  return [
    '## Data Model (typed mock data)',
    'Define these types once (e.g. `src/types.ts`) and seed them in mock services (`src/services/*`). Every screen reads and writes through these services.',
    ...s.entities.map(entityBlock),
    '',
  ].join('\n');
}

/** "## Roles & Permissions" + the prototype role switch. */
export function rolesText(s: BuildSpecContent): string {
  if (!s.roles.length) return '';
  const switcher =
    s.roles.length > 1
      ? `Prototype: add a role switcher (${s.roles.map((r) => r.name).join(' / ')}) in the header — no real sign-in. Hide screens and actions the current role cannot use.`
      : '';
  return [
    '## Roles & Permissions',
    ...s.roles.map(
      (r) =>
        `- **${r.name}** — ${r.description}. Can: ${r.can.join('; ') || '—'}.${r.cannot.length ? ` Cannot: ${r.cannot.join('; ')}.` : ''}`,
    ),
    switcher,
    '',
  ]
    .filter(Boolean)
    .join('\n');
}

export const screenBlock = (sc: SpecScreen) =>
  [
    `### ${sc.name} (\`${sc.route}\`)${sc.roles.length ? ` — ${sc.roles.join(', ')}` : ''}`,
    sc.purpose,
    ...(sc.sections.length ? [`- Layout: ${sc.sections.join(' → ')}`] : []),
    ...(sc.shows.length ? [`- Shows: ${sc.shows.join('; ')}`] : []),
    ...sc.actions.map((a) => `- **${a.label}** → ${a.result}`),
    `- Empty: “${sc.emptyState}” · Error: “${sc.errorState}”`,
  ].join('\n');

/** "## Screens": what every page shows and what every action does. */
export function screensText(screens: SpecScreen[], title = '## Screens'): string {
  return screens.length ? [title, ...screens.map(screenBlock), ''].join('\n') : '';
}

export const ruleLine = (r: SpecRule) =>
  `- **${r.id}** (${r.feature}${r.source === 'default' ? ', default' : ''}): Given ${r.given}, when ${r.when}, then ${r.then}.${r.edgeCases.length ? ` Edge cases: ${r.edgeCases.join('; ')}.` : ''}`;

/** "## Business Rules": exact behaviour, numbered (R1…), each with a testable "then". */
export function rulesText(rules: SpecRule[]): string {
  if (!rules.length) return '';
  return [
    '## Business Rules',
    'Implement exactly. Rules marked "default" are Go Ship defaults — keep them easy to change.',
    ...rules.map(ruleLine),
    '',
  ].join('\n');
}

/** Testable acceptance checks: one per rule, from its "then". */
export const ruleChecks = (rules: SpecRule[]) => rules.map((r) => `${r.id}: ${r.then}`);

/** Requirements the spec misses — shown to the user so nothing silently drops out. */
export function specGaps(s: BuildSpecContent, features: string[], pages: string[]): string[] {
  const norm = (x: string) =>
    x
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const ruled = new Set(s.rules.map((r) => norm(r.feature)));
  const screens = new Set(s.screens.map((sc) => norm(sc.name)));
  const near = (set: Set<string>, x: string) =>
    [...set].some((y) => y === norm(x) || y.includes(norm(x)) || norm(x).includes(y));
  return [
    ...features.filter((f) => !near(ruled, f)).map((f) => `No business rule for feature: ${f}`),
    ...pages.filter((p) => !near(screens, p)).map((p) => `No screen spec for page: ${p}`),
  ];
}

/** Screens and rules that belong to one journey (by journey role). */
export function journeySpec(s: BuildSpecContent, role: string) {
  const screens = s.screens.filter((sc) => sc.journeys.some((j) => sameRole(j, role)));
  const names = new Set(screens.map((sc) => sc.name.toLowerCase()));
  const rules = s.rules.filter((r) => r.screens.some((n) => names.has(n.toLowerCase())));
  return { screens, rules };
}

export { list as bulletList };
