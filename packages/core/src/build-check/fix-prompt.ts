import type { ChecklistResult, Finding } from '@go-ship/schemas';

const ORDER = { blocker: 0, major: 1, minor: 2 } as const;
const where = (f: Finding) =>
  f.evidence
    .filter((e) => e.path !== 'package.json' || f.category === 'scope')
    .slice(0, 3)
    .map((e) => `\`${e.path}${e.line ? `:${e.line}` : ''}\``)
    .join(', ');

export interface FixPromptInput {
  projectName: string;
  toolName: string;
  phase: number;
  total: number;
  phaseTitle: string;
  findings: Finding[];
  checklist: ChecklistResult[];
  nextPhaseMarkdown: string | null;
  passed: boolean;
  /** Phase 2 backend planned: the fix pass may touch backend code. */
  backendPlanned?: boolean;
}

/** One paste-ready prompt: a focused fix pass, or (when the phase passed) the next phase. */
export function buildFixPrompt(i: FixPromptInput): string {
  if (i.passed) {
    return i.nextPhaseMarkdown
      ? [
          `Phase ${i.phase} (${i.phaseTitle}) is done. Continue with the next phase.`,
          '',
          i.nextPhaseMarkdown,
        ].join('\n')
      : `All ${i.total} phases of ${i.projectName} pass Go Ship's checks. Open the app and try every journey yourself; use follow-ups for anything you want to change.`;
  }
  const todo = [...i.findings].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  const passing = i.checklist.filter((c) => c.status === 'pass').map((c) => c.item);
  const verify = i.checklist.filter((c) => c.status !== 'pass').map((c) => c.item);
  return [
    `# Fix pass — Phase ${i.phase} of ${i.total}: ${i.phaseTitle}`,
    `Project: **${i.projectName}** · Tool: ${i.toolName}`,
    '',
    'Go Ship checked the code against the plan. Fix only the items below, then stop.',
    '',
    '## Fix these',
    ...todo.map((f, n) => `${n + 1}. **${f.title}**${where(f) ? ` (${where(f)})` : ''} — ${f.fix}`),
    '',
    '## Do not change',
    `- Anything that already works${passing.length ? `: ${passing.join('; ')}` : ''}.`,
    '- Do not start the next phase or add new features.',
    ...(i.backendPlanned
      ? []
      : [
          '- Do not add a real backend, database, sign-in or payments — keep mock data and simulated services.',
        ]),
    '',
    '## Done when',
    ...todo.map(
      (f) =>
        `- [ ] ${f.title.replace(/^Missing /, 'Has ').replace(/^Not built yet: /, 'Built: ')} — fixed`,
    ),
    ...verify.map((v) => `- [ ] ${v}`),
    '',
  ].join('\n');
}
