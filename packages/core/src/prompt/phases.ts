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
import { conflictsText, findSpecConflicts } from './conflicts';
import { decisionLines, type BuildDecision } from './decisions';
import { dataModelText, rolesText, ruleChecks, rulesText, screensText } from './spec-text';
import { IMAGE_RULE, i18nRules, mobileRules, projectTraits, navSections } from './rules';
import { journeySteps } from './journey-phases';
import { renderPhases, type PhaseStep, type PromptPhase } from './phase-markdown';
import { phasePlan } from './phase-plan';

export type { PromptPhase };
import { laterFeatures, techStackLine } from './tech-text';

const confirmed = (xs: BlueprintItem[]) => xs.filter((x) => x.status === 'confirmed');
const list = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');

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
  const screenCount = spec?.screens.length ?? pages.length;
  const plan = phasePlan(screenCount);
  const journey = journeySteps(bp, spec, plan.maxJourneyPhases);
  const otherRules = spec?.rules.filter((r) => !journey.coveredRuleIds.has(r.id)) ?? [];
  const screensWithoutPhase =
    spec?.screens.filter((sc) => sc.journeys.length && !journey.coveredRoutes.has(sc.route)) ?? [];
  const features = confirmed(bp.coreFeatures);
  const featureText = new Map(features.map((f) => [f.id, requirementText(f.text)]));
  const later = laterFeatures(tech).map((d) => d.choice);

  type Step = PhaseStep;
  const foundation: Step = {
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
      IMAGE_RULE,
      ...(spec?.roles.length ? [rolesText(spec)] : []),
      ...(spec ? [conflictsText(findSpecConflicts(bp, spec, decisions))].filter(Boolean) : []),
      ...(mobile
        ? ['Mobile rules for every screen:', list(mobileRules(mobile, traits, navSections(bp)))]
        : []),
      ...(traits.bilingual ? ['Set up both languages from the start:', list(i18nRules())] : []),
      ...decisionLines(decisions, 'foundation'),
    ].join('\n'),
    done: [
      ...(arch ? ['The folders match the structure above'] : []),
      'Every page is reachable from the navigation',
      'Images are real photos that match their subject — no gray placeholders',
      'Navigation works on a phone and on desktop',
      ...(traits.rtl ? ['Layout flips correctly for Arabic (RTL)'] : []),
      ...(traits.bilingual ? ['The language switcher changes all text and the direction'] : []),
      'No console errors',
    ],
  };
  const featuresStep: Step = {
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
  };
  const polishStep: Step = {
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
      'Polish the visual design of every screen, including ones built in earlier phases: clear hierarchy, generous spacing, consistent cards and buttons, real-looking images, hover and pressed states. Restyle anything that looks unfinished.',
      'Check accessibility basics: labels, focus states, contrast.',
      ...(spec?.screens.length
        ? ['Keep the exact empty and error texts given with each screen.']
        : []),
      ...(screensWithoutPhase.length
        ? [
            'Use these exact empty and error texts:',
            list(
              screensWithoutPhase.map(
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
  };
  // Small apps: the remaining features and the polish pass share one message.
  const finish: Step[] = plan.mergeFinish
    ? [
        {
          title: 'States, polish & remaining features',
          summary: `${featuresStep.summary} ${polishStep.summary}`,
          build: [featuresStep.build, '', polishStep.build].join('\n'),
          done: [...featuresStep.done, ...polishStep.done],
        },
      ]
    : [featuresStep, polishStep];
  const steps: Step[] = [foundation, ...journey.steps, ...finish];

  return renderPhases({
    projectName: project.input.name,
    toolName: tool.name,
    steps,
    later,
    structured: !!arch,
    doneCheck: mobile?.doneCheck ?? null,
  });
}
