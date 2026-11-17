import { createFakeAiClient, type AiClient, type GrillRoundOutput } from '@go-ship/ai';
import { expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine } from './client';

const STATUSES = 'RECEIVED_THEN_BARISTA_PREPARING_THEN_READY_AT_COUNTER';

/** Two build-instruction questions (mapsTo: null) — the interviewer asks one per call. */
const QUESTIONS: GrillRoundOutput['questions'] = [
  {
    title: 'Order statuses',
    section: 'interactions-rules',
    text: 'Which statuses does an order go through?',
    whyAsking: 'Drives the order screen.',
    answerType: 'text',
    options: [],
    recommended: { value: 'Received, Preparing, Ready', reason: 'Simple.' },
    mapsTo: null,
    topic: null,
  },
  {
    title: 'Main device',
    section: 'responsiveness',
    text: 'Which device matters most?',
    whyAsking: 'Mobile-first or not.',
    answerType: 'text',
    options: [],
    recommended: { value: 'Phones', reason: 'Pickup customers order on the go.' },
    mapsTo: null,
    topic: null,
  },
];

// Regression guard (was a bug): AI questions whose answer feeds no Blueprint list (mapsTo: null)
// must still reach the prompt — as "Build Decisions" and in the phase that builds them.
it('AI-mode Grill Up answers reach the final prompt and the right phase', async () => {
  let calls = 0;
  const ai: AiClient = {
    ...createFakeAiClient(),
    canInterview: true,
    async grillRound() {
      calls++;
      const q = QUESTIONS[calls - 1];
      return q
        ? { done: false, understanding: '', questions: [q] }
        : { done: true, understanding: 'ok', questions: [] };
    },
  };
  const { call } = await connectTestClient(ai);
  const id = await startAndRefine(call, 'A coffee shop app: menu, pickup orders, loyalty stars.');
  await grillUntil(call, id, (q) =>
    q.title === 'Order statuses' ? { value: STATUSES } : { accept: true },
  );
  await call('continue_to_tech_stack', { projectId: id, acknowledge: true });
  for (const [q, v] of [
    ['maturity', 'prototype'],
    ['scale', 'lt100'],
    ['budget', 'free'],
    ['tool', 'lovable'],
    ['preferences', 'recommend'],
  ])
    await call('tech_answer', { projectId: id, questionId: q, value: v });
  await call('tech_continue', { projectId: id });
  await call('tech_accept', { projectId: id });
  const { prompt } = (await call('generate_prompt', { projectId: id })).data;
  const phase = (t: string) => prompt.phases.find((p: { title: string }) => p.title === t).markdown;

  expect(prompt.recommended).toBe('phases'); // Lovable builds in phases
  expect(prompt.markdown).toContain('## Build Decisions');
  expect(prompt.markdown).toContain(`Which statuses does an order go through? → **${STATUSES}**`);
  expect(prompt.markdown).toContain('Which device matters most? → **Phones**');
  // A small app: remaining features and polish share the last phase (fewer paid messages).
  expect(phase('States, polish & remaining features')).toContain(STATUSES);
  expect(phase('States, polish & remaining features')).toContain(
    'Which device matters most? → **Phones**',
  );
  expect(phase('Foundation & navigation')).not.toContain(STATUSES);
});
