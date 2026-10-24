import { technicalBlueprint } from '@go-ship/core';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { parseInput } from './shared';
import { loadTech, requireTechProject } from './tech-context';

/** Module 03 output (spec §10): the structured Technical Blueprint. */
export function getTechnicalBlueprint(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  const project = requireTechProject(ctx, projectId);
  return technicalBlueprint(loadTech(ctx, project), ctx.content.techCopy[project.language]);
}
