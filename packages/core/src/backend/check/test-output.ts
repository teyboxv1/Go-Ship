import type { TestRun } from '@go-ship/schemas';

const num = (re: RegExp, s: string) => {
  const m = re.exec(s);
  return m ? Number(m[1]) : null;
};

/** JUnit XML: one <testcase> per test, <failure>/<error> inside the failed ones. */
function junit(text: string): Omit<TestRun, 'source' | 'expected'> {
  const cases = [...text.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)];
  const failures = cases
    .filter((c) => /<(failure|error)\b/.test(c[3] ?? ''))
    .map((c) => /name="([^"]*)"/.exec(c[1] ?? '')?.[1] ?? 'unnamed test');
  return {
    format: 'junit',
    total: cases.length,
    passed: cases.length - failures.length,
    failed: failures.length,
    planned: null,
    failures,
  };
}

/**
 * pg_prove summary (what `supabase test db` prints): "Files=1, Tests=44 … Result: PASS", or on
 * failure "# Failed test 3: …", "Failed 2/44 subtests", "Result: FAIL".
 */
function pgProve(text: string): Omit<TestRun, 'source' | 'expected'> {
  const total = num(/\bTests=(\d+)/, text) ?? num(/of (\d+)\s*$/m, text) ?? 0;
  const failures = [...text.matchAll(/^#\s*Failed test (\d+)(?::\s*"?(.*?)"?)?\s*$/gm)].map(
    (m) => `${m[1]}${m[2] ? ` - ${m[2]}` : ''}`,
  );
  const failed =
    num(/Failed:\s*(\d+)\)/, text) ??
    num(/Failed (\d+)\/\d+ subtests/, text) ??
    num(/Looks like you failed (\d+) tests?/, text) ??
    (/Result:\s*FAIL/.test(text) ? Math.max(1, failures.length) : failures.length);
  return {
    format: 'pg_prove',
    total,
    passed: Math.max(0, total - failed),
    failed,
    planned: total || null,
    failures,
  };
}

/** Raw TAP lines (`ok 3 - …`, `not ok 4 - …`, `1..44`). */
function tap(text: string): Omit<TestRun, 'source' | 'expected'> {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const oks = lines.filter((l) => /^ok\b/.test(l));
  const notOks = lines.filter((l) => /^not ok\b/.test(l));
  return {
    format: 'tap',
    total: oks.length + notOks.length,
    passed: oks.length,
    failed: notOks.length,
    planned: num(/^\s*1\.\.(\d+)\s*$/m, text),
    failures: notOks.map((l) => l.replace(/^not ok\s*/, '')),
  };
}

const count = (re: RegExp, s: string) => num(re, s) ?? 0;

/**
 * Vitest (`npx vitest run tests`) or Pest (`./vendor/bin/pest`) summary:
 * "Tests  3 failed | 41 passed (44)" / "Tests:    2 failed, 42 passed (88 assertions)".
 * Failed tests come from the "FAIL …" / "× …" / "⨯ …" lines. Skipped and todo tests never pass.
 */
function summary(text: string, format: 'vitest' | 'pest'): Omit<TestRun, 'source' | 'expected'> {
  const line =
    format === 'vitest'
      ? (/^\s*Tests\s+(?!Files).*$/m.exec(text)?.[0] ?? '')
      : (/^\s*Tests:\s+.*$/m.exec(text)?.[0] ?? '');
  const passed = count(/(\d+)\s+passed/, line);
  const testsFailed = count(/(\d+)\s+failed/, line);
  const other = count(/(\d+)\s+(?:skipped|todo|risky|incomplete|pending)/, line);
  // A suite that cannot run ("No test found in suite", an import error) fails the run too, even
  // when every test that ran passed: Vitest prints it as "Failed Suites 2" / "Test Files 1 failed".
  const suites = count(/Failed Suites\s+(\d+)/, text);
  const files = count(/^\s*Test Files\s+(\d+)\s+failed/m, text);
  const broken = suites || (testsFailed ? 0 : files);
  const failed = testsFailed + broken;
  const total = passed + failed + other;
  return { format, total, passed, failed, planned: total || null, failures: failureNames(text) };
}

/**
 * One name per failed test or suite. Vitest lists each failure twice (`× name 14ms` and
 * `FAIL file > suite > name`): a × name already covered by a FAIL line is not counted again.
 */
function failureNames(text: string): string[] {
  const clean = (s: string) => s.replace(/\s+\d+(?:\.\d+)?m?s$/, '').trim();
  const pick = (re: RegExp) =>
    [...new Set([...text.matchAll(re)].map((m) => clean(m[1]!)))].filter(
      (f) => !/^Tests?\b/.test(f),
    );
  const full = pick(/^\s*FAIL(?:ED)?\s+(.+?)\s*$/gm);
  const short = pick(/^\s*(?:×|⨯|✗)\s+(.+?)\s*$/gm).filter(
    (s) => !full.some((f) => f === s || f.endsWith(` > ${s}`)),
  );
  return [...full, ...short];
}

/**
 * Reads pasted test output. Nothing is assumed: no output, or output Go Ship cannot read, gives a
 * run with zero tests, which the check reports as `not_verified` — never as passed.
 */
export function parseTestOutput(text: string | undefined, expected: number): TestRun {
  const t = (text ?? '').trim();
  if (!t)
    return {
      source: 'none',
      format: 'unknown',
      total: 0,
      passed: 0,
      failed: 0,
      planned: null,
      expected,
      failures: [],
    };
  const r = /<testsuites?\b|<testcase\b/.test(t)
    ? junit(t)
    : /\bTests=\d+|Result:\s*(PASS|FAIL)|subtests/.test(t)
      ? pgProve(t)
      : /^\s*Test Files\s/m.test(t)
        ? summary(t, 'vitest')
        : /^\s*Tests:\s+.*(passed|failed)/m.test(t)
          ? summary(t, 'pest')
          : tap(t);
  return r.total
    ? { source: 'imported', expected, ...r }
    : { source: 'imported', expected, ...r, format: 'unknown' };
}
