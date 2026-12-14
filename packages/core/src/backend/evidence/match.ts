import type { ManifestRule } from '@go-ship/schemas';
import type { TestResult } from '../security/evidence';

/*
 * C3-F: a rule's tests matched to a run by identity. A test name is an identity: a result is the
 * test when its name is exactly the manifest's name, alone (TAP) or after the runner's file and
 * describe prefix (JUnit). Results are grouped by name, so a test reported twice counts once, and
 * a name with any failing result is failed. Each manifest name takes its own result: one result
 * never stands for two tests. Tests the suite names only at run time (`min`, the TypeScript and
 * Laravel API cases) are counted as distinct passing names carrying the rule's tag, beyond the
 * exact names: copies of one name or another rule's test cannot make up the count.
 */

export interface RuleMatch {
  /** Names (exact or tagged) with a failing result. */
  failed: string[];
  /** Exact names with no passing result. */
  absent: string[];
  /** Exact or tagged names that only skipped (todo, skip). */
  skipped: string[];
  /** Distinct passing tagged names beyond the exact ones. */
  extra: number;
  passed: number;
}

/** Is `result` the runner's name of the test named `name`? */
export const isTest = (name: string, result: string) =>
  result === name || result.endsWith(` ${name}`) || result.endsWith(`>${name}`);

type Outcome = TestResult['outcome'];

function byName(results: TestResult[]): Map<string, Outcome> {
  const out = new Map<string, Outcome>();
  for (const r of results) {
    const was = out.get(r.name);
    // failed beats passed beats skipped: a repeated name never hides a failure.
    if (!was || r.outcome === 'failed' || (r.outcome === 'passed' && was === 'skipped'))
      out.set(r.name, r.outcome);
  }
  return out;
}

export function matchRule(r: ManifestRule, results: TestResult[]): RuleMatch {
  const runs = byName(results);
  const claimed = new Set<string>();
  const failed: string[] = [];
  const absent: string[] = [];
  const skipped: string[] = [];
  for (const n of r.names) {
    const hit = [...runs.keys()].find((k) => !claimed.has(k) && isTest(n, k));
    if (!hit) {
      absent.push(n);
      continue;
    }
    claimed.add(hit);
    const o = runs.get(hit)!;
    if (o === 'failed') failed.push(n);
    else if (o === 'skipped') skipped.push(n);
  }
  let extra = 0;
  for (const [name, o] of runs) {
    if (claimed.has(name) || !name.includes(r.tag)) continue;
    if (o === 'failed') failed.push(name);
    else if (o === 'skipped') skipped.push(name);
    else extra += 1;
  }
  const passed = r.names.length - absent.length - failed.length - skipped.length + extra;
  return { failed, absent, skipped, extra, passed: Math.max(0, passed) };
}
