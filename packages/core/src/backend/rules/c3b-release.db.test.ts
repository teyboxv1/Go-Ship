import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import type { InvArtifact } from '../compile/invariants';
import { freshDb, sqlOf, tap, testEngine } from '../compile/test-db';
import { compileSample } from '../test-compile';
import { typedSample } from '../test-fixtures-typed';
import { grove, workflow } from '../test-fixtures-unfamiliar';
import { withoutHeld } from '../validate';
import { COMPILED_RULE } from '../validate/invariants';
import { c3bEvidence, RELEASABLE_KINDS } from './c3b-evidence';

/*
 * C3-D2 (plan §2.1, §4, §9.2 state 3): every rule C0 now counts as enforced is proven on a real
 * database in the pack Go Ship ships (the contract without its held operations). Its own [INV-n]
 * cases pass, and with its artifact switched off they fail: the bound case is real, not a name.
 */

type C = BackendContractContent;

async function run(c: C, mutate = '') {
  const { migration, tests } = sqlOf(withoutHeld(c));
  const db = await freshDb();
  try {
    await db.exec(migration);
    if (mutate) await db.exec(mutate);
    return await tap(db, tests);
  } finally {
    await db.close();
  }
}

/** Switches a C3-B artifact off (the kinds RELEASABLE_KINDS names). */
function disable(a: InvArtifact): string {
  const t = `public."${a.table}"`;
  if (a.kind === 'immutable')
    return `drop trigger "${a.name}" on ${t}; drop trigger if exists "${a.name}_truncate" on ${t};`;
  if (a.kind === 'transition') return `drop trigger "${a.name}" on ${t};`;
  if (a.kind === 'unique' && !a.reused) return `drop index public."${a.name}";`;
  return `alter table ${t} drop constraint "${a.name}";`;
}

it('the kinds a rule hold may count are exactly the C3-B kinds T-INV-3 mutates', () => {
  // T-INV-3 (compile/invariants/invariants.db.test.ts) has one mutation per kind, these included.
  expect([...RELEASABLE_KINDS].sort()).toEqual([
    'check',
    'exclusion',
    'immutable',
    'reference',
    'transition',
    'unique',
  ]);
});

describe(`C3-D2 released rules on a real database (${testEngine()})`, () => {
  for (const s of [workflow, grove]) {
    const c = compileSample(typedSample(s));
    const released = c.validation.filter((f) => f.code === COMPILED_RULE).map((f) => f.subject);

    it(`${s.name}-typed releases exactly the rules C0 blocked on main`, () => {
      expect(released.sort()).toEqual(s === workflow ? ['INV-1', 'INV-2', 'INV-4'] : ['INV-1']);
    });

    it(`${s.name}-typed: every released rule's own [INV-n] case passes`, async () => {
      const lines = await run(c);
      for (const id of released) {
        const own = lines.filter((l) => l.includes(`[${id}]`));
        expect(own.length).toBeGreaterThan(0);
        expect(own.filter((l) => l.startsWith('not ok'))).toEqual([]);
      }
    }, 180_000);

    for (const id of released)
      it(`${s.name}-typed: with ${id}'s artifact switched off, its bound case fails`, async () => {
        const p = c3bEvidence(
          c,
          c.invariants.find((v) => v.id === id)!,
        );
        if (!p.ok) throw new Error(p.reason);
        const lines = await run(c, disable(p.artifact));
        const own = lines.filter((l) => l.includes(`[${id}]`) && !l.includes(' carries goship:'));
        expect(own.filter((l) => l.startsWith('not ok')).length).toBeGreaterThan(0);
      }, 180_000);
  }
});
