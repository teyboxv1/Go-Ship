import type { Answer, GrillContext, Question, QuestionTemplate } from '@go-ship/schemas';
import { computeCoverage } from './coverage';

export const QUESTION_BUDGET = 25;

/** Questions applicable to this project type. */
export const bankFor = (bank: QuestionTemplate[], ctx: GrillContext) =>
  bank.filter(
    (q) =>
      q.projectTypes.includes(ctx.projectType) ||
      ((ctx.projectType === 'other' || ctx.projectType === 'not-sure') &&
        q.projectTypes.includes('web-app')),
  );

export function renderQuestion(t: QuestionTemplate, ctx: GrillContext): Question {
  return {
    id: t.id,
    section: t.section,
    text: t.text[ctx.expertise] ?? t.text.default,
    whyAsking: t.whyAsking,
    answerType: t.answerType,
    options: t.options,
    recommended: t.recommended,
  };
}

/**
 * Picks the next question: unanswered, dependencies answered, section not yet sufficient,
 * highest priority first. Returns null when coverage is done or the budget is spent.
 */
export function selectNextQuestion(
  bank: QuestionTemplate[],
  answers: Answer[],
  ctx: GrillContext,
): Question | null {
  const relevant = bankFor(bank, ctx);
  if (answers.length >= QUESTION_BUDGET) return null;
  const coverage = computeCoverage(relevant, answers);
  if (coverage.done) return null;

  const answered = new Set(answers.map((a) => a.questionId));
  const candidates = relevant
    .filter((q) => !answered.has(q.id))
    .filter((q) => q.dependsOn.every((d) => answered.has(d)))
    .filter((q) => !coverage.sections[q.section]?.sufficient)
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));

  const next = candidates[0];
  return next ? renderQuestion(next, ctx) : null;
}
