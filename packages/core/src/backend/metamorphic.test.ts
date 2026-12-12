import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileRpcs } from './compile';
import { accessSql } from './compile/rls';
import { opRoute } from './api/routes';
import { snake } from './names';
import { runtimeContract } from './stacks/typescript/runtime-contract';
import { compileSample } from './test-compile';
import { SAMPLES, type Sample } from './test-fixtures';
import { UNFAMILIAR } from './test-fixtures-unfamiliar';
import { grantReport } from './grants';
import { heldOperations } from './validate';

/*
 * T-META-1, C0 stage (fix plan §6): renaming roles and tables — including swaps across the old
 * staff / admin / guest word lists — must not change who may do what. Strict equality, after
 * mapping the names, of: policies, held operations, RLS SQL, database-function guards and grants
 * (the Postgres role per operation), the runtime-contract roles and policies, and (C2-A) the
 * grant proposals, and (C2-B) the whole grant report: findings, per-grant axes, operation preview.
 *
 * C1 checkpoint B (below): operation renames across the old create-verb list (`createBooking` →
 * `frobCreateBooking`, `confirmBooking` → `makeConfirmBooking`) and table renames into and out of
 * "book/order/pay" words change neither authorization nor any effect, transport or route.
 *
 * Excluded until later stages (listed so the gap is visible):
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
  const alt = table.map((t) => (t.capital ? t.form : `(?<![A-Za-z0-9])${t.form}`)).join('|');
  // `order by` is the SQL keyword (a sorted row lock, C3-C1), never the table named Order.
  const re = new RegExp(`(?:${alt})(?=(?:e?s)?(?![a-z]))(?! by )`, 'g');
  return text.replace(re, (m) => table.find((t) => t.form === m)!.to);
}

const renameSample = (s: Sample, map: Map): Sample =>
  JSON.parse(renameText(JSON.stringify(s), map));

/** Everything authorization-relevant, as text, so names can be mapped as a whole. */
function authz(c: BackendContractContent) {
  const rt = runtimeContract(c);
  return {
    policies: c.policies
      .map((p) => `${p.action} ${p.role} ${p.entity} ${p.condition} ${JSON.stringify(p.where)}`)
      .sort(),
    held: [...heldOperations(c)].sort(),
    rls: accessSql(c),
    rpcs: compileRpcs(c)
      .map((r) => r.sql)
      .sort(),
    runtime: JSON.stringify({ roles: rt.roles, policies: rt.policies }),
    // C2-A: grant proposals (id aside: it hashes the names) follow the renames and nothing else.
    grants: c.grants.map((g) => JSON.stringify({ ...g, id: '' })).sort(),
    // C2-B: the whole grant report (findings, axes, operation preview), ids by grant position.
    report: withPositions(c, JSON.stringify(grantReport(c))),
  };
}

/** Grant ids hash names, so a rename changes them: compare by the grant's position instead. */
function withPositions(c: BackendContractContent, text: string): string {
  const at = new Map(c.grants.map((g, i) => [g.id, `G#${i}`]));
  return text.replace(/G-[0-9a-f]{8}/g, (id) => at.get(id) ?? id);
}

describe('T-META-1 (C0): renames never change authorization', () => {
  for (const s of [...SAMPLES, ...UNFAMILIAR])
    it(`${s.name}: ${Object.entries(MAPS[s.name]!)
      .map(([a, b]) => `${a}→${b}`)
      .join(', ')}`, () => {
      const map = MAPS[s.name]!;
      const before = authz(compileSample(s));
      const after = authz(compileSample(renameSample(s, map)));
      const expected = JSON.parse(renameText(JSON.stringify(before), map)) as typeof before;
      expected.policies.sort();
      expected.held.sort();
      expected.rpcs.sort();
      expected.grants.sort();
      expect(after.grants).toEqual(expected.grants);
      expect(after.report).toBe(expected.report);
      expect(after.policies).toEqual(expected.policies);
      expect(after.held).toEqual(expected.held);
      expect(after.rls).toBe(expected.rls);
      expect(after.rpcs).toEqual(expected.rpcs);
      expect(after.runtime).toBe(expected.runtime);
    });
});

/** What every stage does with each operation (C1): its effect, transport, idempotency and route. */
function semantics(c: BackendContractContent) {
  return c.operations
    .map((o) => {
      const r = opRoute(c, o);
      // The path is the id in kebab case (`/api/v1/frob-create-appointment`): compared as `<op>`.
      const path = r.path.replace(snake(o.id).replace(/_/g, '-'), '<op>');
      return `${o.id} ${o.effect} ${o.effectSource} ${o.target.entity} ${o.transport} ${o.idempotent} ${r.kind} ${path}`;
    })
    .sort();
}

/** The old create-verb rule (b5.5): the renames below cross it both ways. */
const OLD_CREATE = /^(create|add|place|book|make|submit|register|start|request|reserve)/i;
const upperFirst = (x: string) => x[0]!.toUpperCase() + x.slice(1);

/**
 * Still recognised by name (visible gap, not an effect): sign-up / sign-in operations and "my
 * profile" reads mark a table as the user's own account (`ownership.ts` AUTH_OP, MY_ACCOUNT).
 * Declaring that is identity work, outside checkpoint B; those operations keep their names here.
 */
const ACCOUNT_NAME =
  /^(sign|log|register|reset|verify|otp|password|confirmEmail)|^(get|update|edit|view)My(Profile|Account|Details)$/i;

/** Every operation renamed across the old rule: create-like → `frob…`, others → `make…`. */
const verbMap = (s: Sample): Map =>
  Object.fromEntries(
    s.draft.operations
      .filter((o) => !ACCOUNT_NAME.test(o.name))
      .map((o) => [
        upperFirst(o.name),
        `${OLD_CREATE.test(o.name) ? 'Frob' : 'Make'}${upperFirst(o.name)}`,
      ]),
  );

/** Table renames into and out of the old "book / order / pay" words. */
const TABLE_MAPS: Record<string, Map> = {
  barber: { Appointment: 'Booking' },
  travel: { Booking: 'Trip' },
  coffee: { Order: 'Basket', MenuItem: 'Payment' },
  perfume: { Order: 'Parcel' },
};

function sameUnder(s: Sample, map: Map) {
  // The blueprint stays as written: capability detection from its words is C4's scope.
  const renamed = { ...renameSample(s, map), blueprint: s.blueprint };
  for (const target of ['supabase', 'typescript'] as const) {
    const a = compileSample(s, target);
    const b = compileSample(renamed, target);
    const mapped = <T>(x: T): T => JSON.parse(renameText(JSON.stringify(x), map)) as T;
    const before = mapped(authz(a));
    const after = authz(b);
    expect(after.policies).toEqual([...before.policies].sort());
    expect(after.held).toEqual([...before.held].sort());
    expect(after.rls).toBe(before.rls);
    expect(after.rpcs).toEqual([...before.rpcs].sort());
    expect(after.runtime).toBe(before.runtime);
    expect(semantics(b)).toEqual(mapped(semantics(a)).sort());
  }
}

describe('T-META-1 (C1 checkpoint B): renames never change effects, transport or routes', () => {
  for (const s of [...SAMPLES, ...UNFAMILIAR])
    it(`${s.name}: every operation renamed across the old create-verb rule`, () => {
      const map = verbMap(s);
      expect(s.draft.operations.some((o) => !OLD_CREATE.test(o.name))).toBe(true);
      sameUnder(s, map);
    });
  for (const [name, map] of Object.entries(TABLE_MAPS))
    it(`${name}: ${Object.entries(map)
      .map(([a, b]) => `${a}→${b}`)
      .join(', ')}`, () => {
      sameUnder(
        [...SAMPLES, ...UNFAMILIAR].find((x) => x.name === name)!,
        map,
      );
    });
});
