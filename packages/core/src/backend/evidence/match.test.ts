import type { ManifestRule } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import type { TestResult } from '../security/evidence';
import { isTest, matchRule } from './match';

/*
 * C3-F stable test identities: a missing test stays absent, a failing one failed, a skipped one
 * never counts, copies of a result never inflate a count, another test's result never stands in.
 */

const rule = (names: string[], min = 0): ManifestRule => ({
  id: 'INV-1',
  statement: 's',
  generation: 'bound',
  reason: 'r',
  tag: '[INV-1]',
  names,
  min,
});
const ok = (name: string): TestResult => ({ name, outcome: 'passed' });
const A = '[INV-1] a repeated email is refused';
const B = '[INV-1] the row lives';

describe('C3-F rule-test identity matching', () => {
  it('a test is its exact name, alone or after the runner prefix', () => {
    expect(isTest(A, A)).toBe(true);
    expect(isTest(A, `tests/db-rules.test.ts database rules > ${A}`)).toBe(true);
    expect(isTest(A, `${A} twice`)).toBe(false);
    expect(isTest('[INV-1] x', '[INV-10] x')).toBe(false);
  });

  it('every named test passed: all count', () => {
    expect(matchRule(rule([A, B]), [ok(A), ok(B)])).toMatchObject({ absent: [], passed: 2 });
  });

  it('a missing test is absent even when another tagged test passed twice', () => {
    const m = matchRule(rule([A, B]), [ok(A), ok(A), ok('[INV-1] something else')]);
    expect(m.absent).toEqual([B]);
  });

  it('a failing result fails the name, even next to a passing copy', () => {
    const m = matchRule(rule([A]), [ok(A), { name: A, outcome: 'failed' }]);
    expect(m.failed).toEqual([A]);
  });

  it('a skipped test never counts', () => {
    const m = matchRule(rule([A]), [{ name: A, outcome: 'skipped' }]);
    expect(m.skipped).toEqual([A]);
    expect(m.passed).toBe(0);
  });

  it('copies of one API test never make up a count; distinct ones do', () => {
    const copies = matchRule(rule([], 2), [ok('[INV-1] api'), ok('[INV-1] api')]);
    expect(copies.extra).toBe(1);
    const two = matchRule(rule([], 2), [ok('[INV-1] api 1'), ok('[INV-1] api 2')]);
    expect(two.extra).toBe(2);
  });

  it("an exact test is not also counted as an API test, and another rule's test never counts", () => {
    const m = matchRule(rule([A], 1), [ok(A), ok('[INV-2] other rule')]);
    expect(m).toMatchObject({ absent: [], extra: 0 });
  });
});
