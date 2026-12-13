import type { BackendContractContent } from '@go-ship/schemas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileBackendFiles } from '../compile';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from '../compile/test-db';
import { CONTRACT_COMPILER_VERSION } from '../contract';
import { laravelEmitter, typescriptEmitter } from '../stacks';
import { compileSample } from '../test-compile';
import { perfume } from '../test-fixtures';
import { SUPABASE_DEFAULTS, USERS } from '../test-fixtures-bypass';
import { PERFUME } from '../test-fixtures-bypass-perfume';
import { perfumeGrants, withConfirmedGrants } from '../test-fixtures-grants';
import { HELD_ROUTES_PATH } from '../stacks/held-routes';
import { upgradeContract } from '../upgrade';
import { heldOperations, withoutHeld } from '../validate/holds';
import { readContractContent } from '../versions/read-contract';

/*
 * T-LEGACY-STOCK (C3-C1 merge gate): perfume as Go Ship really stored it (b5.5, contract v1, both
 * stacks). Its INV-1 "Stock never negative" is a transaction rule with no kind: nothing says what
 * `stock` counts or how much a line takes, so Go Ship cannot resolve it to a capacity rule without
 * guessing. Upgrading without AI (v1 → v2 → v3 → v4, then the current compiler) holds placeOrder
 * with a flagged security update. The stored row and its rules are never rewritten, no stock value
 * is invented, and no later upgrade releases it: only a draft that types the rule (and its
 * reconciled trigger, T-RECON-1) does. On a real database (PGlite locally, Postgres 16 in CI) the
 * old app oversells; revision 2's migrations remove place_order and keep every row.
 */

type C = BackendContractContent;
type R = Awaited<ReturnType<typeof asUser>>;
const FIX = join(__dirname, '..', '__fixtures__', 'b5.5');
const raw = (stack: string) => readFileSync(join(FIX, `perfume.${stack}.contract.json`), 'utf8');
const stored = (stack: string): C => readContractContent(JSON.parse(raw(stack)));
const ok = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;
const [U, P, HIDDEN] = [uid(1), uid(500), uid(501)];
const migrations = (files: { path: string; content: string }[]) =>
  files
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));
const order = (perfume: string, quantity: number) =>
  `select public.place_order('${JSON.stringify({
    items: [{ perfume, quantity }],
    address: { city: 'C', street: 'S' },
  })}'::jsonb) as o`;
/** Like asUser, but kept: the old app's orders stay in the database across the upgrade. */
async function committed(db: Db, user: string, sql: string): Promise<boolean> {
  try {
    await db.exec(
      `begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true); ${sql}; commit;`,
    );
    return true;
  } catch {
    await db.exec('rollback').catch(() => undefined);
    return false;
  }
}
const rule = (c: C) => c.invariants.find((v) => v.id === 'INV-1')!;

describe(`T-LEGACY-STOCK: stored untyped perfume, upgraded (${testEngine()})`, () => {
  for (const stack of ['supabase', 'typescript'])
    it(`${stack}: the upgrade holds placeOrder, flags it, and rewrites nothing`, () => {
      const r1 = stored(stack);
      const before = raw(stack);
      expect(r1.compilerVersion).toBe('b5.5');
      expect(heldOperations(r1).has('placeOrder')).toBe(false); // live as stored: vulnerable
      const { content: r2, securityUpdate } = upgradeContract(r1, 1);
      expect(r2.compilerVersion).toBe(CONTRACT_COMPILER_VERSION);
      expect(heldOperations(r2).has('placeOrder')).toBe(true);
      const hold = r2.validation.find(
        (f) => f.code === 'critical-rule-unenforced' && f.subject === 'placeOrder',
      );
      expect(hold?.message).toMatch(/INV-1 "Stock never negative" \(transaction on placeOrder\)/);
      expect(securityUpdate?.changes.some((x) => /^placeOrder is held: .*INV-1/.test(x))).toBe(
        true,
      );
      // Never resolved by guessing: the rule stays as stored, untyped, with a closed decision.
      const { statement, enforcement, location, source } = rule(r1);
      expect(rule(r2)).toMatchObject({ statement, enforcement, location, source });
      expect(rule(r2).kind).toBeUndefined();
      expect(rule(r2).typing?.state).toBe('unresolved');
      expect(r2.unresolved.find((d) => d.id === 'rule-typing-INV-1')?.default).toBe('closed');
      // No stock value or column is invented; the stored row is untouched.
      const fields = (c: C) => c.entities.find((e) => e.name === 'Perfume')!.fields;
      expect(fields(r2)).toEqual(fields(r1));
      expect(raw(stack)).toBe(before);
      // No later upgrade releases it (from the upgraded revision, with the stored history).
      const r3 = upgradeContract(r2, 2, undefined, [r1]).content;
      expect(heldOperations(r3).has('placeOrder')).toBe(true);
    });

  it('typescript and laravel stacks: r1 serves placeOrder, the upgrade holds its route', () => {
    const r1 = stored('typescript');
    const r2 = upgradeContract(r1, 1).content;
    expect(r1.operations.find((o) => o.id === 'placeOrder')!.transport).toBe('http');
    for (const e of [typescriptEmitter, laravelEmitter]) {
      const shipped = (c: C) => {
        const files = e.files(c, 1, undefined);
        const held = JSON.parse(files.find((f) => f.path === HELD_ROUTES_PATH)!.content) as {
          id: string;
        }[];
        const served = files.some(
          (f) =>
            f.path !== HELD_ROUTES_PATH &&
            /contract\.json$/.test(f.path) &&
            /placeOrder/.test(f.content),
        );
        return { held: held.some((h) => h.id === 'placeOrder'), served };
      };
      expect(shipped(r1), e.id).toEqual({ held: false, served: true }); // the vulnerable pack
      expect(shipped(r2), e.id).toEqual({ held: true, served: false });
    }
  });

  it('the old database oversells; revision 2 removes place_order and keeps every row', async () => {
    const r1 = stored('supabase');
    const r2 = upgradeContract(r1, 1).content;
    const db: Db = await freshDb();
    try {
      for (const f of migrations(compileBackendFiles(r1, 1))) await db.exec(f.content);
      await db.exec(`insert into auth.users (id) values ('${U}');
        insert into public.user_roles values ('${U}', 'Shopper');
        insert into public.perfumes (id, name, price, stock, published)
          values ('${P}', 'Live', 100, 1, true), ('${HIDDEN}', 'Secret', 999, 1, false);`);
      // Vulnerable before: one in stock, ten sold, and stock is never touched.
      expect(await committed(db, U, order(P, 5))).toBe(true);
      expect(await committed(db, U, order(P, 5))).toBe(true);
      const sold = 'select coalesce(sum(quantity), 0)::int as n from public.order_items';
      const count = async (sql: string) => Number((await db.query<{ n: number }>(sql)).rows[0]!.n);
      expect(await count(sold)).toBe(10);
      // The C2-C fix is already there: an unpublished perfume cannot be ordered.
      expect(ok(await asUser(db, U, order(HIDDEN, 1)))).toBe(false);

      for (const f of migrations(
        compileBackendFiles(r2, 2, [{ revision: 1, contract: r1, held: [] }]),
      ))
        await db.exec(f.content);
      // Held after: no function, no direct path; every row and the stock value are kept.
      const call = await asUser(db, U, order(P, 1));
      expect(
        'error' in call && /place_order|does not exist|permission denied/i.test(call.error),
      ).toBe(true);
      const orderId = (await db.query<{ id: string }>('select id from public.orders limit 1'))
        .rows[0]!.id;
      const line = await asUser(
        db,
        U,
        `insert into public.order_items (order_id, perfume_id, quantity, name) values ('${orderId}', '${P}', 1, 'x') returning id`,
      );
      expect(ok(line)).toBe(false);
      expect(await count(sold)).toBe(10);
      expect(await count('select count(*)::int as n from public.orders')).toBe(2);
      expect(await count(`select stock as n from public.perfumes where id = '${P}'`)).toBe(1);
      const hidden = await asUser(db, null, `select 1 from public.perfumes where id = '${HIDDEN}'`);
      expect(ok(hidden)).toBe(false);
    } finally {
      await db.close();
    }
  }, 120_000);

  // The hold is added after grant activation: confirmed placeOrder grants must open nothing.
  it('untyped, with confirmed grants: the held placeOrder opens no table path', async () => {
    const c = withConfirmedGrants({ ...perfumeGrants, sample: perfume }, compileSample(perfume));
    expect(heldOperations(c).has('placeOrder')).toBe(true);
    const db = await freshDb();
    try {
      await db.exec(SUPABASE_DEFAULTS);
      await db.exec(sqlOf(withoutHeld(c)).migration);
      await db.exec(
        `insert into auth.users (id) values ${USERS.map((u) => `('${u}')`).join(', ')};\n${PERFUME.seed}`,
      );
      const allowed: string[] = [];
      for (const p of PERFUME.probes) if (ok(await asUser(db, p.who, p.sql))) allowed.push(p.name);
      // Nothing. Before R-D the shopper's own address alone was allowed by its confirmed Address
      // grant; R-D grants a table only to a non-held operation that writes it directly.
      expect(allowed).toEqual([]);
    } finally {
      await db.close();
    }
  }, 120_000);
});
