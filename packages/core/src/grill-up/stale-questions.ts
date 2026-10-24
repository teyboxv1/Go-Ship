import { BLUEPRINT_SECTIONS, type Blueprint, type Question, type TopicMap } from '@go-ship/schemas';

/**
 * Open questions made unnecessary by a direct Blueprint edit (FR-10: never ask again what was resolved):
 * - confirm / challenge / follow-up whose item is gone or no longer unconfirmed,
 * - keep-which questions whose suggestions changed,
 * - the structure question once modules are covered,
 * - topic questions whose topic is now covered.
 */
export function staleQuestionIds(questions: Question[], bp: Blueprint, topics: TopicMap): string[] {
  const items = new Map(BLUEPRINT_SECTIONS.flatMap((s) => bp[s]).map((i) => [i.id, i]));
  const pending = (id: string) => items.get(id)?.status === 'unconfirmed';
  return questions
    .filter((q) => {
      if (q.kind === 'confirm' || q.kind === 'challenge' || q.kind === 'followup')
        return !q.itemId || !pending(q.itemId);
      if (q.kind === 'confirm-set') return !(q.optionItemIds ?? []).every(pending);
      if (q.kind === 'structure')
        return topics.modules.status === 'covered' || bp.modules.length === 0;
      return !!q.topic && topics[q.topic].status === 'covered';
    })
    .map((q) => q.id);
}
