import type { BackendCheckItem, TestRun } from '@go-ship/schemas';
import { item } from './item';

export interface TestsHow {
  /** What the user runs. */
  command: string;
  /** What Go Ship can read from it. */
  formats: string;
  /** The generated test file(s) to restore when tests went missing. */
  tests: string;
}

const SUPABASE: TestsHow = {
  command: 'supabase test db',
  formats: 'the full output of `supabase test db` (TAP), or a JUnit XML report',
  tests: 'supabase/tests/backend_contract.test.sql',
};

/**
 * The imported test run (pgTAP, Vitest or Pest). Nothing imported = not verified; never assumed
 * to pass. The id stays `pgtap-results` for every stack: Build Check keys on it.
 */
export function testsItem(t: TestRun, how: TestsHow = SUPABASE): BackendCheckItem {
  const base = {
    id: 'pgtap-results',
    title: `\`${how.command}\` passes`,
    phase: 'data' as const,
    evidence: 'imported' as const,
  };
  if (t.source === 'none')
    return item({
      ...base,
      status: 'not_verified',
      detail: 'No test output was provided, so nothing is verified yet.',
      fix: `Run \`${how.command}\` and paste the whole output into Go Ship.`,
    });
  if (t.format === 'unknown')
    return item({
      ...base,
      status: 'not_verified',
      detail: 'Go Ship could not read the pasted output.',
      fix: `Paste ${how.formats}.`,
    });
  if (t.failed)
    return item({
      ...base,
      status: 'failed',
      detail: `${t.failed} of ${t.total} tests failed: ${t.failures.slice(0, 5).join('; ')}`,
      fix: `Make these tests pass without changing the tests: ${t.failures.slice(0, 8).join('; ')}.`,
    });
  // C3-E: fewer passing tests than the pack has is a failure (tests were removed or not run).
  if (t.passed < t.expected)
    return item({
      ...base,
      status: 'failed',
      detail: `${t.passed} tests passed, but Go Ship compiled ${t.expected}. Were tests removed?`,
      fix: `Restore ${how.tests} from the backend pack and run the tests again.`,
    });
  return item({
    ...base,
    status: 'passed',
    detail: `${t.passed} tests passed (imported ${t.format} output).`,
  });
}
