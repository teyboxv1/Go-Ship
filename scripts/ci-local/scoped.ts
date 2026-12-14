// `pnpm ci:local --scoped` and `--plan`: the scope is chosen from this branch's diff against main
// (docs/local-testing.md, "Scoped verification"). The plan is decided on the worktree before the
// snapshot is made, from the same files the snapshot will contain.
import { readChanges, baseRef, type Changes } from './scope-changes';
import { classify, type Classification } from './scope-classify';
import { loadGraph } from './scope-graph';
import { planFor, type Plan } from './scope-plan';
import { join } from 'node:path';
import type { CheckResult } from './run-scoped';
import { SCOPE_LABEL } from './scope-areas';
import { buildEvidence, NOT_FULL, writeEvidence } from './scope-evidence';

export interface Scoped {
  changes: Changes;
  cls: Classification;
  plan: Plan;
}

export function prepare(home: string, base?: string, at?: string): Scoped {
  const changes = readChanges(home, baseRef(home, base), at);
  if (!changes.files.length)
    throw new Error(
      `nothing to verify: no change against ${changes.base} (merge base ${changes.mergeBase.slice(0, 10)})`,
    );
  const cls = classify(changes);
  const tree = changes.tree;
  const exists = (p: string) => tree.some((f) => f === p || f.startsWith(p));
  const plan = planFor({ cls, files: changes.files, graph: loadGraph(home), exists });
  return { changes, cls, plan };
}

export function printPlan({ changes, cls, plan }: Scoped): void {
  console.log(
    `\nChanged against ${changes.base} (merge base ${changes.mergeBase.slice(0, 10)}): ${changes.files.length} files`,
  );
  for (const s of cls.scopes)
    console.log(
      `  scope ${SCOPE_LABEL[s.scope]} — ${s.why} (${s.files.length} files: ${s.files.slice(0, 4).join(', ')}${s.files.length > 4 ? ', …' : ''})`,
    );
  if (plan.full) {
    console.log('\nFull CI required (pnpm ci:local --full):');
    for (const w of plan.fullWhy) console.log(`  - ${w}`);
    return;
  }
  console.log('\nChecks:');
  for (const c of plan.checks)
    console.log(
      `  ${c.blocked ? 'BLOCKED ' : c.manual ? 'MANUAL  ' : '        '}${c.label}${c.blocked ? ` (${c.blocked})` : ''}${c.pg ? ' [PostgreSQL 16]' : ''}`,
    );
  console.log('\nNot run (and why):');
  for (const x of plan.excluded) console.log(`  - ${x.label}: ${x.why}`);
}

/** Writes the evidence, prints the summary and sets the exit code of a scoped run. */
export function finishScoped(
  s: Scoped,
  r: CheckResult[],
  meta: Record<string, unknown>,
  logs: string,
) {
  const e = buildEvidence(s.changes, s.cls, s.plan, r, {
    snapshot: String(meta.snapshot ?? ''),
    dirty: meta.uncommittedChangesIncluded === true,
    workers: Number(meta.vitestWorkers ?? 0),
    secs: Number(meta.totalSeconds),
  });
  writeEvidence(logs, e);
  console.log('\n══ Local scoped verification ══');
  for (const c of e.checks)
    console.log(
      `${c.status.padEnd(7)} ${c.label}  ${c.secs.toFixed(0)} s  ${c.tests ?? c.why ?? ''}`,
    );
  console.log(`\n${e.verdict}: ${NOT_FULL}`);
  console.log(`Evidence: ${join(logs, 'scoped-evidence.md')} (and .json)`);
  if (e.verdict !== 'PASS') process.exitCode ||= 1;
}
