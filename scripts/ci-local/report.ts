// The end-of-run summary: one line per job with its counts read back from the job's log, and a
// JSON copy (.ci-local/summary.json) for comparing against a GitHub run.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { countsFrom } from './exec';

export interface Result {
  job: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  secs: number;
  log: string;
  why?: string;
}

export function report(results: Result[], meta: Record<string, unknown>, logs: string): void {
  const rows = results.map((r) => ({ ...r, counts: countsFrom(readFileSync(r.log, 'utf8')) }));
  console.log('\n══ Local CI summary ══');
  for (const r of rows) {
    const c = r.counts;
    console.log(
      `${r.status.padEnd(7)} ${r.job.padEnd(28)} ${r.secs.toFixed(0).padStart(5)} s  ${r.why ?? ''}`,
    );
    if (c.vitestFiles || c.vitestFailedFiles)
      console.log(
        `        vitest: ${c.vitestFiles} files passed, ${c.vitestFailedFiles} failed; ` +
          `${c.vitestTests} tests passed, ${c.vitestFailed} failed, ${c.vitestSkipped} skipped, ${c.vitestTodo} todo`,
      );
    if (c.pestPassed || c.pestFailed)
      console.log(
        `        Pest: ${c.pestPassed} tests passed, ${c.pestFailed} failed, ${c.pestTodo} todo`,
      );
    if (c.pgtapPass || c.pgtapFail)
      console.log(
        `        pgTAP: ${c.pgtapPass} suites passed, ${c.pgtapFail} failed; ` +
          `known gaps ${c.knownGaps}, no longer failing ${c.gapNoLongerFails}`,
      );
  }
  for (const [k, v] of Object.entries(meta)) console.log(`${k}: ${String(v)}`);
  writeFileSync(join(logs, 'summary.json'), JSON.stringify({ ...meta, jobs: rows }, null, 2));
}
