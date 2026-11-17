import type {
  Architecture,
  Blueprint,
  BuildSpecContent,
  Project,
  ResponsiveGuide,
  TechState,
  ToolProfile,
} from '@go-ship/schemas';
import { architectureText, projectStructure } from '../prompt/architecture';
import { laterFeatures } from '../prompt/tech-text';
import { requirementText } from '../prompt/clean-text';
import { mobileRules, projectTraits, navSections } from '../prompt/rules';
import { designFile, designRuleLines, type DesignExport } from './design-file';

export interface ProjectFile {
  path: string;
  /** One line on what the file is for and where to put it. */
  purpose: string;
  content: string;
}

/** Where each tool reads persistent project instructions from. */
const RULES_FILE: Record<string, { path: string; purpose: string }> = {
  'claude-code': {
    path: 'CLAUDE.md',
    purpose: 'Put at the repo root — Claude Code reads it on every prompt.',
  },
  cursor: { path: '.cursor/rules/project.mdc', purpose: 'Cursor project rule, always applied.' },
  codex: { path: 'AGENTS.md', purpose: 'Put at the repo root — Codex reads it on every task.' },
  replit: {
    path: 'replit.md',
    purpose: 'Put at the repo root — Replit Agent loads it into every conversation.',
  },
};
const KNOWLEDGE = {
  path: 'PROJECT_KNOWLEDGE.md',
  purpose:
    "Paste into the tool's project knowledge / custom instructions so every prompt keeps this context.",
};

const live = <T extends { status: string }>(xs: T[]) => xs.filter((x) => x.status === 'confirmed');
const bullets = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');

/** Short, persistent rules an AI coding tool should follow on every prompt (not the full spec). */
function rulesContent(
  project: Project,
  bp: Blueprint,
  tech: TechState | null,
  tool: ToolProfile,
  designLines: string[] = [],
  arch: Architecture | null = null,
  buildSpec: BuildSpecContent | null = null,
  mobile: ResponsiveGuide | null = null,
): string {
  const traits = projectTraits(bp);
  const now = tech?.decisions.filter((d) => d.scope === 'now' && d.area !== 'tool') ?? [];
  const later = laterFeatures(tech);
  const stack = now.length ? now.map((d) => `**${d.area}**: ${d.choice}`) : [tool.preferredStack];
  const sections = [
    `# ${project.input.name}`,
    '',
    bp.summary,
    '',
    '## Who it is for',
    bullets(live(bp.targetUsers).map((i) => requirementText(i.text))),
    '',
    '## Main sections',
    bullets(bp.modules.filter((m) => m.status !== 'rejected').map((m) => m.name)),
    '',
    '## Tech stack (use only this)',
    bullets(stack),
    '',
    '## Scope rules',
    bullets([
      'Frontend prototype only: simulate backend, sign-in and payments with mock data in typed service functions (e.g. `src/services/*`).',
      ...(arch
        ? []
        : [
            'Keep UI components presentational; put logic in hooks and services; small single-purpose files.',
          ]),
      ...(later.length
        ? [`Do NOT build yet (planned for later): ${later.map((d) => d.choice).join('; ')}.`]
        : []),
      ...(traits.mobileFirst && !mobile
        ? ['Mobile-first: design for 360px phones first; desktop must still work.']
        : []),
      ...(traits.rtl
        ? ['Support Arabic right-to-left: dir="rtl", logical spacing (start/end).']
        : []),
      'Every data view needs loading, empty, error and success states.',
    ]),
    '',
    ...(arch
      ? [
          '## Folder structure (keep to it in every phase)',
          architectureText(arch, projectStructure(arch, { spec: buildSpec, blueprint: bp })),
          '',
        ]
      : []),
    ...(mobile
      ? [
          '## Mobile (every screen)',
          bullets([
            ...mobileRules(mobile, traits, navSections(bp)),
            `Before finishing a phase: ${mobile.doneCheck}.`,
          ]),
          '',
        ]
      : []),
    '## Look & feel',
    bullets([...live(bp.uiDirection).map((i) => requirementText(i.text)), ...designLines]),
    '',
    '## Working rules',
    bullets([
      '`docs/spec.md` has the full requirements — read it before each phase so every screen fits the whole product.',
      'Change only what the current task needs; do not rewrite earlier work that already works.',
      'Never remove or change confirmed behaviour unless asked; keep changes small and focused.',
      'When you add or change a feature, update `docs/spec.md` to match.',
      ...tool.promptStyle.notes,
    ]),
  ];
  return sections.filter((s, i, all) => !(s === '' && all[i - 1] === '')).join('\n') + '\n';
}

/**
 * Files that keep an AI coding tool on track across all later prompts (export for vibe coders).
 * `spec` is the generated frontend prompt (Product + Technical Blueprint).
 */
export function buildProjectFiles(input: {
  project: Project;
  blueprint: Blueprint;
  tech: TechState | null;
  tool: ToolProfile;
  spec: string;
  phases?: string;
  design?: DesignExport | null;
  architecture?: Architecture | null;
  /** Step B spec: entity files and the tailored feature folders. */
  buildSpec?: BuildSpecContent | null;
  /** Mobile rules for every screen. */
  responsive?: ResponsiveGuide | null;
}): ProjectFile[] {
  const { project, blueprint, tech, tool, spec, phases, design } = input;
  const target = RULES_FILE[tool.id] ?? KNOWLEDGE;
  const ui = design ? designFile(design, tool, project.input.name) : null;
  let rules = rulesContent(
    project,
    blueprint,
    tech,
    tool,
    design && ui ? designRuleLines(design, ui.path) : [],
    input.architecture ?? null,
    input.buildSpec ?? null,
    input.responsive ?? null,
  );
  if (tool.id === 'cursor')
    rules = `---\ndescription: ${project.input.name} — project rules\nalwaysApply: true\n---\n\n${rules}`;
  return [
    { ...target, content: rules },
    { path: 'docs/spec.md', purpose: 'Full product and technical requirements.', content: spec },
    ...(phases
      ? [{ path: 'docs/phases.md', purpose: 'Build order: one phase per prompt.', content: phases }]
      : []),
    ...(ui ? [ui] : []),
  ];
}
