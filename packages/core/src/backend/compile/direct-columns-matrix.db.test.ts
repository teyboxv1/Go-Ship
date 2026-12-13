import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { deskBoth, deskSolo, deskWriters } from '../test-fixtures-desk';
import { withConfirmedGrants } from '../test-fixtures-grants';
import type { Rev } from '../migrate/types';
import { ownerColumn } from '../resolve';
import { emitterFor } from '../stacks';
import { freshDb, testEngine } from './test-db';
import {
  APPS,
  appNamed,
  columnRights,
  migrated,
  states,
  surface,
  tableRights,
} from './test-direct-db';

/*
 * R-D access matrix: for all 12 sample applications, with grants proposed (containment) and with
 * every grant confirmed, the database's own privilege catalog must show exactly the expected write
 * surface for the API roles. The expectation is stated here from the contract (the inputs of the
 * non-held operations that write a table directly, within confirmed grant fields), not taken from
 * the compiler under test.
 */

describe(`R-D access matrix (${testEngine()})`, () => {
  for (const s of APPS)
    for (const { state, c } of states(s))
      it(`${s.name} (${state}): writes only what direct operations accept`, async () => {
        const db = await migrated(c);
        const rows = await surface(db, c);
        if (process.env.R_D_MATRIX)
          for (const r of rows.filter((x) => x.granted.length || x.expected.length))
            process.stderr.write(
              `MATRIX ${s.name} ${state} ${r.table} ${r.action} ${r.granted.join(',') || '-'}\n`,
            );
        expect(rows.filter((r) => r.granted.join() !== r.expected.join())).toEqual([]);
        for (const p of ['INSERT', 'UPDATE'] as const) {
          // No table-level write, which would cover every column; guests write nothing directly.
          expect(await tableRights(db, 'authenticated', p)).toEqual([]);
          expect(await tableRights(db, 'anon', p)).toEqual([]);
          expect([...(await columnRights(db, 'anon', p)).keys()]).toEqual([]);
        }
        await db.close();
      }, 120_000);

  // Several roles writing one table directly (the cross-actor fixtures), all confirmed.
  for (const fx of [deskBoth, deskSolo, deskWriters])
    it(`${fx.name}: each actor's columns only (catalog = per-actor rule)`, async () => {
      const c = withConfirmedGrants(fx, compileSample(fx.sample));
      const db = await migrated(c);
      expect((await surface(db, c)).filter((r) => r.granted.join() !== r.expected.join())).toEqual(
        [],
      );
      await db.close();
    }, 120_000);

  it('an existing application keeps no wider grant after its next revision (r1 → r2 delta)', async () => {
    for (const name of ['facility', 'clinic', 'workshop']) {
      const { c } = states(appNamed(name))[0]!;
      const supabase = emitterFor('supabase')!;
      const migrationsOf = (n: number, history: Rev[]) =>
        supabase
          .files(c, n, undefined, { history, held: [] })
          .filter((f) => f.path.startsWith('supabase/migrations/'));
      const r1 = migrationsOf(1, []).find((f) => f.path.endsWith('_goship_r1_baseline.sql'))!;
      const delta = migrationsOf(2, [{ revision: 1, contract: c, held: [] }]).find((f) =>
        f.path.endsWith('_goship_r2.sql'),
      )!;
      const db = await freshDb();
      await db.exec(r1.content);
      // The r1 database as main generated it before R-D: every caller-settable column granted.
      for (const e of c.entities) {
        const cols = e.fields
          .filter((f) => f.column !== 'id' && !f.serverOnly)
          .filter((f) => !(e.owner.via === 'self' && f.column === ownerColumn(e)))
          .map((f) => `"${f.column}"`)
          .join(', ');
        if (cols)
          await db.exec(
            `grant insert (${cols}), update (${cols}) on public."${e.table}" to authenticated;`,
          );
      }
      await db.exec(delta.content);
      const rows = await surface(db, c);
      expect(rows.filter((r) => r.granted.join() !== r.expected.join())).toEqual([]);
      const ledger = await db.query<{ n: number }>(
        'select max(revision) as n from public.goship_revisions',
      );
      expect(Number(ledger.rows[0]!.n)).toBe(2);
      await db.close();
    }
  }, 120_000);
});
