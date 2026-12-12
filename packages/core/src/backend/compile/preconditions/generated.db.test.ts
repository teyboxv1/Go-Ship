import { describe, expect, it } from 'vitest';
import { SUPABASE_DEFAULTS } from '../../test-fixtures-bypass';
import { countSpec, reviewTestOnly, withPrecondition } from '../../test-fixtures-preconditions';
import { freshDb, sqlOf, tap, testEngine } from '../test-db';

/*
 * The generated Supabase suite of the test-only review compile (and synthetic variants): its
 * migration applies twice, and every pgTAP assertion passes, the [INV-n] precondition cases
 * included (PGlite locally, Postgres 16 in CI), except the one containment check the test-only
 * reviewer permission contradicts by design. The pack Go Ship ships for review has none of this.
 */

const CONTRACTS = [
  ['review (test only)', reviewTestOnly()],
  [
    'review, count <= 0 reject',
    withPrecondition(reviewTestOnly(), 'INV-2', countSpec('<=', 0, ['reject'])),
  ],
  ['review, count = 2 accept', withPrecondition(reviewTestOnly(), 'INV-2', countSpec('=', 2))],
] as const;

describe(`generated [INV-n] precondition cases (${testEngine()})`, { timeout: 60_000 }, () => {
  for (const [name, c] of CONTRACTS)
    it(`${name}: migration twice, every assertion passes`, async () => {
      const { migration, tests } = sqlOf(c);
      const db = await freshDb();
      try {
        await db.exec(SUPABASE_DEFAULTS);
        await db.exec(migration);
        await db.exec(migration);
        const lines = await tap(db, tests);
        // Only the C0 containment check the TEST-ONLY "Reviewer reads every Manuscript" permission
        // contradicts on purpose (fixture users A and B both hold Reviewer); every other passes.
        expect([
          ...new Set(
            lines.filter((l) => l.startsWith('not ok')).map((l) => l.replace(/^not ok \d+ - /, '')),
          ),
        ]).toEqual(["a user cannot see another user's manuscripts (have 1, want 0)"]);
        expect(lines.filter((l) => /\[INV-[25]\]/.test(l)).length).toBeGreaterThanOrEqual(8);
      } finally {
        await db.close();
      }
    });
});
