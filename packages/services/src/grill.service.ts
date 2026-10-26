import {
  bankFor,
  computeCoverage,
  estimateTotalQuestions,
  dependentsOf,
  DomainError,
  itemsCreatedBy,
} from '@go-ship/core';
import {
  AnswerRoundInputSchema,
  EditAnswerInputSchema,
  NextQuestionInputSchema,
  type Answer,
  type BlueprintDiff,
} from '@go-ship/schemas';
import { applyAnswer } from './answer-apply';
import { FINISHED_STATES, finishedRound } from './grill-finished';
import type { ServiceContext } from './context';
import { answerValue } from './grill-resolve';
import { ensureRound } from './grill-round';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

/** Grill Up is open from "Refine my idea" until the project moves past Tech Stack (BR-01). */
const GRILL_STATES = ['confirmed', 'grilling', 'grilled', 'tech-stack'];

function grillState(ctx: ServiceContext, projectId: string) {
  const project = requireProject(ctx, projectId);
  if (FINISHED_STATES.includes(project.status)) {
    throw new DomainError(
      'INVALID_STATE',
      'Grill Up is finished for this project. To change answers, reopen the Tech Stack step first.',
    );
  }
  if (!GRILL_STATES.includes(project.status)) {
    throw new DomainError('INVALID_STATE', 'Grill Up starts when you choose "Refine my idea"');
  }
  return {
    project,
    answers: ctx.repos.answers.list(projectId),
    bank: bankFor(ctx.content.questionBank, project.input),
    blueprint: requireBlueprint(ctx, projectId),
  };
}

/** Current question + topic coverage + readiness. Marks the core ready (status "grilled") when it is. */
export async function roundResult(ctx: ServiceContext, projectId: string, deeper = false) {
  const project = requireProject(ctx, projectId);
  if (FINISHED_STATES.includes(project.status)) return finishedRound(ctx, projectId);
  const { answers, bank, blueprint } = grillState(ctx, projectId);
  const round = await ensureRound(ctx, project, blueprint, answers, deeper);
  const status = round.readiness.ready ? 'grilled' : 'grilling';
  if (project.status !== 'tech-stack' && project.status !== status)
    ctx.repos.projects.setStatus(projectId, status, ctx.now());
  return {
    round,
    coverage: computeCoverage(bank, answers),
    answeredCount: answers.length,
    /** "Question 3 of about 10" (rough, for the progress label). */
    estimatedTotal: estimateTotalQuestions(round.topics, answers.length, round.done),
    locked: false,
  };
}

/** Stage 2: the current question (one at a time). Same question until it is answered. */
export function grillCurrentRound(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(NextQuestionInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'grill-up',
      action: 'grill_round',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    () => roundResult(ctx, input.projectId, input.deeper),
  );
}

/** Stage 2: answer the open question(s); returns the Blueprint diff and the next question. */
export function grillAnswerRound(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(AnswerRoundInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'grill-up',
      action: 'grill_answer_round',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const { project } = grillState(ctx, input.projectId);
      const open = new Map(ctx.repos.grillQuestions.open(input.projectId).map((q) => [q.id, q]));
      const diff: BlueprintDiff = { added: [], updated: [], removed: [] };
      const saved: Answer[] = [];
      for (const a of input.answers) {
        const q = open.get(a.questionId);
        if (!q)
          throw new DomainError(
            'CONFLICT',
            `Question ${a.questionId} is not open — load the current question`,
          );
        const value = answerValue(q, a);
        const answer: Answer = {
          id: ctx.ids.next('ans'),
          projectId: input.projectId,
          questionId: q.id,
          kind: q.kind,
          section: q.section,
          topic: q.topic ?? null,
          questionText: q.text,
          value,
          skipped: a.skip,
          createdAt: ctx.now(),
        };
        const current = requireBlueprint(ctx, input.projectId);
        const { blueprint, diff: d } = await applyAnswer(
          ctx,
          project,
          q,
          value,
          a.skip,
          current,
          answer.id,
        );
        ctx.repos.transaction(() => {
          ctx.repos.answers.insert(answer);
          if (blueprint.version !== requireBlueprint(ctx, input.projectId).version)
            ctx.repos.blueprints.save(blueprint, answer.createdAt);
          ctx.repos.grillQuestions.close(input.projectId, q.id);
        });
        diff.added.push(...d.added);
        diff.updated.push(...d.updated);
        diff.removed.push(...d.removed);
        saved.push(answer);
      }
      return {
        answers: saved,
        diff,
        blueprintVersion: requireBlueprint(ctx, input.projectId).version,
        ...(await roundResult(ctx, input.projectId, input.deeper)),
      };
    },
  );
}

/** Stage 2: change a past answer (FR-14). Items it created are replaced; dependents are flagged. */
export function grillEditAnswer(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(EditAnswerInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'grill-up',
      action: 'grill_edit_answer',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const { project, answers, blueprint: current } = grillState(ctx, input.projectId);
      const old = answers.find((a) => a.id === input.answerId);
      if (!old) throw new DomainError('NOT_FOUND', `Answer ${input.answerId} not found`);
      const q = ctx.repos.grillQuestions.get(input.projectId, old.questionId);
      if (!q) throw new DomainError('NOT_FOUND', 'Original question not found');
      const { blueprint, diff } = await applyAnswer(
        ctx,
        project,
        q,
        input.value,
        input.skip,
        current,
        old.id,
        itemsCreatedBy(current, old.id),
      );
      ctx.repos.transaction(() => {
        ctx.repos.answers.update(old.id, input.value, input.skip);
        if (blueprint.version !== requireBlueprint(ctx, input.projectId).version)
          ctx.repos.blueprints.save(blueprint, ctx.now());
      });
      const updated = { ...old, value: input.value, skipped: input.skip };
      const all = answers.map((a) => (a.id === old.id ? updated : a));
      const review = dependentsOf(ctx.content.questionBank, old.questionId).filter((id) =>
        all.some((a) => a.questionId === id),
      );
      return {
        answer: updated,
        diff,
        blueprintVersion: requireBlueprint(ctx, input.projectId).version,
        reviewQuestionIds: review,
        ...(await roundResult(ctx, input.projectId, input.deeper)),
      };
    },
  );
}
