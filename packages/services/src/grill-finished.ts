import { assessReadiness, bankFor, computeCoverage, computeTopics } from '@go-ship/core';
import type { ServiceContext } from './context';
import { requireBlueprint, requireProject } from './shared';

/** After the stack is confirmed Grill Up can still be read (answers + Blueprint), not changed. */
export const FINISHED_STATES = ['tool-selected', 'prompt-ready'];

/** Read-only view of a finished Grill Up: no question, no AI call, status unchanged. */
export function finishedRound(ctx: ServiceContext, projectId: string) {
  const project = requireProject(ctx, projectId);
  const blueprint = requireBlueprint(ctx, projectId);
  const answers = ctx.repos.answers.list(projectId);
  const topics = computeTopics(blueprint);
  return {
    round: {
      number: ctx.repos.grillQuestions.lastRound(projectId),
      questions: [],
      done: true,
      understanding: blueprint.summary,
      phase: 'ready' as const,
      topics,
      readiness: assessReadiness(blueprint, topics),
    },
    coverage: computeCoverage(bankFor(ctx.content.questionBank, project.input), answers),
    answeredCount: answers.length,
    estimatedTotal: answers.length,
    locked: true,
  };
}
