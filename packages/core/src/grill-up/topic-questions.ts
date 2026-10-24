import {
  MULTI_SEPARATOR,
  type Answer,
  type Blueprint,
  type BlueprintItem,
  type BlueprintPatch,
  type BlueprintSection,
  type CriticalTopic,
  type Question,
  type ReviewCopyLang,
} from '@go-ship/schemas';
import { normalizeText } from '../blueprint/apply-patch';
import { TOPIC_SECTION } from '../topics/compute-topics';

export const CONFIRM_SET_PREFIX = 'confirmset:';
export const STRUCTURE_PREFIX = 'structure:';

/** Sections whose AI suggestions are reviewed, most important first. Max options per question. */
const REVIEW_ORDER: BlueprintSection[] = [
  'goals',
  'targetUsers',
  'coreFeatures',
  'uiDirection',
  'pages',
  'userFlows',
  'constraints',
  'assumptions',
];
const MAX_OPTIONS = 8;

const topicOf = (section: BlueprintSection): CriticalTopic | undefined =>
  (Object.entries(TOPIC_SECTION) as [CriticalTopic, BlueprintSection][]).find(
    ([, s]) => s === section,
  )?.[0];

/** Item ids already offered in an answered keep-which question (a "not sure" is not asked again). */
export const askedSuggestionIds = (answers: Pick<Answer, 'kind' | 'questionId'>[]): Set<string> =>
  new Set(
    answers
      .filter((a) => a.kind === 'confirm-set')
      .flatMap((a) => a.questionId.split(':').at(-1)!.split('.')),
  );

/** The next group of AI suggestions to review: one section at a time (FR-02 confirm instead of re-entering). */
export function pendingConfirmSet(
  bp: Blueprint,
  asked: Set<string> = new Set(),
): { section: BlueprintSection; items: BlueprintItem[] } | null {
  for (const section of REVIEW_ORDER) {
    const items = bp[section].filter(
      (i) => i.source === 'inferred' && i.status === 'unconfirmed' && !asked.has(i.id),
    );
    if (items.length) return { section, items: items.slice(0, MAX_OPTIONS) };
  }
  return null;
}

/** "Which of these should we keep?" — multiple choice; all suggestions pre-recommended. */
export function confirmSetQuestion(
  section: BlueprintSection,
  items: BlueprintItem[],
  copy: ReviewCopyLang,
): Question {
  const c = copy.confirmSet[section] ?? copy.confirmSetDefault;
  const topic = topicOf(section);
  return {
    id: `${CONFIRM_SET_PREFIX}${section}:${items.map((i) => i.id).join('.')}`,
    kind: 'confirm-set',
    title: c.title,
    section: null,
    prefilled: true,
    text: c.text,
    whyAsking: c.whyAsking,
    answerType: 'multi',
    options: items.map((i) => i.text),
    optionItemIds: items.map((i) => i.id),
    recommended: {
      value: items.map((i) => i.text).join(MULTI_SEPARATOR),
      reason: copy.confirmSetReason,
    },
    ...(topic ? { topic } : {}),
  };
}

/**
 * Kept suggestions are confirmed; the rest are rejected (never silently kept — FR-04).
 * Lines that match no suggestion are the user's own additions to that section.
 */
export function confirmSetPatch(
  section: BlueprintSection,
  q: Pick<Question, 'options' | 'optionItemIds'>,
  value: string,
): BlueprintPatch {
  const picked = value
    .split(MULTI_SEPARATOR)
    .map((l) => l.trim())
    .filter(Boolean);
  const keys = new Set(picked.map(normalizeText));
  const ids = q.optionItemIds ?? [];
  const optionKeys = new Set(q.options.map(normalizeText));
  return {
    add: picked
      .filter((l) => !optionKeys.has(normalizeText(l)))
      .map((text) => ({ section, item: { text, source: 'user' as const } })),
    update: q.options.map((o, i) => ({
      itemId: ids[i]!,
      status: keys.has(normalizeText(o)) ? ('confirmed' as const) : ('rejected' as const),
    })),
    remove: [],
  };
}

/** Confirm the AI-generated modules & journey (covers the Modules topic without a separate question — FR-07). */
export function structureQuestion(bp: Blueprint, copy: ReviewCopyLang): Question {
  return {
    id: `${STRUCTURE_PREFIX}${bp.structureBasis.length}:${bp.version}`,
    kind: 'structure',
    title: copy.structure.title,
    section: 'navigation-journeys',
    prefilled: true,
    text: copy.structure.text,
    whyAsking: copy.structure.whyAsking,
    answerType: 'single',
    options: [copy.structure.accept],
    recommended: { value: copy.structure.accept, reason: copy.structure.acceptReason },
    topic: 'modules',
  };
}

/** "Yes" to the structure question (the accept option or a plain yes). Anything else is a change request. */
export const acceptsStructure = (value: string, copy: ReviewCopyLang) =>
  normalizeText(value) === normalizeText(copy.structure.accept) ||
  /^(yes|y|ok|correct|نعم|تمام)$/i.test(value.trim());
