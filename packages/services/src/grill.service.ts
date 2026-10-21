import {
  applyPatch,
  bankFor,
  computeCoverage,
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
import type { ServiceContext } from './context';
import { answerValue, patchForAnswer } from './grill-resolve';
import { ensureRound } from './grill-round';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

const GRILL_STATES = ['confirmed', 'grilling', 'grilled'];

function grillState(ctx: ServiceContext, projectId: string) {
  const project = requireProject(ctx, projectId);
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

async function roundResult(ctx: ServiceContext, projectId: string, deeper = false) {
  const { project, answers, bank, blueprint } = grillState(ctx, projectId);
  if (deeper && project.status === 'grilled')
    ctx.repos.projects.setStatus(projectId, 'grilling', ctx.now());
  const round = await ensureRound(ctx, project, blueprint, answers, deeper);
  if (round.done && project.status !== 'grilled')
    ctx.repos.projects.setStatus(projectId, 'grilled', ctx.now());
  return { round, coverage: computeCoverage(bank, answers), answeredCount: answers.length };
}

/** Stage 2: the current round of questions (grill-me frontier). Same questions until they are answered. */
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

/** Stage 2: answer some or all questions of the round; returns the Blueprint diff and the next round. */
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
      grillState(ctx, input.projectId);
      const open = new Map(ctx.repos.grillQuestions.open(input.projectId).map((q) => [q.id, q]));
      const diff: BlueprintDiff = { added: [], updated: [], removed: [] };
      const saved: Answer[] = [];
      for (const a of input.answers) {
        const q = open.get(a.questionId);
        if (!q)
          throw new DomainError(
            'CONFLICT',
            `Question ${a.questionId} is not open — load the current round`,
          );
        const value = answerValue(q, a);
        const current = requireBlueprint(ctx, input.projectId);
        const patch = await patchForAnswer(ctx, q, value, a.skip, current);
        const answer: Answer = {
          id: ctx.ids.next('ans'),
          projectId: input.projectId,
          questionId: q.id,
          kind: q.kind,
          section: q.section,
          questionText: q.text,
          value,
          skipped: a.skip,
          createdAt: ctx.now(),
        };
        const { blueprint, diff: d } = applyPatch(current, patch, ctx.ids, answer.id);
        ctx.repos.transaction(() => {
          ctx.repos.answers.insert(answer);
          ctx.repos.blueprints.save(blueprint, answer.createdAt);
          ctx.repos.grillQuestions.close(q.id);
          ctx.repos.projects.setStatus(input.projectId, 'grilling', answer.createdAt);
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
        ...(await roundResult(ctx, input.projectId)),
      };
    },
  );
}

/** Stage 2: change a past answer. Items it created are replaced; dependent answers are flagged for review. */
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
      const { answers, blueprint: current } = grillState(ctx, input.projectId);
      const old = answers.find((a) => a.id === input.answerId);
      if (!old) throw new DomainError('NOT_FOUND', `Answer ${input.answerId} not found`);
      const q = ctx.repos.grillQuestions.get(old.questionId);
      if (!q) throw new DomainError('NOT_FOUND', 'Original question not found');
      const fresh = await patchForAnswer(ctx, q, input.value, input.skip, current);
      const { blueprint, diff } = applyPatch(
        current,
        { ...fresh, remove: itemsCreatedBy(current, old.id) },
        ctx.ids,
        old.id,
      );
      ctx.repos.transaction(() => {
        ctx.repos.answers.update(old.id, input.value, input.skip);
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
        blueprintVersion: blueprint.version,
        reviewQuestionIds: review,
        ...(await roundResult(ctx, input.projectId)),
      };
    },
  );
}
