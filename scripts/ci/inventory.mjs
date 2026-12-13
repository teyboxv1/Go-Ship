// Vitest inventory proof for ci-gate (CI only): every collected file ran exactly once across the
// fast job and the PGlite shards, each shard ran exactly its plan, and no report has a failure.
import { DB_TEST_SUFFIX, toRelative } from './db-shards.mjs';

function tally(report) {
  return {
    total: report.numTotalTests ?? 0,
    passed: report.numPassedTests ?? 0,
    failed: report.numFailedTests ?? 0,
    skipped: report.numPendingTests ?? 0,
    todo: report.numTodoTests ?? 0,
  };
}

/**
 * Every file Vitest collects runs exactly once across the fast job and the DB shards, each shard
 * ran exactly its plan, all shards reported, and no report has a failure.
 * @param {{ expected: {file: string}[], fast: object|null, shards: Map<number, {planned: object, report: object|null}>,
 *   count: number, root: string }} input
 */
export function checkInventory({ expected, fast, shards, count, root }) {
  const errors = [];
  const rel = (f) => toRelative(f, root);
  const expectedFiles = expected.map((e) => rel(e.file));
  const expectedDb = expectedFiles.filter((f) => f.endsWith(DB_TEST_SUFFIX)).sort();
  const seen = new Map();
  const totals = { files: 0, total: 0, passed: 0, failed: 0, skipped: 0, todo: 0 };
  const skippedCases = [];
  const add = (where, report) => {
    for (const t of report.testResults ?? []) {
      const f = rel(t.name);
      seen.set(f, [...(seen.get(f) ?? []), where]);
      if (t.status !== 'passed') errors.push(`${where}: ${f} ${t.status}`);
      for (const a of t.assertionResults ?? [])
        if (a.status === 'skipped' || a.status === 'pending' || a.status === 'todo')
          skippedCases.push(`${f} › ${a.fullName ?? a.title}`);
    }
    const t = tally(report);
    totals.files += (report.testResults ?? []).length;
    for (const k of ['total', 'passed', 'failed', 'skipped', 'todo']) totals[k] += t[k];
    if (t.failed > 0 || report.success === false)
      errors.push(`${where}: report not successful (${t.failed} failed)`);
  };
  if (!fast) errors.push('fast: Vitest report missing');
  else {
    add('fast', fast);
    for (const t of fast.testResults ?? [])
      if (rel(t.name).endsWith(DB_TEST_SUFFIX))
        errors.push(`fast: ran a DB test file ${rel(t.name)}`);
  }
  const plannedUnion = [];
  for (let i = 1; i <= count; i++) {
    const s = shards.get(i);
    if (!s?.planned) {
      errors.push(`pglite shard ${i}/${count}: plan missing`);
      continue;
    }
    if (s.planned.count !== count || s.planned.index !== i)
      errors.push(`pglite shard ${i}: plan is for ${s.planned.index}/${s.planned.count}`);
    if (JSON.stringify(s.planned.dbFiles) !== JSON.stringify(expectedDb))
      errors.push(
        `pglite shard ${i}: planned from a different DB file list than the fast job collected`,
      );
    plannedUnion.push(...s.planned.files);
    if (!s.report) {
      errors.push(`pglite shard ${i}/${count}: Vitest report missing`);
      continue;
    }
    add(`pglite ${i}/${count}`, s.report);
    const ran = (s.report.testResults ?? []).map((t) => rel(t.name)).sort();
    if (JSON.stringify(ran) !== JSON.stringify([...s.planned.files].sort()))
      errors.push(
        `pglite shard ${i}: ran ${ran.length} files, planned ${s.planned.files.length} (sets differ)`,
      );
  }
  for (const k of shards.keys())
    if (k < 1 || k > count) errors.push(`unexpected pglite shard ${k} (count ${count})`);
  if (JSON.stringify([...plannedUnion].sort()) !== JSON.stringify(expectedDb))
    errors.push(
      `pglite plans cover ${plannedUnion.length} files, Vitest collects ${expectedDb.length} DB files`,
    );
  for (const f of expectedFiles) {
    const where = seen.get(f) ?? [];
    if (where.length === 0) errors.push(`not run anywhere: ${f}`);
    else if (where.length > 1) errors.push(`run ${where.length} times (${where.join(', ')}): ${f}`);
  }
  const expectedSet = new Set(expectedFiles);
  for (const f of seen.keys())
    if (!expectedSet.has(f)) errors.push(`ran but not in Vitest's collected list: ${f}`);
  if (expectedFiles.length === 0) errors.push('Vitest collected no test files');
  return {
    errors,
    totals,
    expectedFiles: expectedFiles.length,
    expectedDb: expectedDb.length,
    skippedCases,
  };
}
