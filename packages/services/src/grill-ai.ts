import { isHostAiRequest } from '@go-ship/ai';
import { bankFor, computeCoverage } from '@go-ship/core';
import type { StoredQuestion } from '@go-ship/db';
import type { Answer, Blueprint, Project, TopicMap } from '@go-ship/schemas';
import type { ServiceContext } from './context';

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

export interface AiAsk {
  question: StoredQuestion | null;
  understanding: string;
}

/**
 * One question from the AI interviewer for the given phase.
 * Returns null when the AI is unavailable or fails, so the question bank can take over.
 */
export async function aiQuestion(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  answers: Answer[],
  number: number,
  phase: 'critical' | 'advanced',
  topics: TopicMap,
): Promise<AiAsk | null> {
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
        answer: a.skipped ? '(not sure)' : a.value,
      })),
      thinSections: Object.entries(coverage.sections)
        .filter(([, s]) => !s.sufficient)
        .map(([k]) => k),
      round: number,
      maxQuestions: 1,
      phase,
      topics: Object.fromEntries(Object.entries(topics).map(([k, v]) => [k, v.status])),
    });
    const q = out.questions[0];
    if (!q) return { question: null, understanding: out.understanding };
    const { topic, ...rest } = q;
    return {
      question: {
        ...rest,
        ...(topic && phase === 'critical' ? { topic } : {}),
        id: ctx.ids.next('q'),
        kind: 'ai',
        prefilled: false,
        round: number,
      },
      understanding: out.understanding,
    };
  } catch (e) {
    if (isHostAiRequest(e)) throw e; // host mode: the assistant answers, then the call is repeated
    return null; // fall back to the question bank rather than blocking the interview
  }
}
