import {
  askedSuggestionIds,
  assessReadiness,
  challengeQuestion,
  computeTopics,
  confirmSetQuestion,
  followupQuestion,
  hasJourney,
  needsStructure,
  pendingChallenges,
  pendingConfirmSet,
  pendingFollowups,
  QUESTION_BUDGET,
  ROUND_SIZE,
  selectRound,
  selectTopicQuestion,
  structureQuestion,
  uncoveredTopics,
} from '@go-ship/core';
import type { StoredQuestion } from '@go-ship/db';
import type {
  Answer,
  Blueprint,
  GrillPhase,
  Project,
  Question,
  Readiness,
  TopicMap,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { aiQuestion } from './grill-ai';
import { refreshStructure } from './structure-refresh';

export interface Round {
  number: number;
  questions: StoredQuestion[];
  done: boolean;
  understanding: string;
  phase: GrillPhase;
  topics: TopicMap;
  readiness: Readiness;
}

const toStored = (q: Question, number: number, mapsTo: string | null): StoredQuestion => ({
  ...q,
  mapsTo,
  round: number,
});

/** Critical discovery: the next question for the first uncovered topic (AI first, bank offline). */
async function criticalQuestion(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  answers: Answer[],
  number: number,
  topics: TopicMap,
): Promise<{ q: StoredQuestion | null; understanding: string }> {
  const ai = await aiQuestion(ctx, project, bp, answers, number, 'critical', topics);
  if (ai?.question) return { q: ai.question, understanding: ai.understanding };
  const bank = ctx.content.questionBank;
  const b = selectTopicQuestion(bank, answers, project.input, bp, topics);
  return {
    q: b ? toStored(b, number, bank.find((t) => t.id === b.id)?.mapsTo ?? null) : null,
    understanding: ai?.understanding ?? '',
  };
}

/** Optional advanced discovery (FR-13): highest-impact remaining gap. */
async function advancedQuestion(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  answers: Answer[],
  number: number,
  topics: TopicMap,
): Promise<StoredQuestion | null> {
  const ai = await aiQuestion(ctx, project, bp, answers, number, 'advanced', topics);
  if (ai) return ai.question;
  // Journeys are generated and edited in the Blueprint, never described from scratch (FR-08, BR-08).
  const bank = ctx.content.questionBank.filter((t) => !t.topic && t.mapsTo !== 'userFlows');
  const [b] = selectRound(bank, answers, project.input, bp, ROUND_SIZE, true);
  return b ? toStored(b, number, bank.find((t) => t.id === b.id)?.mapsTo ?? null) : null;
}

/**
 * The current question (one at a time — FR-03). Open questions stay stable across refreshes.
 * Order: conflicts → AI suggestions to keep → critical topics → structure confirmation →
 * open questions from the idea → readiness (generate a journey if missing) → advanced discovery only when the user asked for it.
 */
export async function ensureRound(
  ctx: ServiceContext,
  project: Project,
  initial: Blueprint,
  answers: Answer[],
  deeper = false,
): Promise<Round> {
  let bp = initial;
  if (needsStructure(bp)) bp = (await refreshStructure(ctx, project, bp)).blueprint;
  const state = (q: StoredQuestion[], number: number, understanding: string): Round => {
    const topics = computeTopics(bp);
    const readiness = assessReadiness(bp, topics);
    const phase: GrillPhase =
      deeper && readiness.ready ? 'advanced' : readiness.ready ? 'ready' : 'critical';
    return { number, questions: q, done: q.length === 0, understanding, phase, topics, readiness };
  };

  const open = ctx.repos.grillQuestions.open(project.id);
  const last = ctx.repos.grillQuestions.lastRound(project.id);
  if (open.length) return state(open, last, bp.summary);

  const number = last + 1;
  const copy = ctx.content.reviewCopy[project.language];
  let topics = computeTopics(bp);
  let understanding = bp.summary;
  let q: StoredQuestion | null = null;

  const challenge = pendingChallenges(bp)[0];
  const set = pendingConfirmSet(bp, askedSuggestionIds(answers));
  if (challenge) q = toStored(challengeQuestion(challenge), number, null);
  else if (set) q = toStored(confirmSetQuestion(set.section, set.items, copy), number, set.section);
  else if (uncoveredTopics(topics).some((t) => t !== 'modules')) {
    const c = await criticalQuestion(ctx, project, bp, answers, number, topics);
    q = c.q;
    understanding = c.understanding || understanding;
  }
  if (!q && topics.modules.status !== 'covered' && bp.modules.length) {
    q = toStored(structureQuestion(bp, copy), number, null);
  }
  // Open questions found in the idea (language, guest checkout, categories…) are asked before
  // the core is ready, so they never reach the prompt as "decide it yourself".
  const followup = pendingFollowups(bp, new Set(answers.map((a) => a.questionId)))[0];
  if (!q && followup) q = toStored(followupQuestion(followup), number, null);
  if (!q && assessReadiness(bp, topics).coreCovered && !hasJourney(bp)) {
    bp = (await refreshStructure(ctx, project, bp)).blueprint;
    topics = computeTopics(bp);
  }
  const interview = answers.filter((a) => a.kind === 'bank' || a.kind === 'ai').length;
  if (!q && deeper && assessReadiness(bp, topics).ready && interview < QUESTION_BUDGET * 2) {
    q = await advancedQuestion(ctx, project, bp, answers, number, topics);
  }
  if (q) ctx.repos.grillQuestions.insertRound(project.id, [q], ctx.now());
  return state(q ? [q] : [], q ? number : last, understanding);
}
