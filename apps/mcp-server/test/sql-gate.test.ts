import { planBackend } from '@go-ship/services';
import { describe, expect, it } from 'vitest';
import { createSqlGate } from '../src/sql-gate/gate';
import { counted, planned } from './backend-helpers';
import { connectTestClient } from './client';

// The pgTAP subset the service sends as setup (enough for plan/ok here).
const TAP = `create or replace function plan(n int) returns text language sql as $$ select '1..' || n $$;
create or replace function ok(b boolean, d text) returns text language sql as $$ select case when b then 'ok - ' else 'not ok - ' end || d $$;`;

/* C0 task 7 (decision §10.1a): the SQL gate runs in the local MCP server only. */

describe('SQL gate (local MCP only)', () => {
  it('without a gate (the web app) the plan says not_validated, never a pass', async () => {
    const { call } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call);
    const plan = (await call('backend_plan', { projectId: id })).data;
    expect(plan.sqlValidation.status).toBe('not_validated');
    expect(plan.sqlValidation.reason).toMatch(/only in the local Go Ship MCP server/);
  });

  it('with the MCP gate: the real migration and pgTAP suite run in a child process, then come from the cache', async () => {
    const { call, ctx } = await connectTestClient(counted({ spec: 0, draft: 0 }));
    const id = await planned(call);
    let runs = 0;
    const gate = createSqlGate();
    const counting: typeof gate = (sql) => {
      runs++;
      return gate(sql);
    };
    const withGate = { ...ctx, sqlGate: counting };
    const first = await planBackend(withGate, { projectId: id });
    expect(first.sqlValidation).toMatchObject({ status: 'validated', failures: [] });
    expect(first.sqlValidation.reason).toMatch(/pgTAP checks passed/);
    const t = Date.now();
    const second = await planBackend(withGate, { projectId: id });
    expect(second.sqlValidation.status).toBe('validated');
    expect(Date.now() - t).toBeLessThan(500); // cached by revision + basis: no second database
    expect(runs).toBe(2);
  }, 60_000);

  it('C3-F: a TypeScript or Laravel contract runs its own migrations and database-rule cases', async () => {
    const gate = createSqlGate({ timeoutMs: 40_000 });
    for (const stack of ['typescript', 'laravel'] as const) {
      const { call, ctx } = await connectTestClient(counted({ spec: 0, draft: 0 }));
      const id = await planned(call, { tool: 'claude-code' });
      await call('tech_set_detail', { projectId: id, detailLevel: 'vibe-coder' });
      expect((await call('choose_backend_stack', { projectId: id, stack })).isError).toBe(false);
      const sent: Parameters<typeof gate>[0][] = [];
      const plan = await planBackend(
        {
          ...ctx,
          sqlGate: (sql) => {
            sent.push(sql);
            return gate(sql);
          },
        },
        { projectId: id },
      );
      expect(plan.contract.target).toBe(stack);
      expect(sent[0]!.migration).toMatch(/goship_revisions/);
      expect(sent[0]!.tests).toMatch(/\[goship r\d+\] the database is at contract revision/);
      expect(plan.sqlValidation, stack).toMatchObject({ status: 'validated', failures: [] });
    }
  }, 120_000);

  it('a migration that does not apply is failed, with the database error', async () => {
    const r = await createSqlGate()({
      key: 'bad',
      setup: '',
      migration: 'create table broken (',
      tests: 'select 1;',
    });
    expect(r.status).toBe('failed');
    expect(r.failures[0]).toMatch(/syntax error/);
  }, 60_000);

  it('a failing pgTAP check is failed and names the check', async () => {
    const r = await createSqlGate()({
      key: 'tap',
      setup: TAP,
      migration: 'create table public.t (id int);',
      tests: `select plan(1); select ok(false, 'deliberately false');`,
    });
    expect(r.status).toBe('failed');
    expect(r.failures.join('\n')).toMatch(/deliberately false/);
  }, 60_000);

  it('a timeout or a missing worker is not_validated, and is not cached', async () => {
    const slow = createSqlGate({ timeoutMs: 1 });
    expect((await slow({ key: 'k', setup: '', migration: '', tests: '' })).status).toBe(
      'not_validated',
    );
    const missing = createSqlGate({ worker: 'does-not-exist.ts' });
    expect((await missing({ key: 'k', setup: '', migration: '', tests: '' })).status).toBe(
      'not_validated',
    );
  }, 60_000);
});
