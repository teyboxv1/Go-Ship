import type { ApplicationEvidence, TestManifest } from '@go-ship/schemas';
import { parseTestOutput } from '../check/test-output';
import { parseJunit, parseTap, type TestResult } from '../security/evidence';
import { reportedRevision } from './manifest';

/*
 * C3-E: the per-test results of a pasted run. Only output that names each test (JUnit XML, or
 * TAP lines `ok 3 - [INV-1] …`) can be matched to the manifest; a summary ("Tests 44 passed")
 * says how many, never which, so it never moves a rule past not_verified.
 */

export interface ReadRun {
  level: ApplicationEvidence['output']['level'];
  results: TestResult[];
  /** Counts of a summary-only run (what it says, not what it proves). */
  summary: { passed: number; failed: number };
}

export function readRun(text: string | undefined): ReadRun {
  const t = (text ?? '').trim();
  if (!t) return { level: 'none', results: [], summary: { passed: 0, failed: 0 } };
  const results = /<testcase\b/.test(t) ? parseJunit(t) : parseTap(t);
  if (results.length) return { level: 'names', results, summary: { passed: 0, failed: 0 } };
  const s = parseTestOutput(t, 0);
  return { level: 'summary', results: [], summary: { passed: s.passed, failed: s.failed } };
}

/** The revision the run reports: this one, another one, or none. */
export function runRevision(
  results: TestResult[],
  revision: number,
): Pick<ApplicationEvidence['binding'], 'revision' | 'outputRevision'> {
  const seen = [...new Set(results.flatMap((r) => reportedRevision(r.name) ?? []))];
  const other = seen.find((r) => r !== revision);
  if (other !== undefined) return { revision: 'mismatch', outputRevision: other };
  return seen.length
    ? { revision: 'match', outputRevision: revision }
    : { revision: 'missing', outputRevision: null };
}

/** The command whose output names every test, per stack. */
export function namedRunCommand(m: TestManifest): string {
  if (m.stack === 'typescript')
    return '`npx vitest run tests --reporter=junit --outputFile=vitest-results.xml`, then paste vitest-results.xml';
  if (m.stack === 'laravel')
    return '`./vendor/bin/pest --log-junit pest-results.xml`, then paste pest-results.xml';
  const tests = m.files.filter((f) => f.role === 'test').map((f) => `-f ${f.path}`);
  return `\`psql "<DB URL from supabase status>" -At ${tests.join(' ')}\` (TAP lines that name each test), then paste its output`;
}
