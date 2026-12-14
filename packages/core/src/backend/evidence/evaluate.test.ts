import { backendContent } from '@go-ship/content';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { travel } from '../test-fixtures';
import { typedSample } from '../test-fixtures-typed';
import { applicationEvidence, type EvidenceInput } from './evaluate';
import { CHECKS_REPORTED_LABEL } from './readiness';
import { packOf, pgTapNames, snapshotOf, tapRun } from './test-evidence';

/*
 * C3-E exit criteria (plan §6 E) on the travel-typed Supabase pack: a complete run of unedited
 * files reports INV-1 and INV-2; an edited test → failed; a missing name → not_verified; a short
 * count → blocked; another revision → failed; a summary-only run → not_verified.
 */

const c = compileSample(typedSample(travel), 'supabase');
const { files, manifest } = packOf(c, 'supabase', backendContent.runtime);
const names = pgTapNames(files);
const TEST = 'supabase/tests/backend_contract.test.sql';

const run = (o: Partial<EvidenceInput> = {}) =>
  applicationEvidence({
    manifest,
    snapshot: snapshotOf(files),
    output: tapRun(names),
    source: { kind: 'pasted' },
    artifacts: 'validated',
    held: [],
    ...o,
  });
const state = (e: ReturnType<typeof run>, id: string) => e.rules.find((r) => r.id === id)?.state;
const edited = (path: string, f: (s: string) => string) =>
  snapshotOf(files.map((x) => (x.path === path ? { ...x, content: f(x.content) } : x)));

describe('C3-E application evidence (travel-typed, Supabase)', () => {
  it('the manifest binds both rules to named pgTAP cases and the revision', () => {
    expect(manifest.revisionTag).toBe('[goship r1]');
    expect(names).toContain('[goship r1] the database is at contract revision 1');
    expect(manifest.rules.map((r) => [r.id, r.generation])).toEqual([
      ['INV-1', 'bound'],
      ['INV-2', 'bound'],
    ]);
    expect(names.length).toBeGreaterThanOrEqual(manifest.tests);
  });

  it('a complete run of unedited files reports both rules; readiness says only what was reported', () => {
    const e = run();
    expect(e.binding).toMatchObject({ revision: 'match', outputRevision: 1 });
    expect(e.binding.files.every((f) => f.state === 'match')).toBe(true);
    expect(e.rules.map((r) => r.state)).toEqual(['reported', 'reported']);
    expect(e.readiness).toEqual({
      state: 'checks_reported',
      label: CHECKS_REPORTED_LABEL,
      open: [],
    });
    expect(JSON.stringify(e)).not.toMatch(/\bverified\b(?! by)|secure|production/i);
  });

  it('CRLF copies of the generated files still match', () => {
    const crlf = snapshotOf(
      files.map((f) => ({ ...f, content: f.content.replace(/\n/g, '\r\n') })),
    );
    expect(run({ snapshot: crlf }).rules.map((r) => r.state)).toEqual(['reported', 'reported']);
  });

  it('an edited generated test or migration → failed', () => {
    for (const path of [TEST, manifest.files.find((f) => f.role === 'migration')!.path]) {
      const e = run({
        snapshot: edited(
          path,
          (s) => `${s}
-- weakened`,
        ),
      });
      expect(e.binding.files.find((f) => f.path === path)?.state).toBe('edited');
      expect(state(e, 'INV-1')).toBe('failed');
      expect(e.readiness.state).toBe('blocked');
    }
  });

  it('a deleted generated file → failed; one Go Ship could not read → not counted against it', () => {
    const gone = snapshotOf(files.filter((f) => f.path !== TEST));
    expect(state(run({ snapshot: gone }), 'INV-2')).toBe('failed');
    const unread = { ...gone, skipped: 1 };
    const e = run({ snapshot: unread });
    expect(e.binding.files.find((f) => f.path === TEST)?.state).toBe('unread');
    expect(state(e, 'INV-2')).toBe('reported');
    expect(e.readiness.state).toBe('blocked');
  });

  it('a missing [INV-1] name → INV-1 not_verified; INV-2 is still reported', () => {
    const e = run({ output: tapRun(names, { drop: /never taken twice/ }) });
    expect(state(e, 'INV-1')).toBe('not_verified');
    expect(state(e, 'INV-2')).toBe('reported');
    expect(e.readiness.state).toBe('blocked');
  });

  it('a failing bound test → failed', () => {
    expect(state(run({ output: tapRun(names, { fail: /^\[INV-2\]/ }) }), 'INV-2')).toBe('failed');
  });

  it('a short count → blocked (fewer passed than the pack has)', () => {
    const plain = new Set(names.filter((n) => !n.startsWith('[')).slice(0, 5));
    const e = run({ output: tapRun(names.filter((n) => !plain.has(n))) });
    expect(e.output.passed).toBeLessThan(manifest.tests);
    expect(e.rules.map((r) => r.state)).toEqual(['reported', 'reported']);
    expect(e.readiness.open).toContain(
      `Only ${e.output.passed} test(s) passed; the pack has ${manifest.tests}.`,
    );
  });

  it('output from another revision → failed; output with no revision → not_verified', () => {
    const other = run({ output: tapRun(names).replace(/\[goship r1\]/g, '[goship r2]') });
    expect(other.binding).toMatchObject({ revision: 'mismatch', outputRevision: 2 });
    expect(other.rules.map((r) => r.state)).toEqual(['failed', 'failed']);
    const none = run({ output: tapRun(names, { drop: /^\[goship r1\]/ }) });
    expect(none.binding.revision).toBe('missing');
    expect(none.rules.map((r) => r.state)).toEqual(['not_verified', 'not_verified']);
  });

  it('a summary without test names → not_verified, with the command that names each test', () => {
    const e = run({ output: 'Files=2, Tests=60,  1 wallclock secs\nResult: PASS' });
    expect(e.output.level).toBe('summary');
    expect(e.rules.map((r) => r.state)).toEqual(['not_verified', 'not_verified']);
    expect(e.readiness.open.join('\n')).toContain(`-f ${TEST}`);
    expect(run({ output: '' }).output.level).toBe('none');
  });

  it('the SQL gate and held operations keep readiness blocked', () => {
    expect(run({ artifacts: 'not_validated' }).readiness.state).toBe('blocked');
    expect(run({ held: ['createBooking'] }).readiness.open[0]).toMatch(/^createBooking is held/);
  });

  it('a repository source is not read yet: not assessed, nothing reported', () => {
    const e = run({
      source: { kind: 'repository', provider: 'github', repository: 'o/r', commit: 'abc' },
    });
    expect(e.readiness.state).toBe('not_assessed');
    expect(e.rules.every((r) => r.state === 'not_verified')).toBe(true);
  });
});
