import { DomainError, recommendTool as recommend } from '@go-ship/core';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';

export const RecommendToolInputSchema = z.object({
  projectId: z.string().min(1),
  wantsCodeOwnership: z.boolean().optional(),
});

/** Stage 3: rule-based recommendation with reasons and alternatives. */
export function recommendTool(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(RecommendToolInputSchema, raw);
  const project = requireProject(ctx, input.projectId);
  return {
    recommendation: recommend(ctx.content.toolProfiles, {
      projectType: project.input.projectType,
      expertise: project.input.expertise,
      ...(input.wantsCodeOwnership !== undefined
        ? { wantsCodeOwnership: input.wantsCodeOwnership }
        : {}),
    }),
    availableTools: ctx.content.toolProfiles.map((t) => ({ id: t.id, name: t.name })),
  };
}

export const SelectToolInputSchema = z.object({
  projectId: z.string().min(1),
  toolId: z.string().min(1),
});

export function selectTool(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(SelectToolInputSchema, raw);
  return logged(
    ctx,
    { stage: 'tool', action: 'select_tool', projectId: input.projectId, input: raw },
    () => {
      requireProject(ctx, input.projectId);
      const tool = ctx.content.toolProfiles.find((t) => t.id === input.toolId);
      if (!tool) throw new DomainError('NOT_FOUND', `Unknown tool "${input.toolId}"`);
      const at = ctx.now();
      ctx.repos.transaction(() => {
        ctx.repos.projects.setTargetTool(input.projectId, tool.id, at);
        ctx.repos.projects.setStatus(input.projectId, 'tool-selected', at);
      });
      return { projectId: input.projectId, tool: { id: tool.id, name: tool.name } };
    },
  );
}
