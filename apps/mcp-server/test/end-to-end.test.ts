import { describe, expect, it } from 'vitest';
import { sampleIdeas } from '../../../tests/fixtures/load';
import { connectTestClient, grillUntil, startAndRefine } from './client';

describe('Full flow via MCP: Input → Grill Up (critical → ready) → Tech Stack → Prompt', () => {
  it.each(sampleIdeas.map((s) => [s.slug, s.input]))('%s', async (_, input) => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, input.ideaText);
    let skipped = false;
    const { round, asked } = await grillUntil(call, id, (q) => {
      // "Not sure" once on a topic question → Go Ship proposes a default the user then confirms.
      const skip = !skipped && q.kind === 'bank' && !!q.topic;
      skipped ||= skip;
      return skip ? { skip: true } : { accept: true };
    });

    // Minimum necessary questions, one at a time, ending with the core Blueprint ready.
    expect(round.done).toBe(true);
    expect(round.phase).toBe('ready');
    expect(round.readiness).toEqual({ coreCovered: true, ready: true, blockers: [] });
    expect(Object.values(round.topics).every((t: any) => t.status === 'covered')).toBe(true);
    expect(asked.length).toBeGreaterThanOrEqual(2);
    expect(asked.length).toBeLessThanOrEqual(15);
    expect(asked.some((q) => q.kind === 'structure')).toBe(true);
    expect(asked.some((q) => q.kind === 'user-journey')).toBe(false); // journey is generated, never asked (BR-08)

    const moved = (await call('continue_to_tech_stack', { projectId: id })).data;
    expect(moved.project.status).toBe('tech-stack');
    expect(moved.productBlueprint.userJourneys[0].steps.length).toBeGreaterThanOrEqual(2);
    expect(moved.productBlueprint.modules.length).toBeGreaterThanOrEqual(1);

    const rec = (await call('recommend_tool', { projectId: id })).data.recommendation;
    await call('select_tool', { projectId: id, toolId: rec.toolId });
    const { prompt } = (await call('generate_prompt', { projectId: id })).data;
    expect(prompt.coverage.missingItemIds).toEqual([]);
    expect(prompt.markdown).toContain('## Modules & Sections');
    expect(prompt.markdown).toContain('## User Journeys');
  });
});
