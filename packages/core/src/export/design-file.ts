import type { DesignData, DesignSystem, ToolProfile } from '@go-ship/schemas';
import { designSkill } from '../design/text';

export interface DesignExport {
  system: DesignSystem;
  data: DesignData;
}

/**
 * The project's own UI/UX skill, placed where each tool picks it up:
 * a Claude Code skill, a Cursor rule for UI files, or a plain doc for other tools.
 */
export function designFile(d: DesignExport, tool: ToolProfile, projectName: string) {
  const skill = designSkill(d.system, d.data, projectName);
  if (tool.id === 'claude-code')
    return {
      path: '.claude/skills/ui-ux/SKILL.md',
      purpose: 'Claude Code skill — used automatically whenever it builds or changes UI.',
      content: skill,
    };
  const body = skill.replace(/^---[\s\S]*?---\n\n/, '');
  if (tool.id === 'cursor')
    return {
      path: '.cursor/rules/ui-ux.mdc',
      purpose: 'Cursor rule — applied when editing UI files.',
      content: `---\ndescription: ${projectName} design system and UI quality rules\nglobs: ["**/*.tsx", "**/*.jsx", "**/*.css", "**/*.vue", "**/*.html"]\nalwaysApply: false\n---\n\n${body}`,
    };
  return {
    path: 'docs/design-system.md',
    purpose: 'Design system and UI rules — paste with UI prompts or add to project knowledge.',
    content: body,
  };
}

/** Lines for the always-on rules file pointing at the design file. */
export function designRuleLines(d: DesignExport, path: string): string[] {
  const p = d.system.palette;
  return [
    `Design: ${d.system.style.name} (${d.system.mode}) · primary ${p.primary} · accent ${p.accent} · fonts ${d.system.fonts.heading} / ${d.system.fonts.body}${d.system.fonts.arabicBody ? ` · Arabic ${d.system.fonts.arabicBody}` : ''}`,
    `Follow \`${path}\` for every UI change: only its tokens and fonts, and its checklist before finishing.`,
  ];
}
