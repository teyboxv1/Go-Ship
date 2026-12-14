import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { describe, expect, it } from 'vitest';
import { withoutHeld } from '../validate/holds';
import { releaseRuns } from '../test-release-matrix';
import { emitterFor } from '.';
import { invariantPlan, type InvArtifact } from '../compile/invariants';
import { disable, withReference } from '../compile/invariants/test-disable';
import { serverGateJob, type GateJob } from './db-rule-gate';

/** The kinds the own-server suite tests (capacity and derived have their API cases). */
const OWN_SERVER_KINDS = ['check', 'exclusion', 'immutable', 'reference', 'transition', 'unique'];

/*
 * C3-F: the own-server database-rule suite passes on the stack's own migrations for every release
 * fixture (PGlite), and fails when a rule's artifact is removed (mutation, generator assurance).
 */

async function run(job: GateJob, mutate = (m: string) => m) {
  const db = await PGlite.create({ extensions: { btree_gist } });
  try {
    await db.exec(job.setup);
    try {
      await db.exec(mutate(job.migration));
    } catch (e) {
      return [`migration: ${(e as Error).message}`];
    }
    const rows = (await db.exec(job.tests)).flatMap((r) => r.rows.flatMap(Object.values));
    return rows.filter((v): v is string => typeof v === 'string' && /^(not )?ok\b/.test(v));
  } finally {
    await db.close();
  }
}

/** Its `sessions` table collides with Better Auth's and Laravel's `sessions`: the gate must fail it. */
const COLLIDES = new Set(['huddle-typed']);

const runs = releaseRuns().filter((r) => !r.name.includes('unfamiliar'));

describe('C3-F own-server database-rule suite (pglite)', () => {
  for (const stack of ['typescript', 'laravel'] as const)
    for (const r of runs)
      it(`${stack} ${r.name}: every [INV-n] case passes on the stack's migrations`, async () => {
        const c = withoutHeld(r.contract);
        const job = serverGateJob(c, stack, emitterFor(stack)!.files(c, 1), 1);
        const lines = await run(job);
        if (COLLIDES.has(r.name)) {
          // Pre-existing (not C3-F): a contract table named like a sign-in or framework table.
          expect(lines).toEqual([expect.stringMatching(/^migration: /)]);
          return;
        }
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.filter((l) => l.startsWith('not ok'))).toEqual([]);
      }, 120_000);

  // Generator assurance (C3-F): for each database kind, on each own-server stack, the first
  // artifact the suite covers is switched off after the migration and its own case must fail.
  for (const stack of ['typescript', 'laravel'] as const) {
    const picks = new Map<string, { name: string; job: GateJob; a: InvArtifact }>();
    const extra = [{ name: 'review+reference', contract: withReference() }];
    for (const r of [...runs.filter((x) => !COLLIDES.has(x.name)), ...extra]) {
      const c = withoutHeld(r.contract);
      const job = serverGateJob(c, stack, emitterFor(stack)!.files(c, 1), 1);
      for (const a of invariantPlan(c).artifacts)
        if (!picks.has(a.kind) && a.ids.some((i) => job.tests.includes(`[${i}]`)))
          picks.set(a.kind, { name: r.name, job, a });
    }
    it(`${stack}: every database kind has a mutation`, () => {
      expect([...picks.keys()].sort()).toEqual(OWN_SERVER_KINDS);
    });
    for (const [kind, { name, job, a }] of picks)
      it(`${stack} mutation ${kind} (${name} ${a.name}): its [INV-n] case fails`, async () => {
        const lines = await run(job, (m) => `${m}\n${disable(a)}`);
        const own = lines.filter(
          (l) => a.ids.some((i) => l.includes(`[${i}]`)) && !l.includes(' carries goship:'),
        );
        expect(own.length).toBeGreaterThan(0);
        expect(own.filter((l) => l.startsWith('not ok')).length).toBeGreaterThan(0);
      }, 120_000);
  }
});
