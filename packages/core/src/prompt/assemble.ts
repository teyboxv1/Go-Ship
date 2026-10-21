import {
  BLUEPRINT_SECTIONS,
  type Answer,
  type Blueprint,
  type BlueprintItem,
  type Project,
  type ToolProfile,
} from '@go-ship/schemas';

export interface AssembleInput {
  project: Project;
  blueprint: Blueprint;
  answers: Answer[];
  tool: ToolProfile;
  sectionTitles: Record<string, string>;
}

/** Requirements = confirmed items, plus user-stated items. Unconfirmed guesses go to Open Decisions instead. */
const usable = (items: BlueprintItem[]) =>
  items.filter(
    (i) => i.status === 'confirmed' || (i.status === 'unconfirmed' && i.source === 'user'),
  );
const unconfirmedGuesses = (bp: Blueprint) =>
  BLUEPRINT_SECTIONS.filter((s) => s !== 'openQuestions').flatMap((s) =>
    bp[s].filter((i) => i.source === 'inferred' && i.status === 'unconfirmed'),
  );
const bullet = (i: BlueprintItem) =>
  `- ${i.priority ? `[${i.priority.toUpperCase()}] ` : ''}${i.text}`;

function list(title: string, items: BlueprintItem[]): string {
  const u = usable(items);
  return u.length ? `## ${title}\n${u.map(bullet).join('\n')}\n` : '';
}

/** Pure assembly of the frontend implementation prompt + coverage report. */
export function assemblePrompt(input: AssembleInput): {
  markdown: string;
  coverage: { totalItems: number; includedItems: number; missingItemIds: string[] };
} {
  const { project, blueprint: bp, answers, tool, sectionTitles } = input;
  const parts: string[] = [];

  parts.push(`# Frontend Implementation Prompt — ${project.input.name}\n`);
  parts.push(`Target tool: **${tool.name}** · Preferred stack: ${tool.preferredStack}\n`);
  parts.push(`## Overview\n${bp.summary}\n`);
  parts.push(list('Goals', bp.goals));
  parts.push(list('Target Users', bp.targetUsers));
  parts.push(list('Core Features', bp.coreFeatures));
  parts.push(list('Pages & Routes', bp.pages));
  parts.push(list('User Flows', bp.userFlows));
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

  parts.push(
    `## Implementation Rules\n` +
      `- Frontend only. Simulate backend, auth and data with mock data and local state.\n` +
      `- Implement loading, empty, success and error states for every data view and form.\n` +
      `- Fully responsive: mobile (≥360px), tablet, desktop.\n` +
      `- Keep UI components presentational; put logic in hooks/services; small single-purpose files.\n` +
      tool.promptStyle.notes.map((n) => `- ${n}\n`).join(''),
  );
  parts.push(
    `## Acceptance Checklist\n${usable(bp.coreFeatures)
      .map((f) => `- [ ] ${f.text}`)
      .join(
        '\n',
      )}\n- [ ] All pages reachable via navigation\n- [ ] No console errors; responsive at all breakpoints\n`,
  );

  const markdown = parts.filter(Boolean).join('\n');
  const all = BLUEPRINT_SECTIONS.filter(
    (s) => s !== 'assumptions' && s !== 'openQuestions',
  ).flatMap((s) => usable(bp[s]));
  const missing = all.filter((i) => !markdown.includes(i.text)).map((i) => i.id);
  return {
    markdown,
    coverage: {
      totalItems: all.length,
      includedItems: all.length - missing.length,
      missingItemIds: missing,
    },
  };
}
