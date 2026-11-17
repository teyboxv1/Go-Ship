import {
  BLUEPRINT_SECTIONS,
  type Architecture,
  type Blueprint,
  type BuildSpecContent,
  type BlueprintItem,
  type DesignData,
  type DesignSystem,
  type Project,
  type ResponsiveGuide,
  type TechState,
  type ToolProfile,
} from '@go-ship/schemas';
import { dedupeItems, itemKey, pageText, requirementText } from './clean-text';
import { designSection } from '../design/text';
import { architectureText, projectStructure } from './architecture';
import { conflictsText, findSpecConflicts } from './conflicts';
import { decisionsText, type BuildDecision } from './decisions';
import { dataModelText, rolesText, ruleChecks, rulesText, screensText } from './spec-text';
import {
  checklistExtras,
  implementationRules,
  mobileRules,
  projectTraits,
  navSections,
} from './rules';
import { journeysText, modulesText } from './structure-text';
import { techSetupText, techStackLine } from './tech-text';

export interface AssembleInput {
  project: Project;
  blueprint: Blueprint;
  /** Every Grill Up answer that is a build instruction (no Blueprint list) — see decisions.ts. */
  decisions: BuildDecision[];
  /** Step B: data model, roles, screens, business rules. */
  spec?: BuildSpecContent | null;
  tool: ToolProfile;
  sectionTitles: Record<string, string>;
  /** Confirmed Technical Blueprint from Module 03 (optional for older flows). */
  tech?: TechState | null;
  /** Design Direction: the chosen (or recommended) design system. */
  design?: { system: DesignSystem; data: DesignData } | null;
  /** Folder structure + code rules for the stack (null = the tool has its own). */
  architecture?: Architecture | null;
  /** Mobile rules + the screen-size check. */
  responsive?: ResponsiveGuide | null;
}

/** Requirements = confirmed items, plus user-stated items. Unconfirmed guesses go to Open Decisions instead. */
const usable = (items: BlueprintItem[]) =>
  dedupeItems(
    items.filter(
      (i) => i.status === 'confirmed' || (i.status === 'unconfirmed' && i.source === 'user'),
    ),
  );
const unconfirmedGuesses = (bp: Blueprint) =>
  BLUEPRINT_SECTIONS.filter((s) => s !== 'openQuestions').flatMap((s) =>
    bp[s].filter((i) => i.source === 'inferred' && i.status === 'unconfirmed'),
  );
type Render = (text: string) => string;

const bullet = (i: BlueprintItem, render: Render) =>
  `- ${i.priority ? `[${i.priority.toUpperCase()}] ` : ''}${render(i.text)}`;

function list(title: string, items: BlueprintItem[], render: Render = requirementText): string {
  const u = usable(items);
  return u.length ? `## ${title}\n${u.map((i) => bullet(i, render)).join('\n')}\n` : '';
}

/**
 * Questions still open when the prompt is made: unresolved open questions (skips land here too)
 * plus guesses never confirmed, each once. Grill Up asks them first; what is left was skipped.
 */
export function openDecisions(bp: Blueprint, decisions: { question: string }[]): string[] {
  const answered = new Set(decisions.map((d) => itemKey(d.question)));
  return [
    ...new Set([
      ...bp.openQuestions.filter((i) => i.status === 'unconfirmed').map((i) => i.text),
      ...unconfirmedGuesses(bp).map((i) => `Assumption to verify: ${i.text}`),
    ]),
  ].filter((t) => !answered.has(itemKey(t)));
}

/** Pure assembly of the frontend implementation prompt + coverage report. */
export function assemblePrompt(input: AssembleInput): {
  markdown: string;
  coverage: { totalItems: number; includedItems: number; missingItemIds: string[] };
} {
  const { project, blueprint: bp, decisions, tool, sectionTitles, tech, design } = input;
  const spec = input.spec ?? null;
  const arch = input.architecture ?? null;
  const mobile = input.responsive ?? null;
  const parts: string[] = [];

  parts.push(`# Frontend Implementation Prompt — ${project.input.name}\n`);
  parts.push(
    `Target tool: **${tool.name}** · Preferred stack: ${techStackLine(tech) ?? tool.preferredStack}\n`,
  );
  parts.push(`## Overview\n${bp.summary}\n`);
  parts.push(list('Goals', bp.goals));
  parts.push(list('Target Users', bp.targetUsers));
  parts.push(list('Core Features', bp.coreFeatures));
  parts.push(modulesText(bp));
  parts.push(list('Pages & Routes', bp.pages, pageText));
  parts.push(journeysText(bp));
  parts.push(list('User Flows', bp.userFlows));
  if (spec) {
    parts.push(rolesText(spec));
    parts.push(dataModelText(spec));
    parts.push(screensText(spec.screens));
    parts.push(rulesText(spec.rules));
    parts.push(conflictsText(findSpecConflicts(bp, spec, decisions)));
  }
  parts.push(list('UI/UX Direction', bp.uiDirection));
  if (design) parts.push(designSection(design.system, design.data));
  parts.push(list('Constraints', bp.constraints));

  parts.push(decisionsText(decisions, sectionTitles));

  const open = openDecisions(bp, decisions);
  if (open.length) {
    parts.push(
      `## Not decided yet\nThe user has not answered these yet. Build the simplest single version for each (no extra options or switchers) and keep it easy to change later:\n${open.map((t) => `- ${t}`).join('\n')}\n`,
    );
  }

  parts.push(techSetupText(tech));
  const traits = projectTraits(bp);
  if (arch)
    parts.push(
      `## Folder Structure\n${architectureText(arch, projectStructure(arch, { spec, blueprint: bp }))}\n`,
    );
  parts.push(
    `## Implementation Rules\n${implementationRules(traits, tool, {
      mobile: mobile ? mobileRules(mobile, traits, navSections(bp)) : undefined,
      structured: !!arch,
    })
      .map((r) => `- ${r}\n`)
      .join('')}`,
  );
  parts.push(
    `## Acceptance Checklist\n${[
      ...(spec?.rules.length
        ? ruleChecks(spec.rules)
        : usable(bp.coreFeatures).map((f) => requirementText(f.text))),
      ...checklistExtras(traits, mobile?.doneCheck),
    ]
      .map((t) => `- [ ] ${t}`)
      .join('\n')}\n`,
  );

  const markdown = parts.filter(Boolean).join('\n');
  // Coverage: every requirement item, counted as covered when its rendered text
  // (or the kept copy of a duplicate) appears in the prompt.
  const sections = BLUEPRINT_SECTIONS.filter((s) => s !== 'assumptions' && s !== 'openQuestions');
  const all: BlueprintItem[] = [];
  const missing: string[] = [];
  for (const s of sections) {
    const render = s === 'pages' ? pageText : requirementText;
    const kept = usable(bp[s]);
    for (const i of bp[s].filter((x) => usable([x]).length)) {
      all.push(i);
      const match = kept.find((k) => itemKey(k.text) === itemKey(i.text));
      if (!match || !markdown.includes(render(match.text))) missing.push(i.id);
    }
  }
  return {
    markdown,
    coverage: {
      totalItems: all.length,
      includedItems: all.length - missing.length,
      missingItemIds: missing,
    },
  };
}
