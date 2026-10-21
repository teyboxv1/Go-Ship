import {
  bankFor,
  challengePatch,
  challengeQuestion,
  CHALLENGE_PREFIX,
  CONFIRM_PREFIX,
  confirmationPatch,
  confirmQuestion,
  DomainError,
  FOLLOWUP_PREFIX,
  followupPatch,
  followupQuestion,
  renderQuestion,
} from '@go-ship/core';
import type {
  Blueprint,
  BlueprintItem,
  BlueprintPatch,
  Project,
  Question,
  QuestionTemplate,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';

export interface ResolvedQuestion {
  question: Question;
  template?: QuestionTemplate;
  item?: BlueprintItem;
}

const findItem = (bp: Blueprint, id: string) =>
  bp.openQuestions.find((i) => i.id === id) ??
  Object.values(bp)
    .filter(Array.isArray)
    .flat()
    .find((i: BlueprintItem) => i.id === id);

/** Turns a question id (bank id, confirm:/challenge:/followup:<itemId>) back into the question. */
export function resolveQuestion(
  ctx: ServiceContext,
  project: Project,
  bp: Blueprint,
  questionId: string,
): ResolvedQuestion {
  for (const [prefix, render] of [
    [CONFIRM_PREFIX, confirmQuestion],
    [CHALLENGE_PREFIX, challengeQuestion],
    [FOLLOWUP_PREFIX, followupQuestion],
  ] as const) {
    if (questionId.startsWith(prefix)) {
      const item = findItem(bp, questionId.slice(prefix.length));
      if (!item) throw new DomainError('NOT_FOUND', `Blueprint item for ${questionId} not found`);
      return { question: render(item), item };
    }
  }
  const template = bankFor(ctx.content.questionBank, project.input).find(
    (q) => q.id === questionId,
  );
  if (!template)
    throw new DomainError('NOT_FOUND', `Question ${questionId} does not apply to this project`);
  return { question: renderQuestion(template, project.input, bp), template };
}

/** Builds the Blueprint patch for an answer. AI is only used to interpret bank answers. */
export async function patchForAnswer(
  ctx: ServiceContext,
  r: ResolvedQuestion,
  value: string,
  skip: boolean,
  bp: Blueprint,
): Promise<BlueprintPatch> {
  const empty: BlueprintPatch = { add: [], update: [], remove: [] };
  const { question, item, template } = r;
  if (question.kind === 'challenge' && skip) {
    throw new DomainError('VALIDATION', 'Conflicts cannot be skipped — say which requirement wins');
  }
  if (skip) {
    if (question.kind === 'bank') {
      return {
        ...empty,
        add: [{ section: 'openQuestions', item: { text: question.text, source: 'inferred' } }],
      };
    }
    if (question.kind === 'confirm') {
      return {
        add: [
          {
            section: 'openQuestions',
            item: { text: `Verify assumption: ${item!.text}`, source: 'inferred' },
          },
        ],
        update: [{ itemId: item!.id, status: 'rejected' }],
        remove: [],
      };
    }
    return empty; // followup skipped → stays open, not asked again
  }
  if (question.kind === 'confirm') return confirmationPatch(item!.id, value);
  if (question.kind === 'challenge') return challengePatch(item!.id, value);
  if (question.kind === 'followup') return followupPatch(item!, value);

  const out = await ctx.ai.interpretAnswer({
    section: template!.section,
    mapsTo: template!.mapsTo,
    question: question.text,
    answer: value,
    blueprint: bp,
  });
  return {
    ...empty,
    add: [
      ...out.add.filter((a) => a.section === template!.mapsTo),
      ...out.conflicts.map((text) => ({
        section: 'openQuestions' as const,
        item: { text, source: 'inferred' as const, tag: 'conflict' as const },
      })),
    ],
  };
}

/** Makes bank questions specific to the project. Falls back to the generic question if the AI fails. */
export async function tailor(
  ctx: ServiceContext,
  q: Question | null,
  project: Project,
  bp: Blueprint,
) {
  if (!q || q.kind !== 'bank' || q.prefilled) return q;
  try {
    const t = await ctx.ai.tailorQuestion({
      question: q,
      expertise: project.input.expertise,
      blueprint: bp,
    });
    return { ...q, text: t.text, recommended: t.recommended };
  } catch {
    return q;
  }
}
