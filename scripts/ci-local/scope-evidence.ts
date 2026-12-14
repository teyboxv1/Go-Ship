// The record of a scoped run, for the PR: commit, changed files, the scope and why, every check
// run with its result, every check left out with why. Written as .ci-local/scoped-evidence.json
// and .md. It always says it is NOT a full CI pass.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countsFrom } from './exec';
import type { CheckResult } from './run-scoped';
import { SCOPE_LABEL } from './scope-areas';
import type { Changes } from './scope-changes';
import type { Classification } from './scope-classify';
import type { Plan } from './scope-plan';

export const NOT_FULL =
  'Scoped verification: NOT a full CI pass. Only the checks below ran; the excluded ones did not.';

export interface Evidence {
  kind: 'scoped-verification';
  notice: string;
  verdict: 'PASS' | 'FAIL' | 'INCOMPLETE';
  commit: { head: string; snapshot: string; uncommittedChangesIncluded: boolean };
  base: { ref: string; mergeBase: string };
  changedFiles: { path: string; status: string }[];
  scopes: { scope: string; label: string; why: string; files: string[] }[];
  checks: (CheckResult & { tests?: string })[];
  excluded: { label: string; why: string }[];
  vitestWorkers: number;
  totalSeconds: number;
}

/**
 * FAIL when a check failed; INCOMPLETE when one could not run (BLOCKED) or nothing ran. A MANUAL
 * check (browser verification) does not change the verdict but is listed as pending: the agent
 * records its result in the PR.
 */
export const verdictOf = (r: CheckResult[]): Evidence['verdict'] =>
  r.some((c) => c.status === 'FAIL')
    ? 'FAIL'
    : r.some((c) => c.status === 'BLOCKED') || !r.some((c) => c.status === 'PASS')
      ? 'INCOMPLETE'
      : 'PASS';

const testsLine = (log?: string) => {
  if (!log) return undefined;
  const c = countsFrom(readFileSync(log, 'utf8'));
  return c.vitestFiles || c.vitestFailedFiles
    ? `${c.vitestFiles} files, ${c.vitestTests} tests passed, ${c.vitestFailed} failed, ${c.vitestSkipped} skipped`
    : undefined;
};

export function buildEvidence(
  ch: Changes,
  cls: Classification,
  plan: Plan,
  results: CheckResult[],
  meta: { snapshot: string; dirty: boolean; workers: number; secs: number },
): Evidence {
  return {
    kind: 'scoped-verification',
    notice: NOT_FULL,
    verdict: verdictOf(results),
    commit: { head: ch.head, snapshot: meta.snapshot, uncommittedChangesIncluded: meta.dirty },
    base: { ref: ch.base, mergeBase: ch.mergeBase },
    changedFiles: ch.files,
    scopes: cls.scopes.map((s) => ({ ...s, label: SCOPE_LABEL[s.scope] })),
    checks: results.map((r) => ({ ...r, tests: testsLine(r.log) })),
    excluded: plan.excluded,
    vitestWorkers: meta.workers,
    totalSeconds: meta.secs,
  };
}

export function markdown(e: Evidence): string {
  const rows = (xs: string[][]) => xs.map((r) => `| ${r.join(' | ')} |`).join('\n');
  return [
    `### Local scoped verification — ${e.verdict}`,
    '',
    `> ${e.notice}`,
    '',
    `- Commit: \`${e.commit.head}\`${e.commit.uncommittedChangesIncluded ? ` + uncommitted changes (snapshot \`${e.commit.snapshot}\`)` : ''}`,
    `- Base: \`${e.base.ref}\` (merge base \`${e.base.mergeBase.slice(0, 10)}\`)`,
    `- vitest workers: ${e.vitestWorkers}; total ${e.totalSeconds} s`,
    '',
    `**Changed files (${e.changedFiles.length}):** ${e.changedFiles.map((f) => `\`${f.path}\` (${f.status})`).join(', ')}`,
    '',
    '**Scope and why**',
    '',
    '| Scope | Why | Files |',
    '| --- | --- | --- |',
    rows(e.scopes.map((s) => [s.label, s.why, String(s.files.length)])),
    '',
    '**Checks run**',
    '',
    '| Result | Check | Time | Tests / note |',
    '| --- | --- | --- | --- |',
    rows(
      e.checks.map((c) => [c.status, c.label, `${c.secs.toFixed(0)} s`, c.tests ?? c.why ?? '']),
    ),
    '',
    '**Excluded, and why**',
    '',
    '| Not run | Why |',
    '| --- | --- |',
    rows(e.excluded.map((x) => [x.label, x.why])),
    '',
  ].join('\n');
}

export function writeEvidence(logs: string, e: Evidence): void {
  writeFileSync(join(logs, 'scoped-evidence.json'), JSON.stringify(e, null, 2));
  writeFileSync(join(logs, 'scoped-evidence.md'), markdown(e));
}
