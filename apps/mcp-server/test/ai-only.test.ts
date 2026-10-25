import {
  AiError,
  createFakeAiClient,
  createUnconfiguredAiClient,
  type AiClient,
} from '@go-ship/ai';
import { describe, expect, it } from 'vitest';
import { connectTestClient } from './client';

describe('Go Ship never runs without AI', () => {
  it('no AI configured: input is saved, analysis fails with a setup message, nothing fake is produced', async () => {
    const { call } = await connectTestClient(createUnconfiguredAiClient());
    const { project } = (
      await call('start_project', { text: 'A coffee shop app with pickup orders' })
    ).data;
    const r = await call('analyze_project', { projectId: project.id });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^AI_NOT_CONFIGURED: AI is not configured\. .*ANTHROPIC_API_KEY/);
    const conv = (await call('get_conversation', { projectId: project.id })).data;
    expect(conv.messages.map((m: { role: string }) => m.role)).toEqual(['user']); // no fake acknowledgment
    expect((await call('get_blueprint', { projectId: project.id })).isError).toBe(true); // no fake Blueprint
  });

  it('an AI failure during Grill Up is shown (retryable), never replaced by generic bank questions', async () => {
    const fake = createFakeAiClient();
    let fail = true;
    let calls = 0;
    const ai: AiClient = {
      ...fake,
      canInterview: true,
      async grillRound(i) {
        calls++;
        if (fail) throw new AiError('Claude API error 529: overloaded');
        return fake.grillRound(i);
      },
    };
    const { call } = await connectTestClient(ai);
    const { project } = (await call('start_project', { text: 'A bakery website with cake orders' }))
      .data;
    await call('analyze_project', { projectId: project.id });
    await call('refine_idea', { projectId: project.id });
    // Answer Go Ship's own steps (confirm, structure) until the AI interviewer is needed.
    let res = await call('grill_round', { projectId: project.id });
    const kinds: string[] = [];
    for (let n = 0; n < 6 && !res.isError && !res.data.round.done; n++) {
      kinds.push(...res.data.round.questions.map((q: { kind: string }) => q.kind));
      res = await call('grill_answer_round', {
        projectId: project.id,
        answers: res.data.round.questions.map((q: { id: string }) => ({
          questionId: q.id,
          accept: true,
        })),
      });
    }
    expect(calls).toBeGreaterThan(0);
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/^AI_FAILURE: Claude API error 529/);
    expect(kinds).not.toContain('bank'); // no generic question bank served instead
    fail = false;
    const retry = await call('grill_round', { projectId: project.id });
    expect(retry.isError, retry.text).toBe(false);
  });

  it('a failing structure proposal is reported instead of a made-up structure', async () => {
    const fake = createFakeAiClient();
    const ai: AiClient = {
      ...fake,
      async proposeStructure() {
        throw new AiError('Claude API error 500');
      },
    };
    const { call } = await connectTestClient(ai);
    const { project } = (await call('start_project', { text: 'A gym booking app' })).data;
    await call('analyze_project', { projectId: project.id });
    await call('refine_idea', { projectId: project.id });
    const r = await call('grill_round', { projectId: project.id });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^AI_FAILURE: Claude API error 500/);
    const bp = (await call('get_blueprint', { projectId: project.id })).data.blueprint;
    expect(bp.modules).toEqual([]); // nothing made up
  });
});
