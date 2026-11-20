import { describe, expect, it } from 'vitest';
import { parseTestOutput } from './test-output';

/* S4: Build Check reads each stack's test output — never counts a test that did not run. */
describe('parseTestOutput for every stack', () => {
  it('reads a Vitest run with failures', () => {
    const out = [
      ' ❯ tests/backend.test.ts (44 tests | 2 failed)',
      '   × owner > a user never sees another user\'s rows',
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

  it('reads a passing Vitest run', () => {
    const out = ' Test Files  1 passed (1)\n      Tests  44 passed (44)\n';
    expect(parseTestOutput(out, 44)).toMatchObject({ format: 'vitest', passed: 44, failed: 0 });
  });

  it('reads Pest verbose output', () => {
    const out = [
      '  ✓ a user never sees another user\'s rows',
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
