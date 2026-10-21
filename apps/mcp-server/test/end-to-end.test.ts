import { describe, expect, it } from 'vitest';
import { sampleIdeas } from '../../../tests/fixtures/load';
import { connectTestClient } from './client';

describe('Full flow via MCP: Idea → Blueprint → Grill Up → Tool → Prompt', () => {
  it.each(sampleIdeas.map((s) => [s.slug, s.input]))('%s', async (_, input) => {
    const { call } = await connectTestClient();
    const { project } = (await call('create_project', input)).data;
    const id = project.id;

    const extracted = (await call('extract_blueprint', { projectId: id })).data;
    // User confirms every inferred assumption except the first, which they reject.
    const [reject, ...confirm] = extracted.pendingInferred;
    const confirmed = await call('confirm_blueprint', {
      projectId: id,
      finalize: true,
      patch: {
        update: [
          ...(reject ? [{ itemId: reject.id, status: 'rejected' }] : []),
          ...confirm.map((i: any) => ({ itemId: i.id, status: 'confirmed' })),
        ],
      },
    });
    expect(confirmed.isError, confirmed.text).toBe(false);
    expect(confirmed.data.pendingInferred).toHaveLength(0);

    // Grill Up: accept the recommended answer, but skip one question.
    let { question } = (await call('grill_next_question', { projectId: id })).data;
    let asked = 0;
    let skipped = false;
    while (question) {
      // Skip the first coverage question after the second; resolve conflicts by keeping the original requirement.
      const skip: boolean = !skipped && asked >= 2 && question.kind === 'bank';
      skipped ||= skip;
      const r = await call('grill_answer', {
        projectId: id,
        questionId: question.id,
        value: question.recommended.value,
        skip,
      });
      expect(r.isError, r.text).toBe(false);
      question = r.data.nextQuestion;
      asked++;
    }
    expect(asked).toBeGreaterThanOrEqual(10);
    expect(asked).toBeLessThanOrEqual(30); // 25 coverage + follow-ups/conflicts

    const state = (await call('get_blueprint', { projectId: id })).data;
    expect(state.coverage.done).toBe(true);
    expect(state.blueprint.openQuestions.some((q: any) => q.answerId)).toBe(true); // skipped → open item

    const rec = (await call('recommend_tool', { projectId: id })).data.recommendation;
    await call('select_tool', { projectId: id, toolId: rec.toolId });
    const { prompt } = (await call('generate_prompt', { projectId: id })).data;

    expect(prompt.toolId).toBe(rec.toolId);
    expect(prompt.coverage.missingItemIds).toEqual([]);
    expect(prompt.markdown).toContain('## Loading, Empty, Success & Error States');
    expect(prompt.markdown).toContain('## Open Decisions');
    expect((await call('get_blueprint', { projectId: id })).data.project.status).toBe(
      'prompt-ready',
    );
  });
});
