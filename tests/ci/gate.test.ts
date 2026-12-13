import { describe, expect, it } from 'vitest';
import { evaluateJobs, requiredJobs } from '../../scripts/ci/gate.mjs';
import { checkInventory } from '../../scripts/ci/inventory.mjs';

type Result = 'success' | 'failure' | 'cancelled' | 'skipped';
const changes = (mode: string, docs = false, ok = true, result: Result = 'success') => ({
  result,
  outputs:
    result === 'success' ? { mode, classifier_ok: String(ok), docs_changed: String(docs) } : {},
});
const run = (overrides: Record<string, unknown>, ch = changes('full')) => {
  const needs: Record<string, unknown> = {
    changes: ch,
    fast: { result: 'success' },
    pglite: { result: 'success' },
    postgres: { result: 'success' },
    typescript: { result: 'success' },
    laravel: { result: 'success' },
    marketing: { result: 'success' },
    docs: { result: 'skipped' },
    ...overrides,
  };
  for (const [k, v] of Object.entries(needs)) if (v === undefined) delete needs[k];
  const req = requiredJobs(needs.changes as never);
  const { errors } = evaluateJobs(needs, req.required);
  return {
    errors: [...req.reasons.filter((r: string) => r.startsWith('classifier')), ...errors],
    req,
  };
};
const skippedFull = {
  fast: { result: 'skipped' },
  pglite: { result: 'skipped' },
  postgres: { result: 'skipped' },
  typescript: { result: 'skipped' },
  laravel: { result: 'skipped' },
};

describe('ci-gate job evaluation', () => {
  it('full: all pass', () => expect(run({}).errors).toEqual([]));

  it('full: a failed shard (matrix job), postgres, typescript or laravel fails the gate', () => {
    for (const job of ['pglite', 'postgres', 'typescript', 'laravel', 'fast', 'marketing'])
      expect(run({ [job]: { result: 'failure' } }).errors, job).toEqual([
        `${job}: required but failure`,
      ]);
  });

  it('full: a cancelled, skipped or missing required job fails the gate', () => {
    expect(run({ postgres: { result: 'cancelled' } }).errors).toEqual([
      'postgres: required but cancelled',
    ]);
    expect(run({ laravel: { result: 'skipped' } }).errors).toEqual([
      'laravel: required but skipped',
    ]);
    expect(run({ typescript: undefined }).errors).toEqual([
      "typescript: missing from the gate's needs",
    ]);
  });

  it('classifier failure: gate fails and the full set is still required', () => {
    const r = run({}, changes('', false, false, 'failure'));
    expect(r.req.mode).toBe('full');
    expect(r.errors[0]).toMatch(/classifier did not succeed/);
    const flagged = run({}, changes('full', false, false));
    expect(flagged.errors[0]).toMatch(/classifier did not succeed/);
    expect(
      run({ pglite: { result: 'skipped' } }, changes('', false, false, 'failure')).errors,
    ).toContain('pglite: required but skipped');
  });

  it('docs only: only changes + docs required; skipped engine jobs are authorized', () => {
    const r = run(
      { ...skippedFull, marketing: { result: 'skipped' }, docs: { result: 'success' } },
      changes('docs', true),
    );
    expect(r.errors).toEqual([]);
    expect([...r.req.required].sort()).toEqual(['changes', 'docs']);
    expect(
      run(
        { ...skippedFull, marketing: { result: 'skipped' }, docs: { result: 'failure' } },
        changes('docs', true),
      ).errors,
    ).toEqual(['docs: required but failure']);
    expect(
      run(
        { ...skippedFull, marketing: { result: 'skipped' }, docs: { result: 'skipped' } },
        changes('docs', true),
      ).errors,
    ).toEqual(['docs: required but skipped']);
  });

  it('marketing only (and marketing + docs)', () => {
    expect(run({ ...skippedFull }, changes('marketing')).errors).toEqual([]);
    expect(
      run({ ...skippedFull, marketing: { result: 'failure' } }, changes('marketing')).errors,
    ).toEqual(['marketing: required but failure']);
    const withDocs = run(
      { ...skippedFull, docs: { result: 'success' } },
      changes('marketing', true),
    );
    expect(withDocs.errors).toEqual([]);
    expect([...withDocs.req.required].sort()).toEqual(['changes', 'docs', 'marketing']);
  });

  it('mixed (engine + docs): full set plus docs', () => {
    const r = run({ docs: { result: 'success' } }, changes('full', true));
    expect(r.errors).toEqual([]);
    expect(r.req.required.size).toBe(8);
    expect(run({ docs: { result: 'skipped' } }, changes('full', true)).errors).toEqual([
      'docs: required but skipped',
    ]);
  });

  it('a job that was not required but ran and failed still fails the gate', () => {
    expect(
      run(
        {
          ...skippedFull,
          marketing: { result: 'skipped' },
          postgres: { result: 'failure' },
          docs: { result: 'success' },
        },
        changes('docs', true),
      ).errors,
    ).toEqual(['postgres: not required, but it ran and ended failure']);
  });

  it('a cancelled classifier is a failure', () => {
    expect(
      run({ ...skippedFull }, changes('', false, false, 'cancelled')).errors.length,
    ).toBeGreaterThan(1);
  });
});

const root = '/w';
const file = (f: string, status = 'passed', cases = ['passed']) => ({
  name: `${root}/${f}`,
  status,
  assertionResults: cases.map((s, i) => ({ status: s, fullName: `case ${i}` })),
});
const report = (results: ReturnType<typeof file>[]) => ({
  success: results.every((r) => r.status === 'passed'),
  numTotalTests: results.reduce((t, r) => t + r.assertionResults.length, 0),
  numPassedTests: results.reduce(
    (t, r) => t + r.assertionResults.filter((a) => a.status === 'passed').length,
    0,
  ),
  numFailedTests: results.reduce(
    (t, r) => t + r.assertionResults.filter((a) => a.status === 'failed').length,
    0,
  ),
  numPendingTests: results.reduce(
    (t, r) => t + r.assertionResults.filter((a) => a.status === 'skipped').length,
    0,
  ),
  numTodoTests: 0,
  testResults: results,
});
const db = ['a.db.test.ts', 'b.db.test.ts', 'c.db.test.ts'];
const expected = ['u.test.ts', ...db].map((f) => ({ file: `${root}/${f}` }));
const plan = (index: number, files: string[]) => ({
  count: 2,
  index,
  dbFiles: [...db].sort(),
  files,
});
const good = () => ({
  expected,
  fast: report([file('u.test.ts')]),
  shards: new Map([
    [
      1,
      {
        planned: plan(1, ['a.db.test.ts', 'c.db.test.ts']),
        report: report([file('a.db.test.ts'), file('c.db.test.ts', 'passed', ['skipped'])]),
      },
    ],
    [2, { planned: plan(2, ['b.db.test.ts']), report: report([file('b.db.test.ts')]) }],
  ]),
  count: 2,
  root,
});

describe('ci-gate inventory', () => {
  it('complete inventory passes and counts cases and skips', () => {
    const r = checkInventory(good());
    expect(r.errors).toEqual([]);
    expect(r.totals).toMatchObject({ files: 4, total: 4, passed: 3, skipped: 1 });
    expect(r.skippedCases).toEqual(['c.db.test.ts › case 0']);
  });

  it('a failing shard report fails', () => {
    const g = good();
    g.shards.set(2, {
      planned: plan(2, ['b.db.test.ts']),
      report: report([file('b.db.test.ts', 'failed', ['failed'])]),
    });
    expect(checkInventory(g).errors).toEqual(
      expect.arrayContaining(['pglite 2/2: b.db.test.ts failed']),
    );
  });

  it('an incomplete shard matrix fails', () => {
    const g = good();
    g.shards.delete(2);
    const errors = checkInventory(g).errors;
    expect(errors).toContain('pglite shard 2/2: plan missing');
    expect(errors).toContain('not run anywhere: b.db.test.ts');
    const h = good();
    h.shards.set(2, { planned: plan(2, ['b.db.test.ts']), report: null as never });
    expect(checkInventory(h).errors).toContain('pglite shard 2/2: Vitest report missing');
  });

  it('a file run twice, a file never run, or a DB file in the fast job fails', () => {
    const g = good();
    g.fast = report([file('u.test.ts'), file('b.db.test.ts')]);
    const errors = checkInventory(g).errors;
    expect(errors).toContain('fast: ran a DB test file b.db.test.ts');
    expect(errors.some((e: string) => e.startsWith('run 2 times'))).toBe(true);
    const h = good();
    h.fast = report([]);
    expect(checkInventory(h).errors).toContain('not run anywhere: u.test.ts');
  });

  it('a shard that ran something other than its plan fails', () => {
    const g = good();
    g.shards.set(2, { planned: plan(2, ['b.db.test.ts']), report: report([]) });
    expect(checkInventory(g).errors).toEqual(
      expect.arrayContaining(['pglite shard 2: ran 0 files, planned 1 (sets differ)']),
    );
  });
});
