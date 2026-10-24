import type { Answer, Blueprint, GrillContext, Question, QuestionTemplate } from '@go-ship/schemas';
import { computeCoverage } from './coverage';
import {
  challengeQuestion,
  confirmQuestion,
  followupQuestion,
  pendingChallenges,
  pendingConfirmations,
  pendingFollowups,
} from './review-questions';

export const QUESTION_BUDGET = 25;

/** The question-bank type a project type maps to (Website → landing page set; Web Application → web app set). */
const BANK_TYPE: Partial<Record<GrillContext['projectType'], GrillContext['projectType']>> = {
  website: 'landing-page',
  'web-application': 'web-app',
  other: 'web-app',
  'not-sure': 'web-app',
};

/** Questions applicable to this project type and user (technical ones are hidden from non-technical users). */
export const bankFor = (bank: QuestionTemplate[], ctx: GrillContext) => {
  const type = BANK_TYPE[ctx.projectType] ?? ctx.projectType;
  return bank.filter(
    (q) => q.projectTypes.includes(type) && !(q.technical && ctx.expertise === 'non-technical'),
  );
};

/** Renders a bank question. If the Blueprint already covers it, the question becomes a quick confirmation. */
export function renderQuestion(t: QuestionTemplate, ctx: GrillContext, bp?: Blueprint): Question {
  const base: Question = {
    id: t.id,
    kind: 'bank',
    title: t.title,
    section: t.section,
    prefilled: false,
    text: t.text[ctx.expertise] ?? t.text.default,
    whyAsking: t.whyAsking,
    answerType: t.answerType,
    options: t.options,
    recommended: t.recommended,
    ...(t.topic ? { topic: t.topic } : {}),
  };
  if (!bp || !t.knownFrom) return base;
  const known = bp[t.knownFrom.section].filter((i) => i.status === 'confirmed');
  if (known.length < t.knownFrom.min) return base;
  return {
    ...base,
    prefilled: true,
    text: `${base.text} (Already in your Blueprint — confirm or adjust.)`,
    recommended: {
      value: known.map((i) => i.text).join('; '),
      reason: 'Taken from your confirmed Blueprint.',
    },
  };
}

export interface SelectOptions {
  /** Keep asking after coverage is sufficient. */
  deeper?: boolean;
}

/**
 * Order: unresolved conflicts → unconfirmed AI assumptions → bank questions
 * (unanswered, dependencies met, section not yet sufficient, highest priority first)
 * → follow-ups for open questions from the idea. Returns null when all are done (unless deeper) or the budget is spent.
 */
export function selectNextQuestion(
  bank: QuestionTemplate[],
  answers: Answer[],
  ctx: GrillContext,
  bp: Blueprint,
  opts: SelectOptions = {},
): Question | null {
  const challenge = pendingChallenges(bp)[0];
  if (challenge) return challengeQuestion(challenge);
  const confirm = pendingConfirmations(bp)[0];
  if (confirm) return confirmQuestion(confirm);

  const relevant = bankFor(bank, ctx);
  const bankAnswers = answers.filter((a) => a.kind === 'bank' || a.kind === 'ai');
  const followup = () => {
    const f = pendingFollowups(bp, new Set(answers.map((a) => a.questionId)))[0];
    return f ? followupQuestion(f) : null;
  };
  if (bankAnswers.length >= QUESTION_BUDGET) return followup();
  const coverage = computeCoverage(relevant, answers);
  if (coverage.done && !opts.deeper) return followup();

  const answered = new Set(bankAnswers.map((a) => a.questionId));
  const next = relevant
    .filter((q) => !answered.has(q.id))
    .filter((q) => q.dependsOn.every((d) => answered.has(d)))
    .filter((q) => opts.deeper || !coverage.sections[q.section]?.sufficient)
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0];
  return next ? renderQuestion(next, ctx, bp) : followup();
}

/** Bank questions that depend on the given one (need review when it changes). */
export const dependentsOf = (bank: QuestionTemplate[], questionId: string) =>
  bank.filter((q) => q.dependsOn.includes(questionId)).map((q) => q.id);
