import type { Blueprint, BlueprintItem, TechState } from '@go-ship/schemas';
import { laterFeatures } from '../prompt/tech-text';
import { requirementText } from '../prompt/clean-text';

const words = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2),
  );

const overlap = (a: Set<string>, text: string) => [...words(text)].filter((w) => a.has(w)).length;

/**
 * The slice of the Product + Technical Blueprint a follow-up needs: items most related to the
 * user's words first (never the whole Blueprint), plus the confirmed stack and later-only items.
 */
export function followUpContext(bp: Blueprint, tech: TechState | null, feedback: string): string {
  const ask = words(feedback);
  const confirmed = (xs: BlueprintItem[]) => xs.filter((x) => x.status === 'confirmed');
  const related = (xs: BlueprintItem[], max: number) =>
    confirmed(xs)
      .map((x) => ({ text: requirementText(x.text), score: overlap(ask, x.text) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, max)
      .map((x) => `- ${x.text}`);
  const now = tech?.decisions.filter((d) => d.scope === 'now' && d.area !== 'tool') ?? [];
  const later = laterFeatures(tech);
  // A heading only when it has lines under it.
  const group = (title: string, lines: string[]) => (lines.length ? [title, ...lines] : []);
  return [
    `Product: ${bp.summary}`,
    ...group('Related features:', related(bp.coreFeatures, 6)),
    ...group('Related pages:', related(bp.pages, 4)),
    ...group('Rules to keep:', related(bp.constraints, 5)),
    ...group(
      'Tech stack (keep):',
      now.map((d) => `- ${d.area}: ${d.choice}`),
    ),
    ...group(
      'Planned for later (do not build):',
      later.map((d) => `- ${d.choice}`),
    ),
  ].join('\n');
}
