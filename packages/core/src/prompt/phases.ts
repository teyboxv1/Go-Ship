import type {
  Blueprint,
  BlueprintItem,
  BuildSpecContent,
  DesignData,
  DesignSystem,
  Project,
  TechState,
  ToolProfile,
} from '@go-ship/schemas';
import { designSetup } from '../design/text';
import { pageText, requirementText } from './clean-text';
import { decisionLines, type BuildDecision } from './decisions';
import {
  dataModelText,
  journeySpec,
  rolesText,
  ruleChecks,
  rulesText,
  screensText,
} from './spec-text';
import { projectTraits } from './rules';
import { techStackLine } from './tech-text';

export interface PromptPhase {
  title: string;
  markdown: string;
}

const confirmed = (xs: BlueprintItem[]) => xs.filter((x) => x.status === 'confirmed');
const list = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');
const checks = (xs: string[]) => xs.map((x) => `- [ ] ${x}`).join('\n');
const MAX_JOURNEY_PHASES = 3;

/**
 * Build order for AI coding tools (one phase per prompt): foundation & navigation →
 * one phase per main journey → remaining features → states, responsiveness & polish.
 * Each phase is self-contained, scoped ("do not start later phases") and ends with checks.
 */
export function buildPhases(input: {
  project: Project;
  blueprint: Blueprint;
  tech: TechState | null;
  tool: ToolProfile;
  /** Design Direction: tokens go into Phase 1, the UI checklist into the last phase. */
  design?: { system: DesignSystem; data: DesignData } | null;
  /** Grill Up build decisions; each goes into the phase that builds it. */
  decisions?: BuildDecision[];
  /** Step B build spec: data model + roles (Phase 1), screens per journey, rules (features). */
  spec?: BuildSpecContent | null;
}): { phases: PromptPhase[]; markdown: string } {
  const { project, blueprint: bp, tech, tool, design } = input;
  const decisions = input.decisions ?? [];
  const spec = input.spec ?? null;
  const uiChecks = design ? design.data.checklist.filter((c) => c.priority !== 'medium') : [];
  const traits = projectTraits(bp);
  const stack = techStackLine(tech) ?? tool.preferredStack;
  const modules = bp.modules.filter((m) => m.status !== 'rejected');
  const pages = confirmed(bp.pages).map((p) => pageText(p.text).replace(/\*\*/g, ''));
  const journeys = bp.journeys.filter((j) => j.status !== 'rejected' && j.steps.length >= 2);
  const features = confirmed(bp.coreFeatures);
  const featureText = new Map(features.map((f) => [f.id, requirementText(f.text)]));
  const later = tech?.decisions.filter((d) => d.scope === 'future').map((d) => d.choice) ?? [];

  const steps: { title: string; build: string; done: string[] }[] = [
    {
      title: 'Foundation & navigation',
      build: [
        `Set up the project with ${stack}.`,
        ...(design ? [designSetup(design.system)] : []),
        design
          ? 'Create the app shell and navigation for these sections:'
          : 'Create the app shell, design tokens (colors, type, spacing) and navigation for these sections:',
        list(modules.length ? modules.map((m) => m.name) : ['Main']),
        ...(spec?.screens.length
          ? [
              'Add a route with placeholder content for every screen:',
              list(spec.screens.map((sc) => `${sc.name} — \`${sc.route}\``)),
            ]
          : pages.length
            ? ['Add a route with placeholder content for every page:', list(pages)]
            : []),
        ...(spec?.entities.length
          ? [dataModelText(spec)]
          : [
              'Create typed mock data and service functions (e.g. `src/services/*`) for the main entities — no real backend.',
            ]),
        ...(spec?.roles.length ? [rolesText(spec)] : []),
        ...decisionLines(decisions, 'foundation'),
      ].join('\n'),
      done: [
        'Every page is reachable from the navigation',
        'Navigation works on a phone and on desktop',
        ...(traits.rtl ? ['Layout flips correctly for Arabic (RTL)'] : []),
        'No console errors',
      ],
    },
    ...journeys.slice(0, MAX_JOURNEY_PHASES).map((j) => {
      const js = spec ? journeySpec(spec, j.role) : { screens: [], rules: [] };
      return {
        title: `Journey: ${j.role}`,
        build: [
          `Make this journey work end to end with mock data: ${j.steps.map((s) => s.label).join(' → ')}.`,
          'Build the real screens, components and interactions for each step; keep data in the mock services.',
          screensText(js.screens, '### Screens in this journey'),
          ...(js.rules.length
            ? ['Rules that apply here:', rulesText(js.rules).split('\n').slice(2).join('\n')]
            : []),
        ]
          .filter(Boolean)
          .join('\n'),
        done: [
          ...j.steps.map((s) => `${s.label} works`),
          ...ruleChecks(js.rules),
          'The whole journey can be completed without errors',
        ],
      };
    }),
    {
      title: 'Complete the features',
      build: [
        'Make sure every core feature below works (most may already exist from earlier phases):',
        ...modules.map((m) => {
          const fs = m.featureIds.map((id) => featureText.get(id)).filter((x): x is string => !!x);
          return fs.length ? `**${m.name}**\n${list(fs)}` : '';
        }),
        ...(modules.length ? [] : [list(features.map((f) => requirementText(f.text)))]),
        ...(spec?.rules.length ? [rulesText(spec.rules)] : []),
        ...(spec
          ? [
              screensText(
                spec.screens.filter((sc) => !sc.journeys.length),
                '### Other screens',
              ),
            ]
          : []),
        ...decisionLines(decisions, 'features'),
      ]
        .filter(Boolean)
        .join('\n'),
      done: spec?.rules.length
        ? ruleChecks(spec.rules)
        : features.map((f) => `${requirementText(f.text)}`),
    },
    {
      title: 'States, responsiveness & polish',
      build: [
        'Add loading, empty, error and success states to every data view and form.',
        traits.mobileFirst
          ? 'Polish the phone layout first (360px), then tablet and desktop.'
          : 'Make every screen responsive: phone, tablet, desktop.',
        ...(confirmed(bp.uiDirection).length
          ? [
              'Apply the look & feel:',
              list(confirmed(bp.uiDirection).map((i) => requirementText(i.text))),
            ]
          : []),
        'Check accessibility basics: labels, focus states, contrast.',
        ...(spec?.screens.length
          ? [
              'Use these exact empty and error texts:',
              list(
                spec.screens.map(
                  (sc) => `${sc.name}: empty “${sc.emptyState}” · error “${sc.errorState}”`,
                ),
              ),
            ]
          : []),
        ...decisionLines(decisions, 'polish'),
      ].join('\n'),
      done: [
        'Every list and form shows loading, empty and error states',
        'All screens work at 360px and on desktop',
        design
          ? 'Only the design tokens and fonts from Phase 1 are used'
          : 'Looks consistent with the look & feel above',
        ...uiChecks.map((c) => c.rule),
      ],
    },
  ];

  const total = steps.length;
  const phases = steps.map((s, i) => ({
    title: s.title,
    markdown: [
      `# Phase ${i + 1} of ${total} — ${s.title}`,
      `Project: **${project.input.name}** · Tool: ${tool.name} · Full requirements: docs/spec.md (paste it first if your tool has no project files).`,
      '',
      '## Build',
      s.build,
      '',
      '## Do not',
      list([
        'Start later phases yet.',
        'Build real backend, database, auth or deployment — use mock data and simulated services.',
        ...(later.length ? [`Implement planned-for-later items: ${later.join('; ')}.`] : []),
      ]),
      '',
      '## Done when',
      checks(s.done),
      '',
    ].join('\n'),
  }));
  const markdown = [
    `# ${project.input.name} — build phases`,
    '',
    'Paste one phase at a time into your AI coding tool. Move on only when its checks pass.',
    '',
    ...phases.map((p) => p.markdown),
  ].join('\n');
  return { phases, markdown };
}
