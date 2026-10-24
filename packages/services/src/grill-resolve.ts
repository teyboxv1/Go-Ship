import {
  challengePatch,
  confirmationPatch,
  confirmSetPatch,
  CONFIRM_SET_PREFIX,
  DomainError,
  followupPatch,
} from '@go-ship/core';
import type { StoredQuestion } from '@go-ship/db';
import {
  BLUEPRINT_SECTIONS,
  BlueprintSectionSchema,
  MULTI_SEPARATOR,
  type Blueprint,
  type BlueprintItem,
  type BlueprintPatch,
} from '@go-ship/schemas';
import type { ServiceContext } from './context';

const findItem = (bp: Blueprint, id: string | undefined): BlueprintItem | undefined =>
  id ? BLUEPRINT_SECTIONS.flatMap((s) => bp[s]).find((i) => i.id === id) : undefined;

/** The answer value: "yes" to the recommendation, the user's text, or empty for a skip. */
export function answerValue(
  q: StoredQuestion,
  a: { value: string; accept: boolean; skip: boolean },
): string {
  if (a.skip) return '';
  if (a.accept) return q.kind === 'confirm' ? 'Yes' : q.recommended.value;
  return a.value;
}

/** Builds the Blueprint patch for one answer. The AI only interprets free answers to interview questions. */
export async function patchForAnswer(
  ctx: ServiceContext,
  q: StoredQuestion,
  value: string,
  skip: boolean,
  bp: Blueprint,
): Promise<BlueprintPatch> {
  const empty: BlueprintPatch = { add: [], update: [], remove: [] };
  if (q.kind === 'challenge' && skip)
    throw new DomainError('VALIDATION', 'Conflicts cannot be skipped — say which requirement wins');
  if (!skip && !value.trim())
    throw new DomainError(
      'VALIDATION',
      `Answer for "${q.title || q.text}" is empty — answer, accept the recommendation, or skip`,
    );
  if (q.kind === 'confirm-set') return confirmSetAnswer(q, value, skip, bp);
  const item = findItem(bp, q.itemId);
  if (q.kind !== 'bank' && q.kind !== 'ai' && !item) {
    throw new DomainError(
      'CONFLICT',
      'This question is out of date — your input changed. Load the next round.',
    );
  }
  if (skip) {
    if (q.kind === 'confirm') {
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
    if (q.kind === 'followup') return empty;
    const mapsTo = q.mapsTo ? BlueprintSectionSchema.parse(q.mapsTo) : null;
    if (q.topic && mapsTo) {
      // "I'm not sure" on a critical topic → Go Ship proposes its default; the user confirms it next (FR-05).
      return {
        ...empty,
        add: q.recommended.value
          .split(MULTI_SEPARATOR)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text) => ({ section: mapsTo, item: { text, source: 'inferred' as const } })),
      };
    }
    return {
      ...empty,
      add: [{ section: 'openQuestions', item: { text: q.text, source: 'inferred' } }],
    };
  }
  if (q.kind === 'confirm') return confirmationPatch(item!.id, value);
  if (q.kind === 'challenge') return challengePatch(item!.id, value);
  if (q.kind === 'followup') return followupPatch(item!, value);

  const mapsTo = q.mapsTo ? BlueprintSectionSchema.parse(q.mapsTo) : null;
  const out = await ctx.ai.interpretAnswer({
    section: q.section ?? 'interactions-rules',
    mapsTo,
    question: q.text,
    answer: value,
    blueprint: bp,
  });
  // Refinements may only touch items that exist in the section this question feeds.
  const refinable = new Set(mapsTo ? bp[mapsTo].map((i) => i.id) : []);
  return {
    ...empty,
    update: out.refine
      .filter((r) => refinable.has(r.itemId))
      .map((r) => ({ itemId: r.itemId, text: r.text })),
    add: [
      ...out.add.filter((a) => a.section === mapsTo),
      ...out.conflicts.map((text) => ({
        section: 'openQuestions' as const,
        item: {
          text,
          source: 'inferred' as const,
          tag: 'conflict' as const,
          ...(q.topic ? { topic: q.topic } : {}),
        },
      })),
    ],
  };
}

/** Keep-which answer: kept suggestions confirmed, the rest rejected; a skip leaves them for the Blueprint. */
function confirmSetAnswer(
  q: StoredQuestion,
  value: string,
  skip: boolean,
  bp: Blueprint,
): BlueprintPatch {
  const section = BlueprintSectionSchema.parse(q.id.slice(CONFIRM_SET_PREFIX.length).split(':')[0]);
  const live = new Set(bp[section].map((i) => i.id));
  const ids = q.optionItemIds ?? [];
  if (!ids.every((id) => live.has(id))) {
    throw new DomainError('CONFLICT', 'This question is out of date — load the next question.');
  }
  // Not sure → they stay proposals (unconfirmed) in Unresolved and are not asked again.
  if (skip) return { add: [], update: [], remove: [] };
  return confirmSetPatch(section, q, value);
}
