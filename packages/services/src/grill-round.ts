import {
  bankFor,
  challengeQuestion,
  computeCoverage,
  confirmQuestion,
  pendingChallenges,
  pendingConfirmations,
  QUESTION_BUDGET,
  ROUND_SIZE,
  selectRound,
} from '@go-ship/core';
import type { StoredQuestion } from '@go-ship/db';
import type { Answer, Blueprint, Project, Question } from '@go-ship/schemas';
import type { ServiceContext } from './context';

export interface Round {
  number: number;
  questions: StoredQuestion[];
  done: boolean;
  understanding: string;
}

const conversationText = (ctx: ServiceContext, projectId: string) => {
  const user = ctx.repos.messages
    .list(projectId)
    .filter((m) => m.role === 'user')
    .map((m, i) => `[${i + 1}] ${m.text}`);
  const refs = ctx.repos.references
    .list(projectId)
    .filter((r) => r.status === 'ok')
    .map((r) => `Reference: ${r.title ?? r.url} — ${r.excerpt ?? ''}`);
  return [...user, ...refs].join('\n');
};

/** AI interviewer (grill-me). Returns null when the AI is unavailable so the bank can take over. */
async function aiRound(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  answers: Answer[],
  number: number,
) {
  if (!ctx.ai.canInterview) return null;
  const coverage = computeCoverage(bankFor(ctx.content.questionBank, project.input), answers);
  try {
    const out = await ctx.ai.grillRound({
      language: project.language,
      expertise: project.input.expertise,
      projectType: project.input.projectType,
      blueprint: bp,
      conversation: conversationText(ctx, project.id),
      history: answers.map((a) => ({
        question: a.questionText,
        answer: a.skipped ? '(skipped — not sure)' : a.value,
      })),
      thinSections: Object.entries(coverage.sections)
        .filter(([, s]) => !s.sufficient)
        .map(([k]) => k),
      round: number,
      maxQuestions: ROUND_SIZE,
    });
    const questions = out.questions.slice(0, ROUND_SIZE).map((q): StoredQuestion => ({
      ...q,
      id: ctx.ids.next('q'),
      kind: 'ai',
      prefilled: false,
      round: number,
    }));
    return { questions, understanding: out.understanding };
  } catch {
    return null; // fall back to the question bank rather than blocking the interview
  }
}

const toStored = (q: Question, number: number, mapsTo: string | null): StoredQuestion => ({
  ...q,
  mapsTo,
  round: number,
});

/**
 * The current round: open questions if any (stable across refreshes), else a new frontier.
 * Conflicts and AI guesses are always resolved first; then the AI interviewer (or the bank offline).
 */
export async function ensureRound(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  answers: Answer[],
  deeper = false,
): Promise<Round> {
  const open = ctx.repos.grillQuestions.open(project.id);
  const lastRound = ctx.repos.grillQuestions.lastRound(project.id);
  if (open.length) return { number: lastRound, questions: open, done: false, understanding: '' };

  const number = lastRound + 1;
  const review = [
    ...pendingChallenges(bp).map(challengeQuestion),
    ...pendingConfirmations(bp).map(confirmQuestion),
  ];
  let questions: StoredQuestion[] = review
    .slice(0, ROUND_SIZE)
    .map((q) => toStored(q, number, null));
  let understanding = bp.summary;

  const interviewCount = answers.filter((a) => a.kind === 'bank' || a.kind === 'ai').length;
  if (!questions.length && (interviewCount < QUESTION_BUDGET || deeper)) {
    const ai = await aiRound(ctx, project, bp, answers, number);
    if (ai) {
      questions = ai.questions;
      understanding = ai.understanding || understanding;
    } else {
      const bank = ctx.content.questionBank;
      questions = selectRound(bank, answers, project.input, bp, ROUND_SIZE, deeper).map((q) =>
        toStored(q, number, bank.find((t) => t.id === q.id)?.mapsTo ?? null),
      );
    }
  }
  if (questions.length) ctx.repos.grillQuestions.insertRound(project.id, questions, ctx.now());
  return {
    number: questions.length ? number : lastRound,
    questions,
    done: questions.length === 0,
    understanding,
  };
}
