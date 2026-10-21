import {
  BLUEPRINT_SECTIONS,
  type Blueprint,
  type BlueprintItem,
  type BlueprintPatch,
  type Question,
} from '@go-ship/schemas';

/** Sections whose inferred items the user must confirm (open questions are handled separately). */
const CONFIRMABLE = BLUEPRINT_SECTIONS.filter((s) => s !== 'openQuestions');

export const CONFIRM_PREFIX = 'confirm:';
export const CHALLENGE_PREFIX = 'challenge:';
export const FOLLOWUP_PREFIX = 'followup:';

export const pendingConfirmations = (bp: Blueprint): BlueprintItem[] =>
  CONFIRMABLE.flatMap((s) =>
    bp[s].filter((i) => i.source === 'inferred' && i.status === 'unconfirmed'),
  );

export const pendingChallenges = (bp: Blueprint): BlueprintItem[] =>
  bp.openQuestions.filter((i) => i.tag === 'conflict' && i.status === 'unconfirmed');

/** Open questions found in the idea (not conflicts, not created by a skip) that were never asked. */
export const pendingFollowups = (bp: Blueprint, askedIds: Set<string>): BlueprintItem[] =>
  bp.openQuestions.filter(
    (i) =>
      !i.tag &&
      !i.answerId &&
      i.status === 'unconfirmed' &&
      !askedIds.has(`${FOLLOWUP_PREFIX}${i.id}`),
  );

export function followupQuestion(item: BlueprintItem): Question {
  return {
    id: `${FOLLOWUP_PREFIX}${item.id}`,
    kind: 'followup',
    title: 'Open question',
    section: null,
    itemId: item.id,
    prefilled: false,
    text: item.text,
    whyAsking: 'This was missing from your idea description.',
    answerType: 'text',
    options: [],
    recommended: {
      value: 'Use a sensible default for the prototype',
      reason: 'Keeps you moving; easy to change later.',
    },
  };
}

/** Follow-up answer → open question resolved + answer recorded as a user constraint. */
export function followupPatch(item: BlueprintItem, value: string): BlueprintPatch {
  return {
    add: [
      {
        section: 'constraints',
        item: { text: `${item.text.replace(/\?$/, '')}: ${value.trim()}`, source: 'user' },
      },
    ],
    remove: [],
    update: [{ itemId: item.id, status: 'confirmed' }],
  };
}

export function confirmQuestion(item: BlueprintItem): Question {
  return {
    id: `${CONFIRM_PREFIX}${item.id}`,
    kind: 'confirm',
    title: 'Check my assumption',
    section: null,
    itemId: item.id,
    prefilled: false,
    text: `I assumed: "${item.text}". Is that right?`,
    whyAsking:
      'This was guessed from your idea, not stated by you. Guesses must be confirmed before they become requirements.',
    answerType: 'single',
    options: ['Yes', 'No', 'Change it'],
    recommended: {
      value: 'Yes',
      reason: 'Reasonable default for a prototype — say No if it does not fit.',
    },
  };
}

export function challengeQuestion(item: BlueprintItem): Question {
  return {
    id: `${CHALLENGE_PREFIX}${item.id}`,
    kind: 'challenge',
    title: 'Resolve a conflict',
    section: null,
    itemId: item.id,
    prefilled: false,
    text: `Possible conflict: ${item.text} How should we resolve it?`,
    whyAsking: 'Conflicting requirements produce broken flows in AI-built apps. Resolve it now.',
    answerType: 'text',
    options: [],
    recommended: {
      value: 'Keep the original requirement and drop the conflicting part',
      reason: 'Protects what you stated first.',
    },
  };
}

const YES = /^(yes|y|correct|right|ok|نعم|صح)$/i;
const NO = /^(no|n|wrong|remove|لا)$/i;

/** Confirm answer → patch: yes = confirmed, no = rejected, anything else = corrected text (confirmed, now user-stated). */
export function confirmationPatch(itemId: string, value: string): BlueprintPatch {
  const v = value.trim();
  if (YES.test(v)) return { add: [], remove: [], update: [{ itemId, status: 'confirmed' }] };
  if (NO.test(v)) return { add: [], remove: [], update: [{ itemId, status: 'rejected' }] };
  return { add: [], remove: [], update: [{ itemId, text: v, status: 'confirmed' }] };
}

/** Challenge answer → conflict marked resolved + resolution recorded as a user constraint. */
export function challengePatch(itemId: string, value: string): BlueprintPatch {
  return {
    add: [{ section: 'constraints', item: { text: `Resolved: ${value.trim()}`, source: 'user' } }],
    remove: [],
    update: [{ itemId, status: 'confirmed' }],
  };
}

/** Removes every item an answer created (used when editing that answer). */
export const itemsCreatedBy = (bp: Blueprint, answerId: string): string[] =>
  BLUEPRINT_SECTIONS.flatMap((s) =>
    bp[s].filter((i) => i.answerId === answerId && i.status !== 'rejected').map((i) => i.id),
  );
