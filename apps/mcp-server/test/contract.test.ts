import { describe, expect, it } from 'vitest';
import { connectTestClient, startAndRefine } from './client';

describe('MCP contract', () => {
  it('lists the Module 01 + Grill Up + output tools', async () => {
    const { client } = await connectTestClient();
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const n of [
      'start_project',
      'add_message',
      'analyze_project',
      'get_conversation',
      'refine_idea',
      'grill_round',
      'grill_answer_round',
      'grill_edit_answer',
      'get_blueprint',
      'recommend_tool',
      'select_tool',
      'generate_prompt',
      'list_projects',
    ]) {
      expect(names).toContain(n);
    }
  });

  it('start_project: empty message is rejected and nothing is saved', async () => {
    const { call } = await connectTestClient();
    const r = await call('start_project', { text: '   ' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/VALIDATION: text: Describe your idea/);
    expect((await call('list_projects')).data.projects).toHaveLength(0);
  });

  it('unknown project returns NOT_FOUND on every project tool', async () => {
    const { call } = await connectTestClient();
    for (const tool of [
      'get_conversation',
      'analyze_project',
      'refine_idea',
      'get_blueprint',
      'grill_round',
      'recommend_tool',
      'generate_prompt',
    ]) {
      const r = await call(tool, { projectId: 'prj_missing' });
      expect(r.text, tool).toMatch(/NOT_FOUND/);
    }
  });

  it('Grill Up never starts by itself: grill_round fails until refine_idea (BR-03/05)', async () => {
    const { call } = await connectTestClient();
    const { project } = (await call('start_project', { text: 'A booking site for my barber shop' }))
      .data;
    await call('analyze_project', { projectId: project.id });
    expect((await call('grill_round', { projectId: project.id })).text).toMatch(/INVALID_STATE/);
    await call('refine_idea', { projectId: project.id });
    expect((await call('grill_round', { projectId: project.id })).isError).toBe(false);
  });

  it('writes every call to the event log resource', async () => {
    const { client, call } = await connectTestClient();
    const id = await startAndRefine(call, 'A bakery website with a cake order form');
    const log = await client.readResource({ uri: `project://${id}/log` });
    const actions = JSON.parse((log.contents[0] as { text: string }).text).events.map(
      (e: any) => e.action,
    );
    expect(actions).toEqual(['start_project', 'analyze_project', 'refine_idea']);
  });
});
