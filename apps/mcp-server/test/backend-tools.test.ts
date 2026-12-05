import { unzipForTests } from '../../../packages/core/src/export/unzip-for-tests';
import { downloadBackend, downloadPrompts } from '@go-ship/services';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

describe('Phase 2 — backend MCP tools and downloads (B4)', () => {
  it('backend_plan returns the contract and logs the call', async () => {
    const { call, ctx } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call);
    const r = await call('backend_plan', { projectId: id });
    expect(r.isError).toBe(false);
    expect(r.data.contract.target).toBe('supabase');
    expect(r.data.contract.validation.length).toBeGreaterThan(0);
    expect(r.data.history).toHaveLength(1);
    expect(ctx.repos.events.list(id).some((e) => e.action === 'plan_backend')).toBe(true);
  });

  it('generate_backend_prompt returns phases and files', async () => {
    const { call } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call);
    const r = await call('generate_backend_prompt', { projectId: id });
    expect(r.isError).toBe(false);
    expect(r.data.blocked).toEqual([]);
    expect(r.data.phases[0].markdown).toMatch(/^# Backend Phase 1 of \d+ — Database/);
    expect(r.data.files.map((f: { path: string }) => f.path)).toContain('docs/openapi.json');
  });

  it('rejects invalid input and unknown projects with clear errors', async () => {
    const { call } = await connectTestClient();
    const bad = await call('backend_plan', {});
    expect(bad.isError).toBe(true);
    const missing = await call('generate_backend_prompt', { projectId: 'prj_nope' });
    expect(missing.isError).toBe(true);
    expect(missing.text).toMatch(/NOT_FOUND/);
  });

  it('the backend ZIP has the README, phases in order and the files; the frontend ZIP is unchanged', async () => {
    const { call, ctx } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call);
    await call('generate_prompt', { projectId: id });
    const before = unzipForTests((await downloadPrompts(ctx, { projectId: id })).bytes);

    const zip = await downloadBackend(ctx, { projectId: id });
    expect(zip.filename).toMatch(/-backend\.zip$/);
    const paths = unzipForTests(zip.bytes).map((f) => f.path);
    expect(paths[0]).toBe('README.md');
    expect(paths.filter((p) => p.startsWith('backend-phases/'))[0]).toMatch(/^backend-phases\/01-/);
    expect(paths).toContain('supabase/migrations/20000101000011_goship_r1_baseline.sql');

    const after = unzipForTests((await downloadPrompts(ctx, { projectId: id })).bytes);
    expect(after).toEqual(before);
  });
});
