import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

/** Writes files into a fresh temp folder, like the user copying the backend pack into their app. */
function project(files: { path: string; content: string }[]) {
  const root = mkdtempSync(join(tmpdir(), 'goship-backend-'));
  writeFileSync(
    join(root, 'package.json'),
    '{"name":"app","dependencies":{"@supabase/supabase-js":"2"}}',
  );
  for (const f of files) {
    mkdirSync(dirname(join(root, f.path)), { recursive: true });
    writeFileSync(join(root, f.path), f.content);
  }
  return root;
}

describe('Phase 2 — check_backend (B5)', () => {
  it('reports not_verified without test output, and passes phase 1 only with passing tests', async () => {
    const { call, ctx } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call);
    const pack = (await call('generate_backend_prompt', { projectId: id })).data;
    const shipped = pack.files.filter((f: { path: string }) => f.path.startsWith('supabase/'));
    const root = project(shipped);

    const first = await call('check_backend', { projectId: id, projectRoot: root });
    expect(first.isError).toBe(false);
    expect(first.data.check.passed).toBe(false);
    const tests = first.data.check.items.find((x: { id: string }) => x.id === 'pgtap-results');
    expect(tests).toMatchObject({ status: 'not_verified', evidence: 'imported' });

    const sql: string = shipped.find((f: { path: string }) => f.path.includes('/tests/')).content;
    const n = Number(/select plan\((\d+)\)/.exec(sql)![1]);
    const output = `1..${n}\n${Array.from({ length: n }, (_, k) => `ok ${k + 1} - t`).join('\n')}`;
    const second = await call('check_backend', {
      projectId: id,
      projectRoot: root,
      testOutput: output,
    });
    expect(second.data.check.passed).toBe(true);
    expect(second.data.check.fixPrompt).toMatch(/Continue with the next phase/);
    expect(ctx.repos.backendChecks.lastPassedPhase(id)).toBe(1);
    expect(ctx.repos.events.list(id).filter((e) => e.action === 'check_backend')).toHaveLength(2);
  });

  it('frontend check_build no longer calls Supabase out of scope once a backend is planned', async () => {
    const { call } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call);
    await call('generate_prompt', { projectId: id });
    const root = project([
      { path: 'src/app/page.tsx', content: 'export default function Page() { return null; }' },
    ]);
    const scope = async () =>
      (
        await call('check_build', { projectId: id, projectRoot: root, phase: 1 })
      ).data.check.findings.filter((f: { category: string }) => f.category === 'scope').length;
    expect(await scope()).toBeGreaterThan(0);
    await call('backend_plan', { projectId: id });
    expect(await scope()).toBe(0);
  });

  it('rejects bad input and a project without a backend plan', async () => {
    const { call } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    expect((await call('check_backend', { projectId: 'prj_x' })).isError).toBe(true);
    const id = await planned(call);
    const r = await call('check_backend', { projectId: id, projectRoot: project([]) });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/INVALID_STATE: Plan the backend/);
  });
});
