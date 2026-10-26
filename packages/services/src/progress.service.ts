import { projectSteps } from '@go-ship/core';
import { MarkPhaseInputSchema, ProjectIdInputSchema, type ProjectProgress } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput, requireProject } from './shared';

/** The saved prompt counts only while the project is at the prompt stage (a later change resets it). */
function savedPrompt(ctx: ServiceContext, projectId: string) {
  const project = requireProject(ctx, projectId);
  return project.status === 'prompt-ready' ? ctx.repos.prompts.latest(projectId) : null;
}

function progressOf(ctx: ServiceContext, projectId: string): ProjectProgress {
  const project = requireProject(ctx, projectId);
  const prompt = savedPrompt(ctx, projectId);
  const total = prompt?.phases.length ?? 0;
  const done = [
    ...new Set([
      ...ctx.repos.phaseMarks.list(projectId),
      ...ctx.repos.buildChecks.passedPhases(projectId),
    ]),
  ]
    .filter((n) => n <= total)
    .sort((a, b) => a - b);
  const answers = ctx.repos.answers.list(projectId).filter((a) => !a.skipped).length;
  const designChosen = !!ctx.repos.designs.get(projectId)?.confirmed;
  const { steps, next } = projectSteps({
    status: project.status,
    answers,
    techConfirmed: !!ctx.repos.tech.get(projectId)?.confirmed,
    designChosen,
    promptReady: !!prompt,
    totalPhases: total,
    donePhases: done,
  });
  const toolId = ctx.repos.tech.get(projectId)?.confirmed ? project.targetTool : null;
  return {
    projectId,
    projectName: project.input.name,
    toolName: ctx.content.toolProfiles.find((t) => t.id === toolId)?.name ?? null,
    steps,
    next,
    answers,
    designChosen,
    phases: { total, done },
  };
}

/** Project home / step bar: the status of every step and where to go next. */
export function projectProgress(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return { progress: progressOf(ctx, projectId) };
}

/** The last generated prompt (no AI call), or null when none matches the current plan. */
export function latestPrompt(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  return { prompt: savedPrompt(ctx, projectId) };
}

/** The user ticks a build phase as done (or unticks it) on the prompt screen. */
export function markPhase(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(MarkPhaseInputSchema, raw);
  return logged(
    ctx,
    { stage: 'prompt', action: 'mark_phase', projectId: input.projectId, input: raw },
    () => {
      requireProject(ctx, input.projectId);
      ctx.repos.phaseMarks.set(input.projectId, input.phase, input.done, ctx.now());
      return { progress: progressOf(ctx, input.projectId) };
    },
  );
}
