import { createFakeAiClient, type AiClient } from '@go-ship/ai';
import { expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine } from './client';

// KNOWN BUG (docs/prompt-quality-review.md): AI questions with mapsTo=null are stored but never
// reach the prompt. `it.fails` keeps CI green until the fix; then change it to `it`.
it.fails('AI-mode Grill Up answers reach the final prompt', async () => {
  const fake = createFakeAiClient();
  let calls = 0;
  const ai: AiClient = {
    ...fake,
    canInterview: true,
    async grillRound() {
      calls++;
      if (calls > 1) return { questions: [], done: true, understanding: 'ok' };
      return {
        done: false,
        understanding: '',
        questions: [
          {
            title: 'Order statuses',
            section: 'interactions-rules',
            text: 'Which statuses does an order go through?',
            whyAsking: 'x',
            answerType: 'text',
            options: [],
            recommended: { value: 'Received, Preparing, Ready', reason: 'x' },
            mapsTo: null,
            topic: null,
          },
          {
            title: 'Main device',
            section: 'responsiveness',
            text: 'Which device matters most?',
            whyAsking: 'x',
            answerType: 'text',
            options: [],
            recommended: { value: 'Phones', reason: 'x' },
            mapsTo: null,
            topic: null,
          },
        ],
      };
    },
  };
  const { call } = await connectTestClient(ai);
  const id = await startAndRefine(call, 'A coffee shop app: menu, pickup orders, loyalty stars.');
  await grillUntil(call, id, (q) =>
    q.title === 'Order statuses'
      ? { value: 'RECEIVED_THEN_BARISTA_PREPARING_THEN_READY_AT_COUNTER' }
      : { accept: true },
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
  const all = prompt.markdown + prompt.phases.map((p: any) => p.markdown).join('');
  const answers = (await call('get_blueprint', { projectId: id })).data.answers;
  expect(answers.some((a: any) => a.value.includes('RECEIVED_THEN'))).toBe(true); // stored
  expect(all).toContain('RECEIVED_THEN_BARISTA_PREPARING_THEN_READY_AT_COUNTER'); // …but not in the prompt yet
});
