import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileRpcs } from './compile';
import { accessSql } from './compile/rls';
import { snake } from './names';
import { runtimeContract } from './stacks/typescript/runtime-contract';
import { compileSample } from './test-compile';
import { SAMPLES, type Sample } from './test-fixtures';
import { UNFAMILIAR } from './test-fixtures-unfamiliar';
import { heldOperations } from './validate';

/*
 * T-META-1, C0 stage (fix plan §6): renaming roles and tables — including swaps across the old
 * staff / admin / guest word lists — must not change who may do what. Strict equality, after
 * mapping the names, of: policies, held operations, RLS SQL, database-function guards and grants
 * (the Postgres role per operation), and the runtime-contract roles and policies.
 *
 * Excluded until later stages (listed so the gap is visible):
 * - C1: operation renames that change the leading verb (create vs update still comes from it),
 *   and transport: an operation id with a "book/order/pay" word still picks `rpc` when money is
 *   high, so a table whose name carries such a word is not renamed here.
 * - C2: field renames across the field-types.ts lists (PII, staff-only, money flags).
 * - C3: uniques, checks, exclusions, rule kinds. C4: capability profile and selected stack.
 */

type Map = Record<string, string>;

const MAPS: Record<string, Map> = {
  barber: { Barber: 'Customer', Customer: 'Barber' },
  travel: { Traveler: 'Voyager', Guest: 'Wanderer' },
  perfume: { Admin: 'Steward', Shopper: 'Patron', Perfume: 'Essence' },
  marketplace: { Seller: 'Curator', Store: 'Atelier', Buyer: 'Bidder', Admin: 'Steward' },
  coffee: { Customer: 'Regular', MenuItem: 'Brew' },
  clinic: { Doctor: 'Healer', Patient: 'Seeker' },
  review: { Editor: 'Admin', Reviewer: 'Staff' },
  huddle: { Host: 'Admin', Participant: 'Guest' },
  workflow: { Approver: 'Staff', Editor: 'Customer' },
  grove: { Warden: 'Admin', Member: 'Customer' },
  facility: { Technician: 'Staff', SiteManager: 'Admin' },
};

const lowerFirst = (s: string) => s[0]!.toLowerCase() + s.slice(1);

/** The spellings of a name the pipeline produces: `MenuItem`, `menuItem`, `menu_item`. */
const spellings = (name: string) => [name, lowerFirst(name), snake(name)];

/**
 * Applies a token map in one pass, so swaps work. A capitalised name may sit inside a camelCase
 * id (`listBarbers`); a lower-case or snake one starts a word (`barber_id`). Plurals are kept.
 */
function renameText(text: string, map: Map): string {
  const table = Object.keys(map).flatMap((from) =>
    spellings(from).map((form, i) => ({ form, to: spellings(map[from]!)[i]!, capital: i === 0 })),
  );
  table.sort((x, y) => y.form.length - x.form.length);
  const alt = table
    .map((t) => (t.capital ? t.form : `(?<![A-Za-z0-9])${t.form}`))
    .join('|');
  const re = new RegExp(`(?:${alt})(?=(?:e?s)?(?![a-z]))`, 'g');
  return text.replace(re, (m) => table.find((t) => t.form === m)!.to);
}

const renameSample = (s: Sample, map: Map): Sample => JSON.parse(renameText(JSON.stringify(s), map));

/** Everything authorization-relevant, as text, so names can be mapped as a whole. */
function authz(c: BackendContractContent) {
  const rt = runtimeContract(c);
  return {
    policies: c.policies.map((p) => `${p.action} ${p.role} ${p.entity} ${p.condition} ${JSON.stringify(p.where)}`).sort(),
    held: [...heldOperations(c)].sort(),
    rls: accessSql(c),
    rpcs: compileRpcs(c).map((r) => r.sql).sort(),
    runtime: JSON.stringify({ roles: rt.roles, policies: rt.policies }),
  };
}

describe('T-META-1 (C0): renames never change authorization', () => {
  for (const s of [...SAMPLES, ...UNFAMILIAR])
    it(`${s.name}: ${Object.entries(MAPS[s.name]!).map(([a, b]) => `${a}→${b}`).join(', ')}`, () => {
      const map = MAPS[s.name]!;
      const before = authz(compileSample(s));
      const after = authz(compileSample(renameSample(s, map)));
      const expected = JSON.parse(renameText(JSON.stringify(before), map)) as typeof before;
      expected.policies.sort();
      expected.held.sort();
      expected.rpcs.sort();
      expect(after.policies).toEqual(expected.policies);
      expect(after.held).toEqual(expected.held);
      expect(after.rls).toBe(expected.rls);
      expect(after.rpcs).toEqual(expected.rpcs);
      expect(after.runtime).toBe(expected.runtime);
    });
});
