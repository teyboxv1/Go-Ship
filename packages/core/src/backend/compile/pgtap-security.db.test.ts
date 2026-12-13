import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { marketplaceSellers } from '../test-fixtures-seller';
import { workshop } from '../test-fixtures-effects';
import { typedSample } from '../test-fixtures-typed';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { againstKnownGaps, KNOWN_SECURITY_GAPS } from '../security/known-gaps';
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
  // C3-D1 (plan §4, §9.8): every typed fixture, and workshop, under its generated security suite
  // (the Supabase policy gaps of facility and workshop are an exact ledger: security/known-gaps).
  ...[...SAMPLES, ...UNFAMILIAR, workshop].map((s) => ({
    name: `${s.name}-typed`,
    c: compileSample(typedSample(s)),
  })),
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
      // The shim's finish() repeats each failed line: one result per assertion.
      const results = [...new Set(lines.filter((l) => /^(not )?ok\b/.test(l)))];
      const failed = results
        .filter((l) => !l.startsWith('ok'))
        .map((l) => /\[([^\]]+)\]/.exec(l)?.[1] ?? l);
      expect(againstKnownGaps(name, failed)).toEqual({ unexpected: [], missing: [] });
      expect(results).toHaveLength(suite.assertions);
      // Every generated case has its own tagged assertion.
      for (const k of suite.cases.filter((x) => x.status === 'generated'))
        expect(lines.some((l) => l.includes(`[${k.id}]`))).toBe(true);
      // R-D: a former gap Supabase cannot run stays unsupported, for exactly its recorded reason.
      for (const gone of KNOWN_SECURITY_GAPS[name]?.notExecuted ?? []) {
        const k = suite.cases.find((x) => x.id === gone.id);
        expect([k?.status, k?.reason]).toEqual(['unsupported', gone.reason]);
      }
      await db.close();
    }, 120_000);
});
