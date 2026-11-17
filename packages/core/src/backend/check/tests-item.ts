import type { BackendCheckItem, TestRun } from '@go-ship/schemas';
import { item } from './item';

/** The imported pgTAP run. Nothing imported = not verified; never assumed to pass. */
export function testsItem(t: TestRun): BackendCheckItem {
  const base = {
    id: 'pgtap-results',
    title: '`supabase test db` passes',
    phase: 'data' as const,
    evidence: 'imported' as const,
  };
  if (t.source === 'none')
    return item({
      ...base,
      status: 'not_verified',
      detail: 'No test output was provided, so nothing is verified yet.',
      fix: 'Run `supabase test db` and paste the whole output into Go Ship.',
    });
  if (t.format === 'unknown')
    return item({
      ...base,
      status: 'not_verified',
      detail: 'Go Ship could not read the pasted output.',
      fix: 'Paste the full output of `supabase test db` (TAP), or a JUnit XML report.',
    });
  if (t.failed)
    return item({
      ...base,
      status: 'failed',
      detail: `${t.failed} of ${t.total} tests failed: ${t.failures.slice(0, 5).join('; ')}`,
      fix: `Make these tests pass without changing the tests: ${t.failures.slice(0, 8).join('; ')}.`,
    });
  if (t.passed < t.expected)
    return item({
      ...base,
      status: 'warning',
      detail: `${t.passed} tests passed, but Go Ship compiled ${t.expected}. Were tests removed?`,
      fix: 'Restore supabase/tests/backend_contract.test.sql from the backend pack and run the tests again.',
    });
  return item({
    ...base,
    status: 'passed',
    detail: `${t.passed} tests passed (imported ${t.format} output).`,
  });
}
