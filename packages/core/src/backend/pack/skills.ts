import type { BackendSkill } from '@go-ship/schemas';

/**
 * A backend skill as an Agent Skills `SKILL.md` (name + description front matter, short body).
 * Skills are guidance only — the compiled tests are the proof.
 */
export function renderSkill(s: BackendSkill, docPath: string): { path: string; content: string } {
  return {
    path: `.claude/skills/${s.name}/SKILL.md`,
    content: [
      '---',
      `name: ${s.name}`,
      `description: ${s.description}`,
      '---',
      '',
      `# ${s.name}`,
      '',
      `Source of truth: \`${docPath}\`.`,
      '',
      ...s.body.map((b) => `- ${b}`),
      '',
    ].join('\n'),
  };
}
