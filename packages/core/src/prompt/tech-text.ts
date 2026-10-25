import type { TechState } from '@go-ship/schemas';

/** Preferred stack line from the confirmed Technical Blueprint (frontend + UI). */
export function techStackLine(tech: TechState | null | undefined): string | null {
  if (!tech?.confirmed) return null;
  const pick = (a: string) => tech.decisions.find((d) => d.area === a)?.choice;
  const parts = [pick('frontend'), pick('ui')].filter(Boolean);
  return parts.length ? parts.join(' + ') : null;
}

/** Areas that are infrastructure notes, not features — never listed as "planned for later". */
const NOT_FEATURES = new Set(['hosting', 'scalability']);

/** Real future features from the Technical Blueprint (excludes hosting and scaling notes). */
export function laterFeatures(tech: TechState | null | undefined): TechState['decisions'] {
  return tech?.decisions.filter((d) => d.scope === 'future' && !NOT_FEATURES.has(d.area)) ?? [];
}

/**
 * "## Technical Setup": what to build now vs. what is only planned (FR-10, BR-11).
 * Future items are listed so the code leaves room for them — never implemented.
 */
export function techSetupText(tech: TechState | null | undefined): string {
  if (!tech?.confirmed) return '';
  const now = tech.decisions.filter((d) => d.scope === 'now' && d.area !== 'tool');
  const later = laterFeatures(tech);
  const line = (d: (typeof now)[number]) => `- **${d.area}**: ${d.choice} — ${d.reason}`;
  const parts = [`## Technical Setup\n${now.map(line).join('\n')}\n`];
  if (later.length)
    parts.push(
      `## Planned for Later (do NOT build now)\nKeep the code ready for these; use mock data or simulated services instead:\n${later.map(line).join('\n')}\n`,
    );
  const open = [...tech.assumptions, ...tech.unresolved];
  if (open.length)
    parts.push(`## Technical Assumptions\n${open.map((t) => `- ${t}`).join('\n')}\n`);
  return parts.join('\n');
}
