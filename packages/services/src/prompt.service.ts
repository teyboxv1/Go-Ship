import {
  assemblePrompt,
  buildPhases,
  pickArchitecture,
  fitPromptToTool,
  buildProjectFiles,
  DomainError,
  pageText,
  requirementText,
  specGaps,
} from '@go-ship/core';
import { ensureBuildSpec } from './build-spec.service';
import { CoverageSectionSchema, type GeneratedPrompt } from '@go-ship/schemas';
import type { BuildDecision } from '@go-ship/core';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { currentDesign } from './design.service';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

export const GeneratePromptInputSchema = z.object({
  projectId: z.string().min(1),
  /** Overrides the project's selected tool. */
  toolId: z.string().optional(),
});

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

/** Everything a prompt needs; a Technical Blueprint, when present, must be confirmed first (BR-12). */
async function promptContext(ctx: ServiceContext, projectId: string, toolId?: string) {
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
  const decisions = buildDecisions(ctx, projectId);
  const architecture = pickArchitecture(ctx.content.architectures, tool, tech);
  // Step B: data model, roles, screens and rules (AI, cached per Blueprint + decisions).
  const spec = await ensureBuildSpec(ctx, project, blueprint, decisions, tool, tech);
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
  };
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
      const { project, tool, blueprint, assembled, phases, gaps, fit } = await promptContext(
        ctx,
        input.projectId,
        input.toolId,
      );
      const prompt: GeneratedPrompt = {
        projectId: project.id,
        toolId: tool.id,
        blueprintVersion: blueprint.version,
        markdown: fit.markdown,
        coverage: assembled.coverage,
        phases: phases.phases,
        specGaps: gaps,
        recommended: fit.recommended,
        warnings: fit.warnings,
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
