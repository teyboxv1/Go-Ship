import { backendContent } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { travel } from '../test-fixtures';
import { typedSample } from '../test-fixtures-typed';
import { applicationEvidence } from './evaluate';
import { junitRun, packOf, snapshotOf } from './test-evidence';

/*
 * C3-E on the own-server stacks: their suites build test names from contract.json, so the
 * manifest binds a rule by its tag and the fewest tests a run reports for it. A skipped or todo
 * bound test never counts (plan §10.4); the revision comes from the revision test's name.
 */

const NAMES = {
  typescript: [
    '[goship r1] revision check > refuses to serve (503) when the database ledger is at another revision',
    'createBooking > creates a row for an allowed caller (201)',
    '[INV-1] createBooking: never takes more than is left (422); a refused write takes nothing',
    '[INV-1] a write that skips the API (a hand-written route) is refused too',
    '[INV-2] bookings.total is always the flights value, on every path, and never changes',
  ],
  laravel: [
    'it [goship r1] refuses to serve (503) when the database ledger is at another revision',
    'it [INV-1] a write that skips the API (a hand-written route) is refused too',
    'it [INV-1] two connections race for the last unit; exactly one takes it',
    'it [INV-2] bookings.total is always the flights value, on every path, and never changes',
  ],
};

describe.each(['typescript', 'laravel'] as const)('C3-E application evidence (%s)', (stack) => {
  const { files, manifest } = packOf(
    compileSample(typedSample(travel), stack),
    stack,
    backendContent.runtime,
  );
  const names = NAMES[stack];
  const ev = (output: string, snapshot = snapshotOf(files)) =>
    applicationEvidence({
      manifest,
      snapshot,
      output,
      source: { kind: 'pasted' },
      artifacts: 'not_validated',
      held: [],
    });

  it('binds INV-1 and INV-2 by tag; pins tests, migrations and contract.json', () => {
    expect(manifest.rules.map((r) => [r.id, r.generation, r.min])).toEqual([
      ['INV-1', 'bound', 1],
      ['INV-2', 'bound', 1],
    ]);
    expect(new Set(manifest.files.map((f) => f.role))).toEqual(
      new Set(['test', 'migration', 'contract']),
    );
  });

  it('a JUnit run of every bound test reports both rules', () => {
    const e = ev(junitRun(names));
    expect(e.binding.revision).toBe('match');
    expect(e.rules.map((r) => r.state)).toEqual(['reported', 'reported']);
    // Own-server stacks have no SQL gate yet, so readiness stays blocked on that alone.
    expect(e.readiness.open).toEqual([expect.stringMatching(/were not validated/)]);
  });

  it('a skipped bound test → not_verified; a failing one → failed', () => {
    expect(ev(junitRun(names, { skip: /\[INV-2\]/ })).rules[1]!.state).toBe('not_verified');
    expect(ev(junitRun(names, { fail: /\[INV-1\]/ })).rules[0]!.state).toBe('failed');
  });

  it('an edited contract.json (what the tests and runtime read) → failed', () => {
    const path = manifest.files.find((f) => f.role === 'contract')!.path;
    const snap = snapshotOf(
      files.map((f) =>
        f.path === path ? { ...f, content: f.content.replace('"INV-1"', '"X"') } : f,
      ),
    );
    expect(ev(junitRun(names), snap).rules.map((r) => r.state)).toEqual(['failed', 'failed']);
  });

  it('a Vitest / Pest summary is not per-test evidence', () => {
    const summary =
      stack === 'typescript'
        ? ' Test Files  1 passed (1)\n      Tests  12 passed (12)'
        : '  Tests:    11 passed (22 assertions)';
    const e = ev(summary);
    expect(e.output.level).toBe('summary');
    expect(e.rules.every((r) => r.state === 'not_verified')).toBe(true);
    expect(e.readiness.open.join('\n')).toMatch(/junit/i);
  });
});
