import type { Expertise, ProjectType, ToolProfile, ToolRecommendation } from '@go-ship/schemas';
import { DomainError } from '../shared/result';

export interface RecommendInput {
  projectType: ProjectType;
  expertise: Expertise;
  wantsCodeOwnership?: boolean;
}

/** Rule-based scoring (prototype). Transparent and explainable on purpose. */
function score(t: ToolProfile, i: RecommendInput): { score: number; reasons: string[] } {
  let s = 0;
  const reasons: string[] = [];
  if (t.bestFor.includes(i.projectType)) {
    s += 3;
    reasons.push(`strong fit for ${i.projectType.replace('-', ' ')} projects`);
  }
  if (t.expertise.includes(i.expertise)) {
    s += 3;
    reasons.push(`suited to ${i.expertise.replace('-', ' ')} users`);
  }
  if (i.wantsCodeOwnership !== undefined && t.ownsCode === i.wantsCodeOwnership) {
    s += 2;
    reasons.push(t.ownsCode ? 'you work directly in your own codebase' : 'hosted, no local setup');
  }
  return { score: s, reasons };
}

export function recommendTool(profiles: ToolProfile[], input: RecommendInput): ToolRecommendation {
  if (profiles.length === 0) throw new DomainError('NOT_FOUND', 'No tool profiles configured');
  const ranked = profiles
    .map((t) => ({ t, ...score(t, input) }))
    .sort((a, b) => b.score - a.score || a.t.id.localeCompare(b.t.id));
  const [best, ...rest] = ranked;
  const why = (r: (typeof ranked)[number]) =>
    r.reasons.length
      ? `Recommended because it is a ${r.reasons.join(', ')}.`
      : 'General-purpose option.';
  return {
    toolId: best!.t.id,
    toolName: best!.t.name,
    reason: why(best!),
    alternatives: rest
      .slice(0, 2)
      .map((r) => ({ toolId: r.t.id, toolName: r.t.name, reason: why(r) })),
  };
}
