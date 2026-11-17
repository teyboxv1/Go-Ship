import { DomainError, type BuildDecision } from '@go-ship/core';
import { CoverageSectionSchema } from '@go-ship/schemas';
import { ensureBuildSpec } from './build-spec.service';
import type { ServiceContext } from './context';
import { requireBlueprint, requireProject } from './shared';

/**
 * Grill Up answers that are build instructions — their question fed no Blueprint list (mapsTo null),
 * e.g. order statuses, main device, empty screens. Items-producing answers are already in the Blueprint.
 */
export function buildDecisions(ctx: ServiceContext, projectId: string): BuildDecision[] {
  return ctx.repos.answers
    .list(projectId)
    .filter((a) => !a.skipped && (a.kind === 'ai' || a.kind === 'bank') && a.value.trim())
    .filter((a) => !ctx.repos.grillQuestions.get(projectId, a.questionId)?.mapsTo)
    .map((a) => ({
      section: CoverageSectionSchema.safeParse(a.section).success
        ? CoverageSectionSchema.parse(a.section)
        : null,
      question: a.questionText,
      answer: a.value,
    }));
}

/**
 * Project, tool, Technical + Product Blueprint, build decisions and the build spec — what both the
 * frontend prompt and the Backend Contract are made from. A Technical Blueprint, when present,
 * must be confirmed first (BR-12).
 */
export async function loadSpecContext(ctx: ServiceContext, projectId: string, toolId?: string) {
  const project = requireProject(ctx, projectId);
  const id = toolId ?? project.targetTool;
  if (!id)
    throw new DomainError('INVALID_STATE', 'No tool selected — call select_tool or pass toolId');
  const tool = ctx.content.toolProfiles.find((t) => t.id === id);
  if (!tool) throw new DomainError('NOT_FOUND', `Unknown tool "${id}"`);
  const tech = ctx.repos.tech.get(projectId);
  if (tech && !tech.confirmed)
    throw new DomainError(
      'INVALID_STATE',
      'Confirm your Tech Stack first (Accept Recommendations), then generate the prompt',
    );
  const blueprint = requireBlueprint(ctx, projectId);
  const decisions = buildDecisions(ctx, projectId);
  // Step B: data model, roles, screens and rules (AI, cached per Blueprint + decisions).
  const spec = await ensureBuildSpec(ctx, project, blueprint, decisions, tool, tech);
  return { project, tool, tech, blueprint, decisions, spec };
}
