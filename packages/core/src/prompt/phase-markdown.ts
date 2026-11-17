export interface PromptPhase {
  title: string;
  markdown: string;
  summary: string;
}

export interface PhaseStep {
  title: string;
  summary: string;
  build: string;
  done: string[];
}

const list = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');
const checks = (xs: string[]) => xs.map((x) => `- [ ] ${x}`).join('\n');

/**
 * Turns the build steps into paste-ready phase prompts: what to build, what not to touch
 * (later phases, real backend, earlier work, the folder structure) and the checks that end it.
 */
export function renderPhases(input: {
  projectName: string;
  toolName: string;
  steps: PhaseStep[];
  later: string[];
  structured: boolean;
  /** Screen-size check that ends every phase (null = none). */
  doneCheck: string | null;
}): { phases: PromptPhase[]; markdown: string } {
  const { projectName, toolName, steps, later } = input;
  const total = steps.length;
  const phases = steps.map((s, i) => ({
    title: s.title,
    summary: s.summary,
    markdown: [
      `# Phase ${i + 1} of ${total} — ${s.title}`,
      `Project: **${projectName}** · Tool: ${toolName} · Read docs/spec.md first for the whole product (paste it first if your tool has no project files); this phase says what to build now.`,
      '',
      '## Build',
      s.build,
      '',
      '## Do not',
      list([
        'Start later phases yet.',
        // The last phase is the polish pass: it may restyle earlier screens.
        ...(i > 0 && i < total - 1
          ? ['Rewrite earlier work that already works — change only what this phase needs.']
          : []),
        'Build real backend, database, auth or deployment — use mock data and simulated services.',
        ...(later.length ? [`Implement planned-for-later items: ${later.join('; ')}.`] : []),
        ...(input.structured && i > 0
          ? [
              'Break the folder structure from Phase 1: pages put components together, services hold the logic and mock data.',
            ]
          : []),
      ]),
      '',
      '## Done when',
      // Every phase ends with the same screen-size check, so phone problems never pile up.
      checks([...s.done, ...(input.doneCheck ? [input.doneCheck] : [])]),
      '',
    ].join('\n'),
  }));
  const markdown = [
    `# ${projectName} — build phases`,
    '',
    'Paste one phase at a time into your AI coding tool. Move on only when its checks pass.',
    'Keep one chat or session for all phases, so the tool remembers the earlier screens and the design.',
    "To check a phase, run Go Ship's Build Check (free, on your computer) instead of asking the tool to review everything — it gives a short fix prompt with only what failed.",
    '',
    ...phases.map((p) => p.markdown),
  ].join('\n');
  return { phases, markdown };
}
