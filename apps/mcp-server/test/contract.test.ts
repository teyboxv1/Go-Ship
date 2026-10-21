import { describe, expect, it } from 'vitest';
import { connectTestClient } from './client';

const idea = {
  name: 'Bakery site',
  ideaText: 'A landing page for a family bakery. Customers can order custom cakes with a form.',
  projectType: 'landing-page',
  expertise: 'non-technical',
};

describe('MCP contract', () => {
  it('lists all Stage 0.5 tools', async () => {
    const { client } = await connectTestClient();
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        'confirm_blueprint',
        'create_project',
        'extract_blueprint',
        'generate_prompt',
        'get_blueprint',
        'get_raw_input',
        'grill_answer',
        'grill_edit_answer',
        'grill_next_question',
        'list_projects',
        'recommend_tool',
        'select_tool',
      ].sort(),
    );
  });

  it('create_project: valid input returns a project', async () => {
    const { call } = await connectTestClient();
    const r = await call('create_project', idea);
    expect(r.isError).toBe(false);
    expect(r.data.project).toMatchObject({ status: 'input', input: { name: 'Bakery site' } });
  });

  it('create_project: invalid input returns a validation error and saves nothing', async () => {
    const { call } = await connectTestClient();
    const r = await call('create_project', { ...idea, ideaText: 'too short' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/at least 30 characters/);
    expect((await call('list_projects')).data.projects).toHaveLength(0);
  });

  it('unknown project returns NOT_FOUND on every project tool', async () => {
    const { call } = await connectTestClient();
    for (const tool of [
      'get_raw_input',
      'extract_blueprint',
      'get_blueprint',
      'grill_next_question',
      'recommend_tool',
      'generate_prompt',
    ]) {
      const r = await call(tool, { projectId: 'prj_missing' });
      expect(r.isError, tool).toBe(true);
      expect(r.text, tool).toMatch(/NOT_FOUND/);
    }
  });

  it('enforces stage order: no Grill Up before the Blueprint is confirmed', async () => {
    const { call } = await connectTestClient();
    const { project } = (await call('create_project', idea)).data;
    await call('extract_blueprint', { projectId: project.id });
    const r = await call('grill_next_question', { projectId: project.id });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/INVALID_STATE/);
  });

  it('grill_answer: rejects empty answers and duplicates', async () => {
    const { call } = await connectTestClient();
    const { project } = (await call('create_project', idea)).data;
    await call('extract_blueprint', { projectId: project.id });
    await call('confirm_blueprint', { projectId: project.id, finalize: true });
    const { question } = (await call('grill_next_question', { projectId: project.id })).data;
    expect(
      (await call('grill_answer', { projectId: project.id, questionId: question.id, value: '  ' }))
        .text,
    ).toMatch(/VALIDATION/);
    await call('grill_answer', {
      projectId: project.id,
      questionId: question.id,
      value: 'Home, Order',
    });
    expect(
      (await call('grill_answer', { projectId: project.id, questionId: question.id, value: 'x' }))
        .text,
    ).toMatch(/CONFLICT/);
  });

  it('exposes resources and writes every call to the event log', async () => {
    const { client, call } = await connectTestClient();
    const { project } = (await call('create_project', idea)).data;
    await call('extract_blueprint', { projectId: project.id });
    const raw = await client.readResource({ uri: `project://${project.id}/raw-input` });
    expect(JSON.parse((raw.contents[0] as { text: string }).text).ideaText).toBe(idea.ideaText);
    const log = await client.readResource({ uri: `project://${project.id}/log` });
    const actions = JSON.parse((log.contents[0] as { text: string }).text).events.map(
      (e: any) => e.action,
    );
    expect(actions).toEqual(['create_project', 'extract_blueprint']);
  });
});
