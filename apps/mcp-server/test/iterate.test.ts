import { describe, expect, it } from 'vitest';
import { connectTestClient, grillUntil, startAndRefine, type Call } from './client';

const IDEA =
  'An app for my coffee shop: customers browse the menu, order for pickup and earn loyalty stars with an account. Warm coffee colors.';

/** Idea → Grill Up → Tech Grill accepted (Claude Code). */
async function confirmed(call: Call, tool = 'claude-code') {
  const id = await startAndRefine(call, IDEA);
  await grillUntil(call, id);
  await call('continue_to_tech_stack', { projectId: id });
  for (const [q, v] of [
    ['maturity', 'prototype'],
    ['scale', 'lt100'],
    ['budget', 'free'],
    ['tool', tool],
    ['preferences', 'recommend'],
  ])
    await call('tech_answer', { projectId: id, questionId: q, value: v });
  await call('tech_continue', { projectId: id });
  await call('tech_accept', { projectId: id });
  return id;
}

describe('Phased prompt, project files and follow-ups', () => {
  it('generate_prompt also returns build phases with acceptance checks', async () => {
    const { call } = await connectTestClient();
    const id = await confirmed(call);
    const { prompt } = (await call('generate_prompt', { projectId: id })).data;
    expect(prompt.phases.length).toBeGreaterThanOrEqual(3);
    expect(prompt.phases[0].title).toBe('Foundation & navigation');
    expect(prompt.phases.at(-1).title).toBe('States, responsiveness & polish');
    for (const p of prompt.phases) expect(p.markdown).toContain('## Done when');
  });

  it('export_project_files writes the tool rules file, spec and phases', async () => {
    const { call } = await connectTestClient();
    const id = await confirmed(call);
    const out = (await call('export_project_files', { projectId: id })).data;
    expect(out.tool.id).toBe('claude-code');
    expect(out.files.map((f: any) => f.path)).toEqual([
      'CLAUDE.md',
      'docs/spec.md',
      'docs/phases.md',
      '.claude/skills/ui-ux/SKILL.md',
    ]);
    expect(out.files[0].content).toContain('## Tech stack (use only this)');
    expect(out.files[0].content).toContain('.claude/skills/ui-ux/SKILL.md');
    expect(out.files[1].content).toContain('## Technical Setup');
    expect(out.files[1].content).toContain('## Design System');
    expect(out.files[3].content).toMatch(/^---\nname: ui-ux\n/);
  });

  it('follow_up writes a targeted prompt; a new feature joins the Blueprint; history is kept', async () => {
    const { call } = await connectTestClient();
    const id = await confirmed(call);
    const before = (
      await call('follow_up', {
        projectId: id,
        feedback: 'The cart total is wrong after removing an item',
      })
    ).data;
    expect(before.followUp.kind).toBe('bug');
    expect(before.followUp.prompt).toContain('## Do not change');
    expect(before.followUp.prompt).toContain('## Done when');
    expect(before.followUp.featureItemId).toBeNull();

    const feat = (
      await call('follow_up', {
        projectId: id,
        feedback: 'Add a favourites list so customers can reorder quickly',
        kind: 'feature',
      })
    ).data;
    expect(feat.followUp.featureItemId).toBeTruthy();
    const bp = (await call('get_blueprint', { projectId: id })).data.blueprint;
    expect(bp.coreFeatures.some((f: any) => f.id === feat.followUp.featureItemId)).toBe(true);

    const list = (await call('list_follow_ups', { projectId: id })).data.followUps;
    expect(list.map((f: any) => f.feedback)).toEqual([
      'The cart total is wrong after removing an item',
      'Add a favourites list so customers can reorder quickly',
    ]);
  });

  it('follow_up needs a confirmed stack first', async () => {
    const { call } = await connectTestClient();
    const id = await startAndRefine(call, IDEA);
    expect((await call('follow_up', { projectId: id, feedback: 'Fix it' })).text).toMatch(
      /INVALID_STATE/,
    );
  });
});
