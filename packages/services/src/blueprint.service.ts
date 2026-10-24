import {
  applyPatch,
  blueprintFromExtraction,
  computeCompleteness,
  computeCoverage,
  bankFor,
  pendingInferred,
  DomainError,
  computeTopics,
  assessReadiness,
} from '@go-ship/core';
import { BlueprintPatchSchema, ExtractionSchema, ProjectIdInputSchema } from '@go-ship/schemas';
import { z } from 'zod';
import type { ServiceContext } from './context';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

/** Stage 1.3: AI Understanding — raw idea → validated Blueprint (new version). */
export function extractBlueprint(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return logged(
    ctx,
    { stage: 'input', action: 'extract_blueprint', projectId, input: raw, usesAi: true },
    async () => {
      const project = requireProject(ctx, projectId);
      const i = project.input;
      const extraction = ExtractionSchema.parse(
        await ctx.ai.extractBlueprint({
          name: i.name,
          ideaText: ctx.repos.projects.getRawIdea(projectId)!,
          projectType: i.projectType,
          expertise: i.expertise,
          ...(i.existingProject.hasExisting
            ? { existing: i.existingProject.description ?? 'Yes (no description)' }
            : {}),
          urls: i.referenceUrls,
          ...(i.inspirationNotes ? { inspiration: i.inspirationNotes } : {}),
        }),
      );
      const prev = ctx.repos.blueprints.latest(projectId);
      const blueprint = {
        ...blueprintFromExtraction(projectId, extraction, ctx.ids),
        version: (prev?.version ?? 0) + 1,
      };
      const at = ctx.now();
      ctx.repos.transaction(() => {
        ctx.repos.blueprints.save(blueprint, at);
        ctx.repos.projects.setStatus(projectId, 'extracted', at);
      });
      return {
        blueprint,
        completeness: computeCompleteness(blueprint),
        pendingInferred: pendingInferred(blueprint),
      };
    },
  );
}

export const ConfirmInputSchema = z.object({
  projectId: z.string().min(1),
  patch: BlueprintPatchSchema.default({ add: [], update: [], remove: [] }),
  /** true = user is done reviewing; project moves on to Grill Up. */
  finalize: z.boolean().default(false),
});

/** Stage 1.4: user edits / confirms / rejects what the AI understood. */
export function confirmBlueprint(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(ConfirmInputSchema, raw);
  return logged(
    ctx,
    { stage: 'input', action: 'confirm_blueprint', projectId: input.projectId, input: raw },
    () => {
      const project = requireProject(ctx, input.projectId);
      if (!['extracted', 'confirmed'].includes(project.status)) {
        throw new DomainError(
          'INVALID_STATE',
          `Cannot confirm a Blueprint while project is "${project.status}"`,
        );
      }
      const { blueprint, diff } = applyPatch(
        requireBlueprint(ctx, input.projectId),
        input.patch,
        ctx.ids,
      );
      const at = ctx.now();
      ctx.repos.transaction(() => {
        ctx.repos.blueprints.save(blueprint, at);
        if (input.finalize) ctx.repos.projects.setStatus(input.projectId, 'confirmed', at);
      });
      const pending = pendingInferred(blueprint);
      return {
        blueprint,
        diff,
        completeness: computeCompleteness(blueprint),
        pendingInferred: pending,
        warnings:
          input.finalize && pending.length
            ? [
                `${pending.length} AI assumption(s) still unconfirmed — Grill Up will treat them as open.`,
              ]
            : [],
      };
    },
  );
}

export function getBlueprint(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  const project = requireProject(ctx, projectId);
  const blueprint = requireBlueprint(ctx, projectId);
  const answers = ctx.repos.answers.list(projectId);
  const bank = bankFor(ctx.content.questionBank, project.input);
  return {
    project,
    blueprint,
    completeness: computeCompleteness(blueprint),
    coverage: computeCoverage(bank, answers),
    topics: computeTopics(blueprint),
    readiness: assessReadiness(blueprint),
    answers,
    versions: ctx.repos.blueprints.versions(projectId),
  };
}
