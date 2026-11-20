import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/*
 * S4: backend_plan and generate_backend_prompt name the stack Go Ship chose and that stack's test
 * command, for each stack; a technical user can switch stacks and the next plan honours it.
 */
const CASES = [
  { stack: 'supabase', prefer: 'supabase', cmd: 'supabase test db', file: 'supabase/migrations/' },
  { stack: 'typescript', prefer: 'typescript', cmd: 'npx vitest run tests', file: 'server/' },
  { stack: 'laravel', prefer: 'laravel', cmd: './vendor/bin/pest', file: 'app/GoShip/' },
] as const;

const pathsOf = (files: { path: string }[]) => files.map((f) => f.path);

describe('backend MCP tools are stack-aware (S4)', () => {
  for (const c of CASES)
    it(`${c.stack}: backend_plan and generate_backend_prompt name the stack and its tests`, async () => {
      const { call } = await connectTestClient(counted({ spec: 0, draft: 0 }));
      const id = await planned(call, { tool: 'claude-code', prefer: c.prefer });

      const plan = await call('backend_plan', { projectId: id });
      expect(plan.isError).toBe(false);
      expect(plan.data.contract.target).toBe(c.stack);
      expect(plan.data.stack.target).toBe(c.stack);
      expect(plan.data.stack.label).toMatch(/\w/);
      expect(plan.data.stack.reasons.length).toBeGreaterThan(0);
      expect(plan.data.stack.testCommand).toContain(c.cmd);
      expect(plan.data.stack.canChange).toBe(false);

      const pack = await call('generate_backend_prompt', { projectId: id });
      expect(pack.isError).toBe(false);
      expect(pack.data.blocked).toEqual([]);
      expect(pack.data.stack.target).toBe(c.stack);
      expect(pathsOf(pack.data.files).some((p) => p.startsWith(c.file))).toBe(true);
      const last = pack.data.phases.at(-1);
      expect(last.id).toBe('deploy');
      expect(last.markdown).toMatch(/Optional/);
      expect(pack.data.phases.map((p: { markdown: string }) => p.markdown).join('\n')).toContain(
        c.cmd,
      );
    });

  it('a technical user switches the stack; a non-technical user cannot', async () => {
    const { call } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call, { tool: 'claude-code' });
    expect((await call('backend_plan', { projectId: id })).data.stack.target).toBe('supabase');

    const refused = await call('choose_backend_stack', { projectId: id, stack: 'laravel' });
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(/INVALID_STATE/);

    await call('tech_set_detail', { projectId: id, detailLevel: 'vibe-coder' });
    const before = await call('backend_plan', { projectId: id });
    expect(before.data.stack.canChange).toBe(true);
    expect(before.data.stack.options.map((o: { target: string }) => o.target)).toContain('laravel');

    const chosen = await call('choose_backend_stack', { projectId: id, stack: 'laravel' });
    expect(chosen.isError).toBe(false);
    const after = await call('backend_plan', { projectId: id });
    expect(after.data.contract.target).toBe('laravel');
    expect(after.data.stack.testCommand).toContain('pest');
    // The Technical Blueprint stays confirmed, so the frontend prompt still works.
    expect((await call('generate_prompt', { projectId: id })).isError).toBe(false);
  });
});
