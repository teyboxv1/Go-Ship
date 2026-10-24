import { assemblePrompt, DomainError } from '@go-ship/core';
import type { GeneratedPrompt } from '@go-ship/schemas';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

export const GeneratePromptInputSchema = z.object({
  projectId: z.string().min(1),
  /** Overrides the project's selected tool. */
  toolId: z.string().optional(),
});

/** Stage 4: build the tool-optimized frontend prompt and a coverage report. */
export function generatePrompt(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(GeneratePromptInputSchema, raw);
  return logged(
    ctx,
    { stage: 'prompt', action: 'generate_prompt', projectId: input.projectId, input: raw },
    () => {
      const project = requireProject(ctx, input.projectId);
      const toolId = input.toolId ?? project.targetTool;
      if (!toolId)
        throw new DomainError(
          'INVALID_STATE',
          'No tool selected — call select_tool or pass toolId',
        );
      const tool = ctx.content.toolProfiles.find((t) => t.id === toolId);
      if (!tool) throw new DomainError('NOT_FOUND', `Unknown tool "${toolId}"`);
      const tech = ctx.repos.tech.get(input.projectId);
      if (tech && !tech.confirmed)
        throw new DomainError(
          'INVALID_STATE',
          'Confirm your Tech Stack first (Accept Recommendations), then generate the prompt',
        );
      const blueprint = requireBlueprint(ctx, input.projectId);
      const { markdown, coverage } = assemblePrompt({
        project,
        blueprint,
        answers: ctx.repos.answers.list(input.projectId),
        tool,
        sectionTitles: ctx.content.sectionTitles,
        tech,
      });
      const prompt: GeneratedPrompt = {
        projectId: project.id,
        toolId: tool.id,
        blueprintVersion: blueprint.version,
        markdown,
        coverage,
        createdAt: ctx.now(),
      };
      ctx.repos.transaction(() => {
        ctx.repos.prompts.insert(prompt);
        ctx.repos.projects.setStatus(project.id, 'prompt-ready', prompt.createdAt);
      });
      return { prompt };
    },
  );
}
