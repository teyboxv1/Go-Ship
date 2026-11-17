/**
 * Fits a prompt into the target tool's length limit (promptStyle.maxChars).
 * Trims boilerplate first — never features, rules, data model, roles or build decisions.
 */

/** Removes a "### Heading" block (its non-empty lines up to the next heading or blank line). */
const dropSub = (title: string) => (md: string) =>
  md.replace(new RegExp(`### ${title}\\n(?:(?!#)[^\\n]+(?:\\n|$))*`), '');

/** Screens keep name, route, purpose, actions and states; their layout and "shows" lines go. */
function compactScreens(md: string): string {
  let inScreen = false;
  return md
    .split('\n')
    .filter((line) => {
      if (line.startsWith('#')) inScreen = /^### .*\(`\//.test(line);
      return !(inScreen && /^- (Layout|Shows): /.test(line));
    })
    .join('\n');
}

const STEPS: { label: string; apply: (md: string) => string }[] = [
  { label: 'UI quality checklist', apply: dropSub('UI quality checklist') },
  { label: 'design "Avoid" list', apply: dropSub('Avoid') },
  { label: 'screen layout details', apply: compactScreens },
];

export interface BudgetResult {
  markdown: string;
  /** What was trimmed, in order. */
  trimmed: string[];
  /** Characters still over the limit after trimming (0 = fits). */
  overBy: number;
}

export function fitToBudget(markdown: string, maxChars: number): BudgetResult {
  let md = markdown;
  const trimmed: string[] = [];
  for (const step of STEPS) {
    if (md.length <= maxChars) break;
    const next = step.apply(md);
    if (next !== md) {
      md = next;
      trimmed.push(step.label);
    }
  }
  return { markdown: md, trimmed, overBy: Math.max(0, md.length - maxChars) };
}

/** User-facing warnings for a budget result. */
export function budgetWarnings(r: BudgetResult, toolName: string, what: string): string[] {
  return [
    ...(r.trimmed.length
      ? [`${what} was shortened for ${toolName}: removed ${r.trimmed.join(', ')}.`]
      : []),
    ...(r.overBy > 0
      ? [
          `${what} is still ${r.overBy} characters over ${toolName}'s limit — use the phases (one at a time) instead.`,
        ]
      : []),
  ];
}

/**
 * Applies the tool's promptStyle: fits the full prompt and each phase into maxChars and picks
 * what the user should paste — phases when the tool works in phases or the full prompt is too long.
 */
export function fitPromptToTool(
  full: string,
  phases: { title: string; markdown: string; summary: string }[],
  tool: { name: string; promptStyle: { phased: boolean; maxChars: number } },
) {
  const max = tool.promptStyle.maxChars;
  const f = fitToBudget(full, max);
  const fitted = phases.map((p) => ({ ...p, r: fitToBudget(p.markdown, max) }));
  const warnings = [
    ...budgetWarnings(f, tool.name, 'The full prompt'),
    ...fitted.flatMap((p) => budgetWarnings(p.r, tool.name, `Phase “${p.title}”`)),
  ];
  const recommended: 'phases' | 'full' =
    // Apps with 3+ phases build better step by step in every tool: one huge prompt makes even
    // Claude Code or Codex spread thin and skip details.
    phases.length && (tool.promptStyle.phased || f.overBy > 0 || phases.length >= 3)
      ? 'phases'
      : 'full';
  return {
    markdown: f.markdown,
    phases: fitted.map((p) => ({ title: p.title, summary: p.summary, markdown: p.r.markdown })),
    recommended,
    warnings,
  };
}
