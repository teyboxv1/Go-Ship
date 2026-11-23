import { describe, expect, it } from 'vitest';
import { parseTestOutput } from './test-output';

/* S4: Build Check reads each stack's test output — never counts a test that did not run. */
describe('parseTestOutput for every stack', () => {
  it('reads a Vitest run with failures', () => {
    const out = [
      ' ❯ tests/backend.test.ts (44 tests | 2 failed)',
      "   × owner > a user never sees another user's rows",
      ' FAIL  tests/backend.test.ts > rules > a booking slot is taken once',
      ' Test Files  1 failed (1)',
      '      Tests  2 failed | 41 passed | 1 todo (44)',
    ].join('\n');
    expect(parseTestOutput(out, 44)).toMatchObject({
      format: 'vitest',
      total: 44,
      passed: 41,
      failed: 2,
    });
    expect(parseTestOutput(out, 44).failures).toContain(
      "owner > a user never sees another user's rows",
    );
  });

  it('fails a run whose suites could not run, even when every test passed (S5 gap 35)', () => {
    const out = [
      '⎯⎯⎯⎯⎯⎯ Failed Suites 2 ⎯⎯⎯⎯⎯⎯⎯',
      '',
      ' FAIL  tests/backend.test.ts > verifyMobileCode',
      'Error: No test found in suite verifyMobileCode',
      ' FAIL  tests/backend.test.ts > signIn',
      'Error: No test found in suite signIn',
      '',
      ' Test Files  1 failed (1)',
      '      Tests  45 passed | 3 todo (48)',
    ].join('\n');
    const r = parseTestOutput(out, 48);
    expect(r).toMatchObject({ format: 'vitest', passed: 45, failed: 2 });
    expect(r.failures).toEqual([
      'tests/backend.test.ts > verifyMobileCode',
      'tests/backend.test.ts > signIn',
    ]);
  });

  it('counts each failed test once (S5 gap 33)', () => {
    const out = [
      "     × a user never sees another user's rows 14ms",
      '⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯',
      " FAIL  tests/backend.test.ts > listMyOrders > a user never sees another user's rows",
      ' Test Files  1 failed (1)',
      '      Tests  1 failed | 44 passed (45)',
    ].join('\n');
    const r = parseTestOutput(out, 45);
    expect(r.failed).toBe(1);
    expect(r.failures).toEqual([
      "tests/backend.test.ts > listMyOrders > a user never sees another user's rows",
    ]);
  });

  it('fails a test file that could not load', () => {
    const out =
      ' FAIL  tests/backend.test.ts [ tests/backend.test.ts ]\nError: Cannot find module\n Test Files  1 failed (1)\n      Tests  no tests\n';
    expect(parseTestOutput(out, 48).failed).toBe(1);
  });

  it('reads a passing Vitest run', () => {
    const out = ' Test Files  1 passed (1)\n      Tests  44 passed (44)\n';
    expect(parseTestOutput(out, 44)).toMatchObject({ format: 'vitest', passed: 44, failed: 0 });
  });

  it('reads Pest verbose output', () => {
    const out = [
      "  ✓ a user never sees another user's rows",
      '  ⨯ a booking slot is taken once',
      '  Tests:    1 failed, 42 passed (88 assertions)',
      '  Duration: 3.21s',
    ].join('\n');
    expect(parseTestOutput(out, 43)).toMatchObject({
      format: 'pest',
      total: 43,
      passed: 42,
      failed: 1,
      failures: ['a booking slot is taken once'],
    });
  });

  it('still reads pg_prove, TAP and JUnit', () => {
    expect(parseTestOutput('Files=1, Tests=3, Result: PASS', 3).format).toBe('pg_prove');
    expect(parseTestOutput('1..2\nok 1 - a\nok 2 - b', 2).format).toBe('tap');
    expect(parseTestOutput('<testsuite><testcase name="a"/></testsuite>', 1).format).toBe('junit');
  });
});
