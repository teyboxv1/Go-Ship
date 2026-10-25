import { aiProviderFromEnv, createHostAiClient } from '@go-ship/ai';
import { describe, expect, it } from 'vitest';
import { connectTestClient, type Call } from './client';

/** Plays the MCP host assistant: valid answers per task, built from the prompt it was given. */
function hostAnswer(task: string, prompt: string): Record<string, unknown> {
  const featureIds = [...prompt.matchAll(/- (item_\w+) — /g)].map((m) => m[1]!);
  const item = (text: string) => ({ text, source: 'user' });
  switch (task) {
    case 'analyze-input':
      return {
        acknowledgment: 'A coffee shop app for pickup orders.',
        projectName: 'Bean There',
        suggestedProjectType: 'web-application',
        expertise: 'non-technical',
        extraction: {
          summary: 'Coffee pickup app.',
          goals: [item('Let customers order ahead')],
          targetUsers: [item('Coffee shop customers')],
          coreFeatures: [item('Browse the menu'), item('Order for pickup')],
          pages: [item('Menu'), item('Cart')],
          userFlows: [],
          constraints: [],
          uiDirection: [item('Warm coffee colors')],
          assumptions: [],
          openQuestions: [],
        },
        conflicts: [],
      };
    case 'grill-round':
      return { questions: [], done: true, understanding: 'Coffee pickup app.' };
    case 'propose-structure':
      return {
        modules: [{ name: 'Ordering', featureIds }],
        journeys: [{ role: 'Customer', steps: ['Open menu', 'Add to cart', 'Order'] }],
      };
    case 'interpret-answer':
      return { add: [], refine: [], conflicts: [] };
    case 'tech-question': {
      const topic = /pick ONE of these, nothing else\):\n(\w+)/.exec(prompt)?.[1] ?? 'data';
      return {
        topic,
        title: 'Coffee data',
        text: 'Should orders be saved for real later?',
        whyAsking: 'Backend planning.',
        answerType: 'single',
        options: [{ value: 'real', label: 'Yes' }],
        recommended: 'real',
      };
    }
    default:
      return {
        kind: 'bug',
        title: 'Fix the cart',
        prompt: '## Fix\nThe cart total is wrong.',
        addsFeature: null,
      };
  }
}

/** Calls a tool; while it asks for an AI answer, answers it via provide_ai_result and repeats. */
async function hostCall(
  call: Call,
  name: string,
  args: Record<string, unknown>,
  seen: string[] = [],
) {
  for (let i = 0; i < 6; i++) {
    const r = await call(name, args);
    if (!r.text.startsWith('AI_HOST_REQUIRED')) return r;
    const requestId = /"requestId": "(\w+)"/.exec(r.text)![1]!;
    const task = /task "([\w-]+)"/.exec(r.text)![1]!;
    seen.push(task);
    const ok = await call('provide_ai_result', { requestId, result: hostAnswer(task, r.text) });
    if (ok.isError) throw new Error(ok.text);
  }
  throw new Error('too many AI requests');
}

describe('Host mode: the MCP assistant does the AI work (no API key)', () => {
  it('chooses providers from env: explicit setting, else a key means real Claude, else demo', () => {
    expect(aiProviderFromEnv({ GO_SHIP_AI_PROVIDER: 'host' })).toBe('host');
    expect(aiProviderFromEnv({ ANTHROPIC_API_KEY: 'sk-ant-x' })).toBe('anthropic');
    expect(aiProviderFromEnv({ ANTHROPIC_API_KEY: ' ' })).toBe('none');
    expect(aiProviderFromEnv({})).toBe('none');
    expect(aiProviderFromEnv({ GO_SHIP_AI_PROVIDER: 'fake' })).toBe('none'); // no offline mode in the app
  });

  it('hands the prompt and schema to the assistant, validates the answer, then continues', async () => {
    const { call } = await connectTestClient(createHostAiClient());
    const { project } = (
      await call('start_project', { text: 'An app for my coffee shop with pickup orders' })
    ).data;
    const first = await call('analyze_project', { projectId: project.id });
    expect(first.isError).toBe(true);
    expect(first.text).toMatch(/AI_HOST_REQUIRED/);
    expect(first.text).toContain('An app for my coffee shop'); // the real prompt, verbatim idea included
    expect(first.text).toContain('--- JSON SCHEMA ---');
    const requestId = /"requestId": "(\w+)"/.exec(first.text)![1]!;
    const bad = await call('provide_ai_result', { requestId, result: { nope: true } });
    expect(bad.text).toMatch(/does not match the schema/);
    await call('provide_ai_result', { requestId, result: hostAnswer('analyze-input', first.text) });
    const done = await call('analyze_project', { projectId: project.id });
    expect(done.isError, done.text).toBe(false);
    expect(done.data.project.input.name).toBe('Bean There'); // the assistant's answer was used
  });

  it('runs Grill Up and Tech Grill with host-generated AI steps', async () => {
    const { call } = await connectTestClient(createHostAiClient());
    const seen: string[] = [];
    const { project } = (
      await call('start_project', { text: 'An app for my coffee shop with pickup orders' })
    ).data;
    await hostCall(call, 'analyze_project', { projectId: project.id }, seen);
    await call('refine_idea', { projectId: project.id });
    let round = (await hostCall(call, 'grill_round', { projectId: project.id }, seen)).data.round;
    for (let i = 0; i < 10 && !round.done; i++) {
      const q = round.questions[0];
      round = (
        await hostCall(
          call,
          'grill_answer_round',
          { projectId: project.id, answers: [{ questionId: q.id, accept: true }] },
          seen,
        )
      ).data.round;
    }
    expect(round.phase).toBe('ready');
    expect(seen).toEqual(expect.arrayContaining(['analyze-input', 'propose-structure']));
    await call('continue_to_tech_stack', { projectId: project.id });
    for (const [q, v] of [
      ['maturity', 'prototype'],
      ['scale', 'lt100'],
      ['budget', 'free'],
      ['tool', 'lovable'],
    ])
      await hostCall(call, 'tech_answer', { projectId: project.id, questionId: q, value: v }, seen);
    const t = (
      await hostCall(
        call,
        'tech_answer',
        { projectId: project.id, questionId: 'preferences', value: 'recommend' },
        seen,
      )
    ).data;
    expect(t.question).toMatchObject({ kind: 'dynamic', title: 'Coffee data' });
    expect(seen).toContain('tech-question');
  });
});
