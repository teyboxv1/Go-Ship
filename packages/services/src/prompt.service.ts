import { assemblePrompt, buildPhases, buildProjectFiles, DomainError } from '@go-ship/core';
import type { GeneratedPrompt } from '@go-ship/schemas';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { currentDesign } from './design.service';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

export const GeneratePromptInputSchema = z.object({
  projectId: z.string().min(1),
  /** Overrides the project's selected tool. */
  toolId: z.string().optional(),
});

/** Everything a prompt needs; a Technical Blueprint, when present, must be confirmed first (BR-12). */
function promptContext(ctx: ServiceContext, projectId: string, toolId?: string) {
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
  const design = { system: currentDesign(ctx, projectId), data: ctx.content.design };
  const assembled = assemblePrompt({
    project,
    blueprint,
    answers: ctx.repos.answers.list(projectId),
    tool,
    sectionTitles: ctx.content.sectionTitles,
    tech,
    design,
  });
  const phases = buildPhases({ project, blueprint, tech, tool, design });
  return { project, tool, blueprint, tech, design, assembled, phases };
}

/** Stage 4: the tool-optimized frontend prompt (full + phased) and a coverage report. */
export function generatePrompt(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(GeneratePromptInputSchema, raw);
  return logged(
    ctx,
    { stage: 'prompt', action: 'generate_prompt', projectId: input.projectId, input: raw },
    () => {
      const { project, tool, blueprint, assembled, phases } = promptContext(
        ctx,
        input.projectId,
        input.toolId,
      );
      const prompt: GeneratedPrompt = {
        projectId: project.id,
        toolId: tool.id,
        blueprintVersion: blueprint.version,
        markdown: assembled.markdown,
        coverage: assembled.coverage,
        phases: phases.phases,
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

/** Project files that keep the AI tool on track across later prompts (rules file, spec, phases). */
export function exportProjectFiles(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(GeneratePromptInputSchema, raw);
  return logged(
    ctx,
    { stage: 'prompt', action: 'export_project_files', projectId: input.projectId, input: raw },
    () => {
      const { project, tool, blueprint, tech, design, assembled, phases } = promptContext(
        ctx,
        input.projectId,
        input.toolId,
      );
      return {
        tool: { id: tool.id, name: tool.name },
        files: buildProjectFiles({
          project,
          blueprint,
          tech,
          tool,
          spec: assembled.markdown,
          phases: phases.markdown,
          design,
        }),
      };
    },
  );
}
