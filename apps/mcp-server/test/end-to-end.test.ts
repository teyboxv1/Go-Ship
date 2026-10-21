import { describe, expect, it } from 'vitest';
import { sampleIdeas } from '../../../tests/fixtures/load';
import { connectTestClient, grillUntil, startAndRefine } from './client';

describe('Full flow via MCP: Input → Grill Up → Tool → Prompt', () => {
  it.each(sampleIdeas.map((s) => [s.slug, s.input]))('%s', async (_, input) => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, input.ideaText);
    let skipped = false;
    const { round, asked } = await grillUntil(call, id, (q) => {
      const skip = !skipped && q.kind === 'bank';
      skipped ||= skip;
      return skip ? { skip: true } : { accept: true };
    });
    expect(round.done).toBe(true);
    expect(asked.length).toBeGreaterThanOrEqual(8);
    expect(asked.length).toBeLessThanOrEqual(35);

    const state = (await call('get_blueprint', { projectId: id })).data;
    expect(state.blueprint.openQuestions.some((q: any) => q.answerId)).toBe(true); // skipped → open item

    const rec = (await call('recommend_tool', { projectId: id })).data.recommendation;
    await call('select_tool', { projectId: id, toolId: rec.toolId });
    const { prompt } = (await call('generate_prompt', { projectId: id })).data;
    expect(prompt.coverage.missingItemIds).toEqual([]);
    expect(prompt.markdown).toContain('## Open Decisions');
  });
});
