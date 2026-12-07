import type { SecurityManifest } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { matches, parseJunit, parseTap, withEvidence } from './evidence';
import { evidenceCounts } from './manifest';

/* C2-D: evidence comes from each case's own tests, never from a count. */

const manifest = (tests: string[][], unsupported = false): SecurityManifest => ({
  kind: 'goship-security-manifest',
  version: 1,
  revision: 1,
  compiler: 'test',
  cases: tests.map((t, i) => ({
    id: `G-${i}/allowed`,
    kind: 'allowed',
    grant: `G-${i}`,
    meaning: null,
    operation: 'placeOrder',
    entity: 'Order',
    action: 'create',
    scope: 'own',
    fields: 'all',
    expect: 'allow',
    probe: 'p',
    evidence: [
      unsupported && !t.length
        ? { stack: 'typescript', tests: [], status: 'unsupported', reason: 'no test' }
        : { stack: 'typescript', tests: t, status: 'generated' },
    ],
  })),
});

const JUNIT = `<testsuites><testsuite>
<testcase classname="tests/backend.test.ts" name="placeOrder &gt; creates a row for an allowed caller (201)" time="0.1"></testcase>
<testcase classname="tests/backend.test.ts" name="placeOrder &gt; refuses guests (401)"><failure message="x"/></testcase>
<testcase classname="tests/backend.test.ts" name="placeOrder &gt; creates a row — finish its rule"><skipped/></testcase>
<testcase classname="T" name="it listBarbers is held: no route serves it (404)"/>
</testsuite></testsuites>`;

describe('security evidence (C2-D)', () => {
  it('reads TAP and JUnit', () => {
    expect(parseTap('1..2\nok 1 - [G-1/allowed] a\nnot ok 2 - [G-1/no-role] b\n')).toEqual([
      { name: '[G-1/allowed] a', outcome: 'passed' },
      { name: '[G-1/no-role] b', outcome: 'failed' },
    ]);
    expect(parseJunit(JUNIT).map((r) => r.outcome)).toEqual([
      'passed',
      'failed',
      'skipped',
      'passed',
    ]);
  });

  it('matches by operation and title, with or without the Pest prefix', () => {
    const r = parseJunit(JUNIT);
    expect(matches('placeOrder > creates a row for an allowed caller (201)', r[0]!.name)).toBe(
      true,
    );
    expect(matches('otherOp > creates a row for an allowed caller (201)', r[0]!.name)).toBe(false);
    expect(matches('it listBarbers is held: no route serves it (404)', r[3]!.name)).toBe(true);
    expect(matches('[G-1/allowed]', 'ok [G-1/allowed] x')).toBe(true);
  });

  it('passed only when every listed test passed; failed, missing or skipped are not', () => {
    const m = manifest(
      [
        ['placeOrder > creates a row for an allowed caller (201)'],
        ['placeOrder > refuses guests (401)'],
        ['placeOrder > creates a row — finish its rule'],
        ['placeOrder > a test that was never generated'],
        [],
      ],
      true,
    );
    const merged = withEvidence(m, 'typescript', parseJunit(JUNIT));
    expect(merged.cases.map((k) => k.evidence[0]!.status)).toEqual([
      'executed-passed',
      'executed-failed',
      'not-executed',
      'not-executed',
      'unsupported',
    ]);
    expect(evidenceCounts(merged)).toMatchObject({ 'executed-passed': 1, unsupported: 1 });
  });

  it('leaves the evidence of other stacks alone', () => {
    const m = manifest([['placeOrder > refuses guests (401)']]);
    expect(withEvidence(m, 'laravel', parseJunit(JUNIT)).cases[0]!.evidence[0]!.status).toBe(
      'generated',
    );
  });
});
