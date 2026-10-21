import {
  applyPatch,
  bankFor,
  computeCoverage,
  DomainError,
  renderQuestion,
  selectNextQuestion,
} from '@go-ship/core';
import {
  AnswerInputSchema,
  ProjectIdInputSchema,
  type Answer,
  type BlueprintPatch,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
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
  const answers = ctx.repos.answers.list(projectId);
  const bank = bankFor(ctx.content.questionBank, project.input);
  return { project, answers, bank };
}

/** Stage 2: next question with a recommended answer, or null when coverage is sufficient. */
export function grillNextQuestion(ctx: ServiceContext, raw: unknown) {
  const { projectId } = parseInput(ProjectIdInputSchema, raw);
  const { project, answers, bank } = grillState(ctx, projectId);
  return {
    question: selectNextQuestion(ctx.content.questionBank, answers, project.input),
    coverage: computeCoverage(bank, answers),
    answeredCount: answers.length,
  };
}

/** Stage 2: record an answer verbatim, update the Blueprint, return the traceable diff. */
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
      const { project, answers, bank } = grillState(ctx, input.projectId);
      const template = bank.find((q) => q.id === input.questionId);
      if (!template)
        throw new DomainError(
          'NOT_FOUND',
          `Question ${input.questionId} does not apply to this project`,
        );
      if (answers.some((a) => a.questionId === input.questionId)) {
        throw new DomainError('CONFLICT', `Question ${input.questionId} was already answered`);
      }
      if (!input.skip && input.value.trim() === '') {
        throw new DomainError('VALIDATION', 'Answer is empty — provide a value or set skip: true');
      }
      const question = renderQuestion(template, project.input);
      const answer: Answer = {
        id: ctx.ids.next('ans'),
        projectId: input.projectId,
        questionId: template.id,
        section: template.section,
        questionText: question.text,
        value: input.value,
        skipped: input.skip,
        createdAt: ctx.now(),
      };

      const current = requireBlueprint(ctx, input.projectId);
      let patch: BlueprintPatch;
      if (input.skip) {
        patch = {
          add: [{ section: 'openQuestions', item: { text: question.text, source: 'inferred' } }],
          update: [],
          remove: [],
        };
      } else {
        const interpreted = await ctx.ai.interpretAnswer({
          section: template.section,
          question: question.text,
          answer: input.value,
          blueprint: current,
        });
        patch = { add: interpreted.add, update: [], remove: [] };
      }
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
        nextQuestion: selectNextQuestion(ctx.content.questionBank, all, project.input),
      };
    },
  );
}
