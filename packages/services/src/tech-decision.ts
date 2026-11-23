import { DomainError, techPhase, warningFor } from '@go-ship/core';
import type { Project, TechArea, TechDecision, TechState } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { resolveTool } from './tech-context';

/**
 * The user's own choice for one Technical Blueprint area (FR-09): kept as `source: 'user'`, with a
 * warning when it is risky. Added when the recommendation had no line for that area.
 */
export function withUserDecision(
  ctx: ServiceContext,
  project: Project,
  s: TechState,
  area: TechArea,
  choice: string,
): TechDecision[] {
  if (techPhase(s) === 'mandatory' || !s.decisions.length)
    throw new DomainError('INVALID_STATE', 'Finish the questions to get a recommendation first');
  const { tool } = resolveTool(ctx, project, s);
  const maturity = s.answers.find((a) => a.questionId === 'maturity')?.value ?? '';
  const copy = ctx.content.techCopy[project.language];
  const warning = warningFor({ area, choice }, tool, maturity, copy);
  const user = (d?: TechDecision): TechDecision => ({
    area,
    scope: d?.scope ?? 'now',
    reason: d?.reason ?? '',
    choice,
    source: 'user',
    ...(warning ? { warning } : {}),
  });
  return s.decisions.some((d) => d.area === area)
    ? s.decisions.map((d) => (d.area === area ? user(d) : d))
    : [...s.decisions, user()];
}
