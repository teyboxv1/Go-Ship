import {
  BLUEPRINT_SECTIONS,
  type Answer,
  type Blueprint,
  type BlueprintItem,
  type DesignData,
  type DesignSystem,
  type Project,
  type TechState,
  type ToolProfile,
} from '@go-ship/schemas';
import { dedupeItems, itemKey, pageText, requirementText } from './clean-text';
import { designSection } from '../design/text';
import { checklistExtras, implementationRules, projectTraits } from './rules';
import { journeysText, modulesText } from './structure-text';
import { techSetupText, techStackLine } from './tech-text';

export interface AssembleInput {
  project: Project;
  blueprint: Blueprint;
  answers: Answer[];
  tool: ToolProfile;
  sectionTitles: Record<string, string>;
  /** Confirmed Technical Blueprint from Module 03 (optional for older flows). */
  tech?: TechState | null;
  /** Design Direction: the chosen (or recommended) design system. */
  design?: { system: DesignSystem; data: DesignData } | null;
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

/** Pure assembly of the frontend implementation prompt + coverage report. */
export function assemblePrompt(input: AssembleInput): {
  markdown: string;
  coverage: { totalItems: number; includedItems: number; missingItemIds: string[] };
} {
  const { project, blueprint: bp, answers, tool, sectionTitles, tech, design } = input;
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
  parts.push(list('UI/UX Direction', bp.uiDirection));
  if (design) parts.push(designSection(design.system, design.data));
  parts.push(list('Constraints', bp.constraints));

  const bySection = new Map<string, Answer[]>();
  for (const a of answers.filter((x) => !x.skipped && x.kind === 'bank' && x.section)) {
    bySection.set(a.section!, [...(bySection.get(a.section!) ?? []), a]);
  }
  for (const [section, items] of bySection) {
    parts.push(
      `## ${sectionTitles[section] ?? section}\n${items.map((a) => `- **${a.questionText}** ${a.value}`).join('\n')}\n`,
    );
  }

  // Open = unresolved open questions (skips land here too) + guesses never confirmed. Each listed once.
  const open = [
    ...new Set([
      ...bp.openQuestions.filter((i) => i.status === 'unconfirmed').map((i) => i.text),
      ...unconfirmedGuesses(bp).map((i) => `Assumption to verify: ${i.text}`),
    ]),
  ];
  if (open.length) {
    parts.push(
      `## Open Decisions\nUse sensible defaults and keep them easy to change:\n${open.map((t) => `- ${t}`).join('\n')}\n`,
    );
  }

  parts.push(techSetupText(tech));
  const traits = projectTraits(bp);
  parts.push(
    `## Implementation Rules\n${implementationRules(traits, tool)
      .map((r) => `- ${r}\n`)
      .join('')}`,
  );
  parts.push(
    `## Acceptance Checklist\n${[
      ...usable(bp.coreFeatures).map((f) => requirementText(f.text)),
      ...checklistExtras(traits),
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
