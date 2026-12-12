import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { barber, SAMPLES } from '../../test-fixtures';
import { workshop } from '../../test-fixtures-effects';
import { typedSample } from '../../test-fixtures-typed';
import { review, UNFAMILIAR } from '../../test-fixtures-unfamiliar';
import { freshDb, sqlOf, tap, testEngine } from '../test-db';
import { invariantPlan, type InvArtifact } from '.';
import { capacityDropSql } from './capacity-sql';
import { derivedDropSql } from './derived-sql';

/*
 * T-INV-3 (C3-B): the typed database rules of every fixture, compiled and run on a real database
 * (Postgres 16 in CI, `GO_SHIP_REQUIRE_PG`; PGlite locally). Every `[INV-n]` case passes, and with
 * the enforcing artifact removed (one mutation per kind) the rule's own case fails.
 */

type C = BackendContractContent;

/** A review contract with a typed `reference` rule (no fixture drafts one): Review → Manuscript. */
export function withReference(): C {
  const c = compileSample(typedSample(review));
  return {
    ...c,
    invariants: [
      ...c.invariants,
      {
        id: 'INV-9',
        source: 'T-INV-3',
        statement: 'A review belongs to a real manuscript',
        enforcement: 'constraint',
        location: 'Review(manuscript)',
        verification: 'pgtap',
        testId: 'T-INV-3',
        status: 'planned',
        needsReview: false,
        kind: 'reference',
        spec: {
          kind: 'reference',
          from: { entity: 'Review', field: 'manuscript' },
          to: 'Manuscript',
        },
        critical: false,
        typing: { state: 'typed', basis: 'draft', reasons: [] },
      },
    ],
  };
}

/** Barber with its structure no-overlap rule removed: the typed rule gets its own constraint. */
export function withRuleExclusion(): C {
  const c = compileSample(typedSample(barber));
  return { ...c, entities: c.entities.map((e) => ({ ...e, exclusions: [] })) };
}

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

/** The SQL that switches an artifact off (a reused structure constraint is dropped too). */
const disable = (a: InvArtifact) => {
  const t = `public."${a.table}"`;
  // C3-C1: rollback never drops these (plan §9.3); only this mutation does.
  if (a.kind === 'capacity') return capacityDropSql(a);
  if (a.kind === 'derived') return derivedDropSql(a);
  if (a.kind === 'immutable' || a.kind === 'transition')
    return `drop trigger "${a.name}" on ${t};${a.kind === 'immutable' ? ` drop trigger if exists "${a.name}_truncate" on ${t};` : ''}`;
  if (a.kind === 'unique' && !a.reused) return `drop index public."${a.name}";`;
  return `alter table ${t} drop constraint "${a.name}";`;
};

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
