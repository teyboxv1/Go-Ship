import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { marketplaceSellers } from '../test-fixtures-seller';
import { withoutHeld } from '../validate/holds';
import { compileSecurityTap } from './pgtap-security';
import { freshDb, sqlOf, tap, testEngine } from './test-db';

/*
 * C2-D: the generated security tests (supabase/tests/security.test.sql) of every sample and
 * confirmed-grant fixture on a real database (PGlite locally, Postgres 16 in CI): the shipped
 * migration (held operations left out, as every emitter does), then every tagged assertion.
 */

const CONTRACTS = [
  ...[...SAMPLES, marketplaceSellers].map((s) => ({ name: s.name, c: compileSample(s) })),
  ...GRANT_FIXTURES.map((fx) => ({
    name: fx.name,
    c: withConfirmedGrants(fx, compileSample(fx.sample)),
  })),
];

describe(`C2-D generated security tests (${testEngine()})`, () => {
  for (const { name, c } of CONTRACTS)
    it(`${name}: every generated security assertion passes`, async () => {
      const db = await freshDb();
      await db.exec(sqlOf(withoutHeld(c)).migration);
      const suite = compileSecurityTap(c);
      const lines = await tap(db, suite.sql.replace('create extension if not exists pgtap;', ''));
      expect(lines.filter((l) => !l.startsWith('ok'))).toEqual([]);
      expect(lines).toHaveLength(suite.assertions);
      // Every generated case has its own tagged assertion.
      for (const k of suite.cases.filter((x) => x.status === 'generated'))
        expect(lines.some((l) => l.includes(`[${k.id}]`))).toBe(true);
      await db.close();
    }, 120_000);
});
