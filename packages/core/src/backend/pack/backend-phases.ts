import type {
  BackendContent,
  BackendContractContent,
  BackendPhaseTemplate,
  PhaseLine,
  ToolProfile,
} from '@go-ship/schemas';
import { controlLine, selectControls } from './controls';

export interface BackendPhase {
  id: BackendPhaseTemplate['id'];
  title: string;
  summary: string;
  markdown: string;
}

export interface BackendPaths {
  migration: string;
  tests: string;
  doc: string;
  openapi: string;
}

const list = (xs: string[]) => xs.map((x) => (x.startsWith('- ') ? x : `- ${x}`)).join('\n');
const fill = (s: string, p: BackendPaths) =>
  s.replace(/\{(migration|tests|doc|openapi)\}/g, (_, k: keyof BackendPaths) => p[k]);

const DO_NOT_SUPABASE = [
  'Edit the generated migration or test file by hand — new changes go in new migration files.',
  'Turn off row-level security or grant a table to everyone to make a screen work.',
  'Put the service role key or any secret in frontend code.',
  'Mark a check as done without running it.',
];
const DO_NOT_SERVER = [
  'Edit the generated migration, runtime, contract or test files by hand — new changes go in new migration files.',
  'Remove an access scope or policy check from a query to make a screen work.',
  'Put the database URL, auth secret or any other server secret in frontend code.',
  'Mark a check as done without running it.',
];

/** The lines this app needs: no payment step or test in an app without payments. */
const linesFor = (c: BackendContractContent, lines: PhaseLine[]): string[] =>
  lines.flatMap((x) => {
    if (typeof x === 'string') return [x];
    return x.needs.some((k) => c.capabilities[k].level !== 'none') ? [x.text] : [];
  });

function render(
  t: Omit<BackendPhaseTemplate, 'steps' | 'done'> & { steps: string[]; done: string[] },
  i: number,
  total: number,
  head: { project: string; tool: string; target: string },
  lines: string[],
  rules: string[],
  p: BackendPaths,
  held: string[] = [],
): string {
  return [
    `# Backend Phase ${i + 1} of ${total} — ${t.title}`,
    ...(t.optional ? ['', '_Optional: skip it until you are ready to go live._'] : []),
    `Project: **${head.project}** · Tool: ${head.tool} · Read \`${p.doc}\` first: it is the Backend Contract (tables, roles, operations, rules and their tests).`,
    '',
    '## Build',
    list(t.steps.map((s) => fill(s, p))),
    ...(lines.length ? ['', '## For this project', list(lines)] : []),
    ...(rules.length ? ['', '## Security rules (OWASP ASVS 5.0 / API Top 10)', ...rules] : []),
    ...held,
    '',
    '## Do not',
    list(head.target === 'supabase' ? DO_NOT_SUPABASE : DO_NOT_SERVER),
    '',
    '## Done when',
    t.done.map((d) => `- [ ] ${fill(d, p)}`).join('\n'),
  ].join('\n');
}

/**
 * Paste-ready backend phases for a Supabase backend (Phase 2, B3): data, business rules, server
 * flows (only when the app has payments, jobs, files or integrations), hardening, connect.
 * Project facts and the matching security controls go into each phase; when a phase is longer
 * than the tool accepts, its long lists are cut and point to the contract document instead.
 */
export function backendPhases(
  c: BackendContractContent,
  content: BackendContent,
  tool: ToolProfile,
  project: string,
  paths: BackendPaths,
  testCount: number,
  /** Project facts per phase, from the stack's emitter. */
  facts: (phase: BackendPhaseTemplate['id'], testCount: number) => string[],
  /** The "Held actions" section, shown in the first phase. */
  held: string[] = [],
): BackendPhase[] {
  const controls = selectControls(c, content);
  const templates = (
    content.phases[c.target as keyof typeof content.phases] ?? content.phases.supabase
  )
    .filter((t) => !t.needs.length || t.needs.some((k) => c.capabilities[k].level !== 'none'))
    .map((t) => ({ ...t, steps: linesFor(c, t.steps), done: linesFor(c, t.done) }));
  const max = tool.promptStyle.maxChars;
  return templates.map((t, i) => {
    const lines = facts(t.id, testCount);
    const rules = controls.filter((x) => x.phase === t.id).map(controlLine);
    const head = { project, tool: tool.name, target: c.target };
    const h = i === 0 ? held : [];
    let md = render(t, i, templates.length, head, lines, rules, paths, h);
    for (let keep = 12; md.length > max && keep >= 3; keep = Math.floor(keep / 2)) {
      const cut =
        lines.length > keep
          ? [...lines.slice(0, keep), `…and ${lines.length - keep} more in \`${paths.doc}\`.`]
          : lines;
      md = render(t, i, templates.length, head, cut, rules, paths, h);
    }
    return { id: t.id, title: t.title, summary: t.summary, markdown: md };
  });
}
