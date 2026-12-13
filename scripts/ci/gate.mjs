/* global process, console */
// The one required CI check (CI only). Runs with `if: always()` after every other job and fails
// unless every job the classification requires succeeded and the Vitest inventory is complete.
//
// Usage (in the workflow): NEEDS=${{ toJSON(needs) }}, DB_SHARD_COUNT, WORKSPACE (the runner's
// checkout path) and REPORTS_DIR (downloaded `vitest-*` artifacts) in the environment.
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkInventory } from './inventory.mjs';

/** Every job the gate expects in `needs`; a missing one is a failure, never a pass. */
export const ALL_JOBS = [
  'changes',
  'fast',
  'pglite',
  'postgres',
  'typescript',
  'laravel',
  'marketing',
  'docs',
];
const FULL_JOBS = ['fast', 'pglite', 'postgres', 'typescript', 'laravel', 'marketing'];

/** Which jobs this run had to pass, from the classifier's job (fail-closed to full). */
export function requiredJobs(changes) {
  const reasons = [];
  const ok = changes?.result === 'success' && changes?.outputs?.classifier_ok === 'true';
  const mode = ok ? changes.outputs.mode : 'full';
  if (!ok)
    reasons.push(
      `classifier did not succeed (job ${changes?.result ?? 'missing'}, classifier_ok ${changes?.outputs?.classifier_ok ?? 'missing'}): full set required, gate fails`,
    );
  const required = new Set(['changes']);
  if (mode === 'full') FULL_JOBS.forEach((j) => required.add(j));
  else if (mode === 'marketing') required.add('marketing');
  else if (mode !== 'docs') {
    reasons.push(`unknown mode "${mode}": full set required`);
    FULL_JOBS.forEach((j) => required.add(j));
  }
  if (ok && changes.outputs.docs_changed === 'true') required.add('docs');
  return { mode, classifierOk: ok, required, reasons };
}

/** Errors for required jobs that did not succeed and for any job that ran and did not succeed. */
export function evaluateJobs(needs, required) {
  const errors = [];
  const rows = [];
  for (const job of ALL_JOBS) {
    const result = needs?.[job]?.result;
    const isRequired = required.has(job);
    rows.push({ job, required: isRequired, result: result ?? 'missing' });
    if (result === undefined) errors.push(`${job}: missing from the gate's needs`);
    else if (isRequired && result !== 'success') errors.push(`${job}: required but ${result}`);
    else if (!isRequired && result !== 'skipped' && result !== 'success')
      errors.push(`${job}: not required, but it ran and ended ${result}`);
  }
  return { errors, rows };
}

function readJson(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

function loadReports(dir) {
  const fastDir = join(dir, 'vitest-fast');
  const shards = new Map();
  if (existsSync(dir))
    for (const name of readdirSync(dir)) {
      const m = /^vitest-pglite-(\d+)$/.exec(name);
      if (m)
        shards.set(Number(m[1]), {
          planned: readJson(join(dir, name, 'planned.json')),
          report: readJson(join(dir, name, 'report.json')),
        });
    }
  return {
    expected: readJson(join(fastDir, 'expected-files.json')),
    fast: readJson(join(fastDir, 'report.json')),
    shards,
  };
}

function main() {
  const needs = JSON.parse(process.env.NEEDS ?? '{}');
  const count = Number(process.env.DB_SHARD_COUNT);
  const out = [];
  const { mode, required, reasons } = requiredJobs(needs.changes);
  const errors = [...reasons.filter((r) => r.startsWith('classifier') || r.startsWith('unknown'))];
  out.push(
    `### ci-gate — classification \`${mode}\``,
    ...reasons.map((r) => `- ${r}`),
    '',
    '| job | required | result |',
    '| --- | --- | --- |',
  );
  const jobs = evaluateJobs(needs, required);
  for (const r of jobs.rows) out.push(`| ${r.job} | ${r.required ? 'yes' : 'no'} | ${r.result} |`);
  errors.push(...jobs.errors);
  if (required.has('fast') && required.has('pglite')) {
    if (!Number.isInteger(count) || count < 1)
      errors.push(`DB_SHARD_COUNT invalid: ${process.env.DB_SHARD_COUNT}`);
    else {
      const loaded = loadReports(process.env.REPORTS_DIR ?? 'reports');
      if (!loaded.expected)
        errors.push('fast: expected-files.json missing (cannot prove the inventory)');
      else {
        const inv = checkInventory({
          ...loaded,
          count,
          root: process.env.WORKSPACE ?? process.cwd(),
        });
        errors.push(...inv.errors);
        const t = inv.totals;
        out.push(
          '',
          `Inventory: ${inv.expectedFiles} files collected (${inv.expectedDb} DB in ${count} shards), ${t.files} files reported; cases ${t.total} = ${t.passed} passed + ${t.skipped} skipped + ${t.todo} todo + ${t.failed} failed.`,
        );
        if (inv.skippedCases.length)
          out.push(
            `Skipped cases (${inv.skippedCases.length}):`,
            ...inv.skippedCases.map((c) => `- ${c}`),
          );
      }
    }
  }
  out.push(
    '',
    errors.length ? `**FAIL** (${errors.length}):` : '**PASS**',
    ...errors.map((e) => `- ${e}`),
  );
  console.log(out.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n');
  process.exit(errors.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
