import type { BackendPhaseId, ProjectSnapshot, ToolProfile } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { allowsGuestCheckout } from '../../prompt/conflicts';
import { capabilityProfile } from '../capabilities';
import { compileBackendFiles, compilePgTap } from '../compile';
import { compileContract } from '../contract';
import { selectTarget } from '../select-target';
import { barber, travel, type Sample } from '../test-fixtures';
import { validateContract } from '../validate';
import { parseTestOutput, runBackendCheck } from './run';

const lovable = { name: 'Lovable', backend: { targets: ['supabase'] } } as unknown as ToolProfile;
const PHASES: BackendPhaseId[] = ['data', 'operations', 'flows', 'hardening', 'connect'];

function setup(s: Sample) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  const contract = validateContract(
    compileContract({
      spec: s.spec,
      caps,
      selection: selectTarget(caps, lovable, null),
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
  const shipped = compileBackendFiles(contract);
  const testCount = compilePgTap(contract).assertions;
  const passingTap = [
    '1..' + testCount,
    ...Array.from({ length: testCount }, (_, n) => `ok ${n + 1} - t${n + 1}`),
  ].join('\n');
  const snap = (extra: { path: string; content: string }[] = []): ProjectSnapshot => ({
    files: [...shipped, ...extra],
    dependencies: {},
    skipped: 0,
    truncated: false,
  });
  const check = (phase: number, snapshot: ProjectSnapshot, testOutput?: string) =>
    runBackendCheck({
      id: 'bc_1',
      projectId: 'prj_1',
      projectName: s.name,
      toolName: 'Claude Code',
      contract,
      revision: 1,
      phases: PHASES.map((id) => ({ id, title: id, summary: '', markdown: `# ${id}` })),
      shipped,
      testCount,
      snapshot,
      phase,
      testOutput,
      now: '2026-11-16T00:00:00Z',
    });
  return { contract, testCount, passingTap, snap, check };
}

describe('parseTestOutput', () => {
  it('reads raw TAP, pg_prove summaries and JUnit; nothing pasted is not a pass', () => {
    expect(parseTestOutput('1..2\nok 1 - a\nnot ok 2 - b', 2)).toMatchObject({
      format: 'tap',
      passed: 1,
      failed: 1,
      planned: 2,
      failures: ['2 - b'],
    });
    expect(
      parseTestOutput(
        './supabase/tests/x.test.sql .. ok\nAll tests successful.\nFiles=1, Tests=44,  0 wallclock secs\nResult: PASS',
        44,
      ),
    ).toMatchObject({ format: 'pg_prove', total: 44, passed: 44, failed: 0 });
    const fail =
      '# Failed test 3: "a user cannot see another user\'s orders"\n# Looks like you failed 2 tests of 44\nx.test.sql .. Failed 2/44 subtests\nFiles=1, Tests=44\nResult: FAIL';
    expect(parseTestOutput(fail, 44)).toMatchObject({ format: 'pg_prove', failed: 2, passed: 42 });
    expect(
      parseTestOutput(
        '<testsuite><testcase name="a"/><testcase name="b"><failure/></testcase></testsuite>',
        2,
      ),
    ).toMatchObject({ format: 'junit', passed: 1, failures: ['b'] });
    expect(parseTestOutput('', 5)).toMatchObject({ source: 'none', total: 0 });
    expect(parseTestOutput('it worked trust me', 5)).toMatchObject({
      source: 'imported',
      format: 'unknown',
      total: 0,
    });
  });
});

describe('runBackendCheck', () => {
  it('never passes a phase whose tests did not run', () => {
    const { snap, check } = setup(barber);
    const c = check(1, snap());
    expect(c.passed).toBe(false);
    expect(c.items.find((x) => x.id === 'pgtap-results')).toMatchObject({
      status: 'not_verified',
      evidence: 'imported',
    });
    expect(c.counts.failed).toBe(0);
  });

  it('passes phase 1 with the files in place and all compiled tests passing; later checks are not applicable', () => {
    const { snap, check, passingTap } = setup(barber);
    const c = check(1, snap(), passingTap);
    expect(c.passed).toBe(true);
    expect(
      c.items.filter((x) => x.phase === 'connect').every((x) => x.status === 'not_applicable'),
    ).toBe(true);
    expect(c.fixPrompt).toMatch(/Continue with the next phase/);
  });

  it('fails on failed tests, removed tests, secrets in the client and disabled RLS', () => {
    const { snap, check, testCount } = setup(barber);
    expect(
      check(1, snap(), `1..${testCount}\nok 1 - a\nnot ok 2 - b`).items.find(
        (x) => x.id === 'pgtap-results',
      )!.status,
    ).toBe('failed');
    expect(
      check(1, snap(), 'ok 1 - only one').items.find((x) => x.id === 'pgtap-results')!.status,
    ).toBe('warning');
    const bad = check(
      1,
      snap([
        {
          path: 'src/lib/supabase.ts',
          content: 'createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY)',
        },
        {
          path: 'supabase/migrations/0002_fix.sql',
          content: 'alter table public.appointments disable row level security;',
        },
      ]),
    );
    expect(
      bad.items
        .filter((x) => x.status === 'failed')
        .map((x) => x.id)
        .sort(),
    ).toEqual(['no-secrets-in-client', 'rls-kept']);
    expect(bad.fixPrompt).toMatch(/^# Backend fix pass — Phase 1/);
  });

  it('operations: TODO functions must be redefined in a new migration', () => {
    const { snap, check, passingTap } = setup(travel);
    expect(check(2, snap(), passingTap).items.find((x) => x.id === 'todos-finished')!.status).toBe(
      'failed',
    );
    const done = snap([
      {
        path: 'supabase/migrations/0002_rules.sql',
        content:
          'create or replace function public."create_booking"(payload jsonb, idempotency_key text default null) returns jsonb as $$ ... $$;',
      },
    ]);
    expect(check(2, done, passingTap).items.find((x) => x.id === 'todos-finished')!.status).toBe(
      'passed',
    );
  });

  it('connect: services must call the real operations with idempotency keys', () => {
    const { snap, check, passingTap } = setup(travel);
    const before = check(5, snap(), passingTap);
    expect(before.items.find((x) => x.id === 'adapters-real')!.status).toBe('failed');
    const wired = snap([
      {
        path: 'supabase/migrations/0002_rules.sql',
        content: 'create or replace function public.create_booking(',
      },
      {
        path: 'supabase/functions/handle_payment_webhook/index.ts',
        content: 'verifyWebhook(signature)',
      },
      { path: 'src/services/flight.ts', content: "supabase.from('flights').select('*')" },
      {
        path: 'src/services/booking.ts',
        content: "supabase.rpc('create_booking', { payload, idempotency_key: key })",
      },
    ]);
    const after = check(5, wired, passingTap);
    expect(after.counts.failed).toBe(0);
    expect(after.items.find((x) => x.id === 'rate-limits')).toMatchObject({
      status: 'not_verified',
      evidence: 'manual',
    });
    expect(after.passed).toBe(true);
  });
});
