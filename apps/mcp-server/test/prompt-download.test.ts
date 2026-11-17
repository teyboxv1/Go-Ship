import { unzipForTests } from '../../../packages/core/src/export/unzip-for-tests';
import { downloadPrompts } from '@go-ship/services';
import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine } from './client';

const IDEA =
  'An app for my coffee shop: customers browse the menu, order for pickup and earn loyalty stars. Warm coffee colors.';

describe('Download prompts', () => {
  it('one ZIP with every prompt of this project in build order; one phase as .md', async () => {
    const { call, ctx } = await connectTestClient();
    const id = await startAndRefine(call, IDEA);
    await expect(downloadPrompts(ctx, { projectId: id })).rejects.toThrow(
      /Create the prompts first/,
    );
    await grillUntil(call, id);
    await call('continue_to_tech_stack', { projectId: id });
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
    await call('follow_up', { projectId: id, feedback: 'The cart total is wrong' });

    const zip = await downloadPrompts(ctx, { projectId: id });
    expect(zip.contentType).toBe('application/zip');
    expect(zip.filename).toMatch(/-prompts\.zip$/);
    const files = unzipForTests(zip.bytes);
    const top = files.filter((f) => /^[^/]+\/\d{2}-[^/]+\.md$/.test(f.path));
    const phases: { markdown: string }[] = prompt.phases;
    expect(top.map((f) => f.content)).toEqual(phases.map((p) => p.markdown));
    expect(top.map((f) => f.path.split('/').pop()!.slice(0, 2))).toEqual(
      phases.map((_, i) => String(i + 1).padStart(2, '0')),
    );
    expect(files[0]!.path).toMatch(/\/README\.md$/);
    expect(files.find((f) => f.path.endsWith('/full-prompt.md'))!.content).toBe(prompt.markdown);
    expect(files.filter((f) => f.path.includes('/next-prompts/'))).toHaveLength(1);
    // The files every phase relies on travel with the prompts.
    expect(files.some((f) => f.path.endsWith('/docs/spec.md'))).toBe(true);
    expect(files.some((f) => f.path.endsWith('/PROJECT_KNOWLEDGE.md'))).toBe(true);
    expect(files.some((f) => f.path.endsWith('/docs/phases.md'))).toBe(false);

    const one = await downloadPrompts(ctx, { projectId: id, phase: '2' });
    expect(one.filename).toMatch(/^02-.+\.md$/);
    expect(new TextDecoder().decode(one.bytes)).toBe(phases[1]!.markdown);
    await expect(downloadPrompts(ctx, { projectId: id, phase: 99 })).rejects.toThrow(/no phase 99/);
  });
});
