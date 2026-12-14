import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { SAMPLES } from '../../test-fixtures';
import { workshop } from '../../test-fixtures-effects';
import { typedSample } from '../../test-fixtures-typed';
import { UNFAMILIAR } from '../../test-fixtures-unfamiliar';
import { freshDb, sqlOf, tap, testEngine } from '../test-db';
import { invariantPlan, type InvArtifact } from '.';
import { disable, withReference, withRuleExclusion } from './test-disable';

/*
 * T-INV-3 (C3-B): the typed database rules of every fixture, compiled and run on a real database
 * (Postgres 16 in CI, `GO_SHIP_REQUIRE_PG`; PGlite locally). Every `[INV-n]` case passes, and with
 * the enforcing artifact removed (one mutation per kind) the rule's own case fails.
 */

type C = BackendContractContent;

/** A review contract with a typed `reference` rule (no fixture drafts one): Review → Manuscript. */
const typed = [...SAMPLES, ...UNFAMILIAR, workshop]
  .map((s) => ({ name: s.name, c: compileSample(typedSample(s)) }))
  .filter((x) => invariantPlan(x.c).artifacts.length)
  .concat([
    { name: 'review+reference', c: withReference() },
    { name: 'barber+exclusion-rule', c: withRuleExclusion() },
  ]);

/** Owner-read cases workshop's fixture fails on main too (no member rows): not C3-B's. */
const KNOWN = /^not ok \d+ - the owner sees their own (tasks|reviews|invoices|invoice_lines)\b/;

async function run(c: C, mutate = '') {
  const { migration, tests } = sqlOf(c);
  const db = await freshDb();
  try {
    await db.exec(migration);
    await db.exec(migration);
    if (mutate) await db.exec(mutate);
    return await tap(db, tests);
  } finally {
    await db.close();
  }
}

describe(`T-INV-3 typed database rules (${testEngine()})`, () => {
  for (const { name, c } of typed)
    it(`${name}: migration applies twice; every [INV-n] case passes`, async () => {
      const lines = await run(c);
      const inv = lines.filter((l) => l.includes('[INV-'));
      expect(inv.length).toBeGreaterThan(0);
      expect(lines.filter((l) => l.startsWith('not ok') && !KNOWN.test(l))).toEqual([]);
    }, 180_000);

  // One mutation per kind: the first artifact of each kind across the fixtures, and the partial
  // unique (Grove INV-1), the reused structure exclusion (barber) and the new check (workshop).
  const picks = new Map<string, { name: string; c: C; a: InvArtifact }>();
  for (const x of typed)
    for (const a of invariantPlan(x.c).artifacts) {
      const key =
        a.kind === 'unique' && a.where
          ? 'unique (partial)'
          : `${a.kind}${a.reused ? ' (reused)' : ''}`;
      if (!picks.has(key)) picks.set(key, { ...x, a });
    }

  it('covers every database kind with a mutation', () => {
    const kinds = new Set([...picks.values()].map((p) => p.a.kind));
    expect([...kinds].sort()).toEqual([
      'capacity',
      'check',
      'derived',
      'exclusion',
      'immutable',
      'reference',
      'transition',
      'unique',
    ]);
    expect(picks.has('unique (partial)')).toBe(true);
  });

  for (const [key, { name, c, a }] of picks)
    it(`mutation ${key} (${name} ${a.name}): its [INV-n] case fails`, async () => {
      const lines = await run(c, disable(a));
      const own = lines.filter(
        (l) => a.ids.some((i) => l.includes(`[${i}]`)) && !l.includes(' carries goship:'),
      );
      expect(own.length).toBeGreaterThan(0);
      expect(own.filter((l) => l.startsWith('not ok')).length).toBeGreaterThan(0);
    }, 180_000);
});
