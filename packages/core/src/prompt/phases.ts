import type {
  Architecture,
  Blueprint,
  BlueprintItem,
  BuildSpecContent,
  DesignData,
  DesignSystem,
  Project,
  ResponsiveGuide,
  TechState,
  ToolProfile,
} from '@go-ship/schemas';
import { designSetup } from '../design/text';
import { architectureText, projectStructure } from './architecture';
import { pageText, requirementText } from './clean-text';
import { decisionLines, type BuildDecision } from './decisions';
import { dataModelText, rolesText, ruleChecks, rulesText, screensText } from './spec-text';
import { i18nRules, mobileRules, projectTraits, sectionCount } from './rules';
import { journeySteps } from './journey-phases';
import { laterFeatures, techStackLine } from './tech-text';

export interface PromptPhase {
  title: string;
  markdown: string;
  summary: string;
}

const confirmed = (xs: BlueprintItem[]) => xs.filter((x) => x.status === 'confirmed');
const list = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');
const checks = (xs: string[]) => xs.map((x) => `- [ ] ${x}`).join('\n');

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
  /** Folder structure + code rules: set up in Phase 1, kept in every later phase. */
  architecture?: Architecture | null;
  /** Mobile rules (Phase 1) and the screen-size check that ends every phase. */
  responsive?: ResponsiveGuide | null;
}): { phases: PromptPhase[]; markdown: string } {
  const { project, blueprint: bp, tech, tool, design } = input;
  const decisions = input.decisions ?? [];
  const spec = input.spec ?? null;
  const arch = input.architecture ?? null;
  const mobile = input.responsive ?? null;
  const uiChecks = design ? design.data.checklist.filter((c) => c.priority !== 'medium') : [];
  const traits = projectTraits(bp);
  const stack = techStackLine(tech) ?? tool.preferredStack;
  const modules = bp.modules.filter((m) => m.status !== 'rejected');
  const pages = confirmed(bp.pages).map((p) => pageText(p.text).replace(/\*\*/g, ''));
  const journey = journeySteps(bp, spec);
  const otherRules = spec?.rules.filter((r) => !journey.coveredRuleIds.has(r.id)) ?? [];
  const features = confirmed(bp.coreFeatures);
  const featureText = new Map(features.map((f) => [f.id, requirementText(f.text)]));
  const later = laterFeatures(tech).map((d) => d.choice);

  const screenCount = spec?.screens.length ?? pages.length;
  const steps: { title: string; summary: string; build: string; done: string[] }[] = [
    {
      title: 'Foundation & navigation',
      summary: `Set up the app, its look and the navigation${screenCount ? ` with all ${screenCount} screens as placeholders` : ''}.`,
      build: [
        `Set up the project with ${stack}.`,
        ...(arch ? [architectureText(arch, projectStructure(arch, { spec, blueprint: bp }))] : []),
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
        ...(mobile
          ? ['Mobile rules for every screen:', list(mobileRules(mobile, traits, sectionCount(bp)))]
          : []),
        ...(traits.bilingual ? ['Set up both languages from the start:', list(i18nRules())] : []),
        ...decisionLines(decisions, 'foundation'),
      ].join('\n'),
      done: [
        ...(arch ? ['The folders match the structure above'] : []),
        'Every page is reachable from the navigation',
        'Navigation works on a phone and on desktop',
        ...(traits.rtl ? ['Layout flips correctly for Arabic (RTL)'] : []),
        ...(traits.bilingual ? ['The language switcher changes all text and the direction'] : []),
        'No console errors',
      ],
    },
    ...journey.steps,
    {
      title: 'Complete the features',
      summary: 'Finish every feature and make each business rule work exactly as written.',
      build: [
        'Make sure every core feature below works (most may already exist from earlier phases):',
        ...modules.map((m) => {
          const fs = m.featureIds.map((id) => featureText.get(id)).filter((x): x is string => !!x);
          return fs.length ? `**${m.name}**\n${list(fs)}` : '';
        }),
        ...(modules.length ? [] : [list(features.map((f) => requirementText(f.text)))]),
        ...(otherRules.length ? [rulesText(otherRules)] : []),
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
        ? [...ruleChecks(otherRules), 'Every core feature listed above works']
        : features.map((f) => `${requirementText(f.text)}`),
    },
    {
      title: 'States, responsiveness & polish',
      summary: `Add loading, empty and error states, make every screen work on ${traits.mobileFirst ? 'phones first' : 'phones and desktop'}, and polish the look.`,
      build: [
        'Add loading, empty, error and success states to every data view and form.',
        mobile
          ? 'Re-check every screen against the mobile rules from Phase 1 at 360px, 768px and desktop; fix anything cut off, overlapping or scrolling sideways.'
          : traits.mobileFirst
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
        ...(mobile ? [] : ['All screens work at 360px and on desktop']),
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
    summary: s.summary,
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
        ...(arch && i > 0
          ? [
              'Break the folder structure from Phase 1: pages put components together, services hold the logic and mock data.',
            ]
          : []),
      ]),
      '',
      '## Done when',
      // Every phase ends with the same screen-size check, so phone problems never pile up.
      checks([...s.done, ...(mobile ? [mobile.doneCheck] : [])]),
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
