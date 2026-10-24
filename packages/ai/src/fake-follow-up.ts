import type { FollowUpInput, FollowUpKind, FollowUpOutput } from './types';

const BUG =
  /\b(bug|broken|error|crash|doesn'?t work|not working|fails?|wrong|blank|stuck)\b|لا يعمل|خطأ|معطل/i;
const FEATURE = /\b(add|new|also|support|allow|let users?|i want)\b|أضف|إضافة|جديد/i;

const guessKind = (text: string): FollowUpKind =>
  BUG.test(text) ? 'bug' : FEATURE.test(text) ? 'feature' : 'change';

/** Offline follow-up: a structured template around the user's words (no AI). */
export function fakeFollowUp(i: FollowUpInput): FollowUpOutput {
  const kind = i.kind === 'auto' ? guessKind(i.feedback) : i.kind;
  const ask = i.feedback.trim();
  const title = ask.split(/[.!?\n]/)[0]!.slice(0, 60) || 'Follow-up';
  const action = {
    bug: 'Fix this problem',
    change: 'Make this change',
    feature: 'Add this feature',
  }[kind];
  const prompt = [
    `${action}: ${ask}`,
    '',
    '## Context',
    i.context,
    '',
    '## What to do',
    kind === 'bug'
      ? '- Find where this happens (the page, component and mock service involved) and fix the cause.\n- Add the missing loading / empty / error state if that is part of the problem.'
      : `- Implement exactly what is described above on the screens it affects.\n- Reuse the existing components, styles and mock services.`,
    '',
    '## Do not change',
    '- Other pages and flows that already work.',
    '- The confirmed tech stack, folder structure and mock-data approach.',
    '',
    '## Done when',
    `- ${ask}`,
    '- No console errors; the rest of the app still works on mobile and desktop.',
  ].join('\n');
  return { kind, title, prompt, addsFeature: kind === 'feature' ? title : null };
}
