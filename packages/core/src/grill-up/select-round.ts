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
import { bankFor, QUESTION_BUDGET, renderQuestion } from './select-next';

/** One primary question at a time (FR-03). */
export const ROUND_SIZE = 1;

/**
 * grill-me round: the frontier of questions answerable now.
 * 1) unresolved conflicts, 2) AI guesses to confirm — each as their own round, first;
 * 3) bank questions whose prerequisites were settled in earlier rounds, only for sections still thin;
 * 4) follow-ups for open questions from the idea. Empty = interview done.
 */
export function selectRound(
  bank: QuestionTemplate[],
  answers: Answer[],
  ctx: GrillContext,
  bp: Blueprint,
  size = ROUND_SIZE,
  deeper = false,
): Question[] {
  const review = [
    ...pendingChallenges(bp).map(challengeQuestion),
    ...pendingConfirmations(bp).map(confirmQuestion),
  ];
  if (review.length) return review.slice(0, size);

  const relevant = bankFor(bank, ctx);
  const interview = answers.filter((a) => a.kind === 'bank' || a.kind === 'ai');
  const coverage = computeCoverage(relevant, answers);
  const answered = new Set(answers.map((a) => a.questionId));
  const room = deeper ? size : Math.max(0, QUESTION_BUDGET - interview.length);
  const need = new Map(
    Object.entries(coverage.sections).map(([k, s]) => [k, Math.max(0, s.required - s.answered)]),
  );

  const round: Question[] = [];
  const candidates = relevant
    .filter((q) => !answered.has(q.id) && q.dependsOn.every((d) => answered.has(d)))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  for (const q of candidates) {
    if (round.length >= Math.min(size, room)) break;
    const left = need.get(q.section) ?? 0;
    if (left <= 0 && !deeper) continue;
    need.set(q.section, left - 1);
    round.push(renderQuestion(q, ctx, bp));
  }
  if (round.length) return round;
  return pendingFollowups(bp, answered).slice(0, size).map(followupQuestion);
}
