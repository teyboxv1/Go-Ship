import { isAiNotConfigured, isHostAiRequest } from '@go-ship/ai';
import {
  chosenTool,
  dynamicQuestion,
  dynamicSuggestion,
  dynamicTopics,
  mandatoryQuestion,
  nextMandatory,
  prefillFor,
} from '@go-ship/core';
import type {
  DynamicTech,
  MandatoryTech,
  Project,
  TechQuestion,
  TechState,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { flowContext, resolveTool, saveTech } from './tech-context';

const productText = (ctx: ServiceContext, project: Project) => {
  const bp = ctx.repos.blueprints.latest(project.id);
  if (!bp) return project.input.name;
  const live = <T extends { status: string; text: string }>(xs: T[]) =>
    xs.filter((x) => x.status !== 'rejected').map((x) => x.text);
  return [
    bp.summary,
    `Users: ${live(bp.targetUsers).join('; ')}`,
    `Features: ${live(bp.coreFeatures).join('; ')}`,
    `Constraints: ${live(bp.constraints).join('; ')}`,
  ].join('\n');
};

/** One AI-written optional question (FR-03); null → the content template is used. */
async function aiDynamic(
  ctx: ServiceContext,
  project: Project,
  s: TechState,
  topics: DynamicTech[],
): Promise<TechQuestion | null> {
  if (!ctx.ai.canInterview) return null;
  try {
    const out = await ctx.ai.techQuestion({
      language: project.language,
      level: s.detailLevel,
      product: productText(ctx, project),
      answers: s.answers.map((a) => ({
        question: a.questionText,
        answer: a.skipped ? '(skipped)' : [a.value, a.detail].filter(Boolean).join(' — '),
      })),
      candidates: topics,
    });
    if (!out || !topics.includes(out.topic as DynamicTech)) return null;
    return {
      id: `dyn:${out.topic}`,
      kind: 'dynamic',
      topic: out.topic,
      title: out.title,
      text: out.text,
      whyAsking: out.whyAsking,
      answerType: out.answerType,
      options: out.options,
      allowOther: true,
      prefill: null,
      recommended: out.recommended ? { value: out.recommended, reason: '' } : null,
    };
  } catch (e) {
    // Optional questions may fall back to the curated template; a missing AI is always reported.
    if (isHostAiRequest(e) || isAiNotConfigured(e)) throw e;
    return null;
  }
}

/**
 * The current question (one at a time — 5.1) and the possibly updated state:
 * mandatory questions in order (prefilled when known), then one optional question,
 * kept stable as `pending` until answered or skipped. No topic left → optional phase ends.
 */
export async function currentQuestion(
  ctx: ServiceContext,
  project: Project,
  s: TechState,
): Promise<{ state: TechState; question: TechQuestion | null }> {
  const c = flowContext(ctx, project);
  const next = nextMandatory(s);
  if (next) {
    const q = mandatoryQuestion(next, c.copy, s.detailLevel);
    const prefill = prefillFor(next, c);
    if (next === 'tool') {
      const { tool } = resolveTool(ctx, project, { ...s, answers: [...s.answers] });
      const rec = c.copy.reasons['tool.recommended']!.replace('{x}', tool.name);
      return {
        state: s,
        question: { ...q, prefill, recommended: { value: 'recommend', reason: rec } },
      };
    }
    return { state: s, question: { ...q, prefill } };
  }
  if (s.confirmed || s.dynamicDone) return { state: s, question: null };
  if (s.pending) return { state: s, question: s.pending };

  const topics = dynamicTopics(s, c.signals, chosenTool(s, c.profiles), s.detailLevel);
  if (!topics.length) return { state: saveTech(ctx, { ...s, dynamicDone: true }), question: null };
  const first = topics[0]!;
  const suggestion = dynamicSuggestion(first, c.signals);
  const question = (await aiDynamic(ctx, project, s, topics)) ?? {
    ...dynamicQuestion(first, c.copy, s.detailLevel),
    recommended: suggestion ? { value: suggestion, reason: '' } : null,
  };
  return { state: saveTech(ctx, { ...s, pending: question }), question };
}

/** Answered questions re-rendered at the current detail level (dynamic ones from their template). */
export function answeredQuestions(ctx: ServiceContext, project: Project, s: TechState) {
  const copy = ctx.content.techCopy[project.language];
  return s.answers.map((a) => ({
    answer: a,
    question:
      a.kind === 'mandatory'
        ? mandatoryQuestion(a.questionId as MandatoryTech, copy, s.detailLevel)
        : copy.dynamic[a.topic]
          ? dynamicQuestion(a.topic, copy, s.detailLevel)
          : null,
  }));
}
