import {
  assemblePrompt,
  buildPhases,
  pickArchitecture,
  fitPromptToTool,
  buildProjectFiles,
  findSpecConflicts,
  openDecisions,
  pageText,
  requirementText,
  specGaps,
} from '@go-ship/core';
import { loadSpecContext } from './spec-context';
import { type Blueprint, type BuildSpecContent, type GeneratedPrompt } from '@go-ship/schemas';
import type { BuildDecision } from '@go-ship/core';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { currentDesign } from './design.service';
import { logged, parseInput } from './shared';

export { buildDecisions } from './spec-context';

export const GeneratePromptInputSchema = z.object({
  projectId: z.string().min(1),
  /** Overrides the project's selected tool. */
  toolId: z.string().optional(),
});

/** Everything a prompt needs; a Technical Blueprint, when present, must be confirmed first (BR-12). */
async function promptContext(ctx: ServiceContext, projectId: string, toolId?: string) {
  const { project, tool, tech, blueprint, decisions, spec } = await loadSpecContext(
    ctx,
    projectId,
    toolId,
  );
  const design = { system: currentDesign(ctx, projectId), data: ctx.content.design };
  const architecture = pickArchitecture(ctx.content.architectures, tool, tech);
  const gaps = specGaps(
    spec,
    blueprint.coreFeatures
      .filter((f) => f.status === 'confirmed')
      .map((f) => requirementText(f.text)),
    blueprint.pages
      .filter((p) => p.status === 'confirmed')
      .map((p) => pageText(p.text).replace(/\*\*/g, '').split(/[—:(]/)[0]!.trim()),
  );
  const assembled = assemblePrompt({
    project,
    blueprint,
    decisions,
    spec,
    tool,
    sectionTitles: ctx.content.sectionTitles,
    tech,
    design,
    architecture,
    responsive: ctx.content.responsive,
  });
  const built = buildPhases({
    project,
    blueprint,
    tech,
    tool,
    design,
    decisions,
    spec,
    architecture,
    responsive: ctx.content.responsive,
  });
  const fit = fitPromptToTool(assembled.markdown, built.phases, tool);
  const phases = { phases: fit.phases, markdown: built.markdown };
  return {
    project,
    tool,
    blueprint,
    tech,
    design,
    architecture,
    assembled,
    phases,
    spec,
    gaps,
    fit,
    decisions,
  };
}

/** Clashes Go Ship fixed and questions still open, told to the user before they build. */
function decisionWarnings(
  blueprint: Blueprint,
  spec: BuildSpecContent | null,
  decisions: BuildDecision[],
): string[] {
  return [
    ...findSpecConflicts(blueprint, spec, decisions).map(
      (c) =>
        `Conflict fixed — ${c.topic}: the spec disagreed with your Blueprint (“${c.blueprint}”), so the prompt follows your Blueprint. Edit the Blueprint if that is wrong.`,
    ),
    ...openDecisions(blueprint, decisions).map(
      (q) => `Not decided yet: ${q} — answer it in Grill Up and create the prompts again.`,
    ),
  ];
}

/** Stage 4: the tool-optimized frontend prompt (full + phased) and a coverage report. */
export function generatePrompt(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(GeneratePromptInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'prompt',
      action: 'generate_prompt',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const { project, tool, blueprint, assembled, phases, gaps, fit, spec, decisions } =
        await promptContext(ctx, input.projectId, input.toolId);
      const prompt: GeneratedPrompt = {
        projectId: project.id,
        toolId: tool.id,
        blueprintVersion: blueprint.version,
        markdown: fit.markdown,
        coverage: assembled.coverage,
        phases: phases.phases,
        specGaps: gaps,
        recommended: fit.recommended,
        warnings: [...fit.warnings, ...decisionWarnings(blueprint, spec, decisions)],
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
    {
      stage: 'prompt',
      action: 'export_project_files',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const { project, tool, blueprint, tech, design, architecture, assembled, phases, spec } =
        await promptContext(ctx, input.projectId, input.toolId);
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
          architecture,
          buildSpec: spec,
          responsive: ctx.content.responsive,
        }),
      };
    },
  );
}
