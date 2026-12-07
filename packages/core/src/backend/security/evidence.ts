import type { SecurityEvidence, SecurityManifest } from '@go-ship/schemas';

/*
 * C2-D: what CI saw, merged into a security manifest. A case is `executed-passed` only when every
 * test it lists ran and passed; a listed test that failed makes it `executed-failed`; one that
 * did not run (absent, skipped, todo) makes it `not-executed`. Unsupported cases stay so. No
 * total ever stands in for a case.
 */

export interface TestResult {
  /** The runner's full name of the test (describe path and title; TAP description). */
  name: string;
  outcome: 'passed' | 'failed' | 'skipped';
}

const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** TAP lines (`ok 3 - [id] text`, `not ok …`). */
export function parseTap(text: string): TestResult[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const m = /^(not )?ok \d+( - (.*))?$/.exec(line.trim());
    return m
      ? [{ name: m[3] ?? '', outcome: m[1] ? ('failed' as const) : ('passed' as const) }]
      : [];
  });
}

/** JUnit XML testcases (vitest, Pest): `classname name`, failed on <failure>/<error>. */
export function parseJunit(xml: string): TestResult[] {
  const out: TestResult[] = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const attrs = m[1]!;
    const attr = (k: string) => decode(new RegExp(`\\b${k}="([^"]*)"`).exec(attrs)?.[1] ?? '');
    const body = m[3] ?? '';
    const outcome = /<(failure|error)\b/.test(body)
      ? 'failed'
      : /<skipped\b/.test(body)
        ? 'skipped'
        : 'passed';
    out.push({ name: `${attr('classname')} ${attr('name')}`, outcome });
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[`’]/g, "'").replace(/\s+/g, ' ');

/** Does a runner's test name match a manifest test id (`op > [it ]title`, or `[case id]`)? */
export function matches(id: string, name: string): boolean {
  const n = norm(name);
  if (id.startsWith('[')) return n.includes(norm(id));
  const [scope, title] = id.includes(' > ') ? id.split(' > ', 2) : ['', id];
  const t = norm(title!).replace(/^it /, '');
  return n.endsWith(t) && (!scope || n.includes(norm(scope!)));
}

function statusOf(e: SecurityEvidence, results: TestResult[]): SecurityEvidence {
  if (e.status === 'unsupported') return e;
  const seen = e.tests.map((id) => results.filter((r) => matches(id, r.name)));
  if (seen.some((r) => r.some((x) => x.outcome === 'failed')))
    return { ...e, status: 'executed-failed' };
  if (seen.some((r) => !r.some((x) => x.outcome === 'passed')))
    return { ...e, status: 'not-executed', reason: 'a listed test did not run' };
  return { ...e, status: 'executed-passed' };
}

/** The manifest with the evidence of one stack's run filled in. */
export function withEvidence(
  m: SecurityManifest,
  stack: SecurityEvidence['stack'],
  results: TestResult[],
): SecurityManifest {
  return {
    ...m,
    cases: m.cases.map((k) => ({
      ...k,
      evidence: k.evidence.map((e) => (e.stack === stack ? statusOf(e, results) : e)),
    })),
  };
}
