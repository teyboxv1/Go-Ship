import {
  applyPatch,
  bankFor,
  computeCoverage,
  dependentsOf,
  DomainError,
  itemsCreatedBy,
  selectNextQuestion,
} from '@go-ship/core';
import {
  AnswerInputSchema,
  EditAnswerInputSchema,
  NextQuestionInputSchema,
  type Answer,
  type Blueprint,
  type Project,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { patchForAnswer, resolveQuestion, tailor } from './grill-resolve';
import { logged, parseInput, requireBlueprint, requireProject } from './shared';

const GRILL_STATES = ['confirmed', 'grilling'];

function grillState(ctx: ServiceContext, projectId: string) {
  const project = requireProject(ctx, projectId);
  if (!GRILL_STATES.includes(project.status)) {
    throw new DomainError(
      'INVALID_STATE',
      `Grill Up needs a confirmed Blueprint (project is "${project.status}")`,
    );
  }
  return {
    project,
    answers: ctx.repos.answers.list(projectId),
    bank: bankFor(ctx.content.questionBank, project.input),
    blueprint: requireBlueprint(ctx, projectId),
  };
}

const next = (
  ctx: ServiceContext,
  project: Project,
  answers: Answer[],
  bp: Blueprint,
  deeper = false,
) =>
  tailor(
    ctx,
    selectNextQuestion(ctx.content.questionBank, answers, project.input, bp, { deeper }),
    project,
    bp,
  );

/** Stage 2: next question (conflicts → assumptions → coverage → follow-ups), tailored to the project. */
export function grillNextQuestion(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(NextQuestionInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'grill-up',
      action: 'grill_next_question',
      projectId: input.projectId,
      input: raw,
      usesAi: true,
    },
    async () => {
      const { project, answers, bank, blueprint } = grillState(ctx, input.projectId);
      return {
        question: await next(ctx, project, answers, blueprint, input.deeper),
        coverage: computeCoverage(bank, answers),
        answeredCount: answers.length,
      };
    },
  );
}

/** Stage 2: record an answer verbatim, update the Blueprint, return the traceable diff and next question. */
export function grillAnswer(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(AnswerInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'grill-up',
      action: 'grill_answer',
      projectId: input.projectId,
      input: raw,
      usesAi: !input.skip,
    },
    async () => {
      const { project, answers, bank, blueprint: current } = grillState(ctx, input.projectId);
      if (answers.some((a) => a.questionId === input.questionId)) {
        throw new DomainError(
          'CONFLICT',
          `Question ${input.questionId} was already answered — use grill_edit_answer`,
        );
      }
      if (!input.skip && input.value.trim() === '') {
        throw new DomainError('VALIDATION', 'Answer is empty — provide a value or set skip: true');
      }
      const resolved = resolveQuestion(ctx, project, current, input.questionId);
      const answer: Answer = {
        id: ctx.ids.next('ans'),
        projectId: input.projectId,
        questionId: input.questionId,
        kind: resolved.question.kind,
        section: resolved.question.section,
        questionText: resolved.question.text,
        value: input.value,
        skipped: input.skip,
        createdAt: ctx.now(),
      };
      const patch = await patchForAnswer(ctx, resolved, input.value, input.skip, current);
      const { blueprint, diff } = applyPatch(current, patch, ctx.ids, answer.id);
      ctx.repos.transaction(() => {
        ctx.repos.answers.insert(answer);
        ctx.repos.blueprints.save(blueprint, answer.createdAt);
        ctx.repos.projects.setStatus(input.projectId, 'grilling', answer.createdAt);
      });
      const all = [...answers, answer];
      return {
        answer,
        diff,
        blueprintVersion: blueprint.version,
        coverage: computeCoverage(bank, all),
        nextQuestion: await next(ctx, project, all, blueprint),
      };
    },
  );
}

/** Stage 2: change a past answer. Items it created are replaced; dependent questions are flagged for review. */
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
      const { project, answers, bank, blueprint: current } = grillState(ctx, input.projectId);
      const old = answers.find((a) => a.id === input.answerId);
      if (!old) throw new DomainError('NOT_FOUND', `Answer ${input.answerId} not found`);
      if (!input.skip && input.value.trim() === '')
        throw new DomainError('VALIDATION', 'Answer is empty');
      const resolved = resolveQuestion(ctx, project, current, old.questionId);
      const fresh = await patchForAnswer(ctx, resolved, input.value, input.skip, current);
      const patch = { ...fresh, remove: itemsCreatedBy(current, old.id) };
      const { blueprint, diff } = applyPatch(current, patch, ctx.ids, old.id);
      const at = ctx.now();
      ctx.repos.transaction(() => {
        ctx.repos.answers.update(old.id, input.value, input.skip);
        ctx.repos.blueprints.save(blueprint, at);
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
        coverage: computeCoverage(bank, all),
        reviewQuestionIds: review,
        nextQuestion: await next(ctx, project, all, blueprint),
      };
    },
  );
}
