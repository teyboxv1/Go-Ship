import { chooseDesign, latestPrompt, markPhase, projectProgress } from '@go-ship/services';
import { expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine } from './client';

it('a finished project stays readable, shows its steps, and phases can be ticked off', async () => {
  const { call, ctx } = await connectTestClient();
  const id = await startAndRefine(call, 'A coffee shop app: menu, pickup orders, loyalty stars.');
  await grillUntil(call, id);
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
  const steps = () =>
    Object.fromEntries(
      projectProgress(ctx, { projectId: id }).progress.steps.map((s) => [s.id, s.status]),
    );
  expect(steps()).toMatchObject({
    tech: 'done',
    design: 'current',
    prompt: 'open',
    build: 'locked',
  });

  const { prompt } = (await call('generate_prompt', { projectId: id })).data;
  const total = prompt.phases.length;
  expect(prompt.phases[0].summary).toMatch(/^Set up the app/);

  // Was a bug: Grill Up on a finished project returned "Grill Up starts when you choose Refine".
  const round = await call('grill_round', { projectId: id });
  expect(round.isError, round.text).toBe(false);
  expect(round.data.round.done).toBe(true);
  expect(round.data.locked).toBe(true);

  const p = projectProgress(ctx, { projectId: id }).progress;
  expect(p.toolName).toBe('Lovable');
  expect(p.next).toBe('build');
  expect(p.phases).toEqual({ total, done: [] });
  expect(
    (await markPhase(ctx, { projectId: id, phase: 1, done: true })).progress.phases.done,
  ).toEqual([1]);
  expect(
    (await markPhase(ctx, { projectId: id, phase: 1, done: false })).progress.phases.done,
  ).toEqual([]);
  expect(latestPrompt(ctx, { projectId: id }).prompt?.markdown).toBe(prompt.markdown);

  // A new design makes the saved prompt stale: the prompt step opens again for a fresh one.
  await chooseDesign(ctx, { projectId: id, optionId: 'alternative' });
  expect(latestPrompt(ctx, { projectId: id }).prompt).toBeNull();
  expect(steps()).toMatchObject({ design: 'done', prompt: 'current' });
});
