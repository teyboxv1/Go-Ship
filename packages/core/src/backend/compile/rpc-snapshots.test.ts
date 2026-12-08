import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { perfumeGrants, withConfirmedGrants } from '../test-fixtures-grants';
import { compileRpcs } from './rpc';
import { asUser, freshDb, sqlOf, uid } from './test-db';

/*
 * C2-C bypass audit: a database function copies a snapshot (a line's name or price) only from a
 * row the caller may read, wherever the snapshot is: on the main row, on the lines, on a linked
 * row; for guests of a public operation only from the rows guests read.
 */

type C = BackendContractContent;
const base = withConfirmedGrants(perfumeGrants, compileSample(perfumeGrants.sample));
const placeOrder = base.operations.find((o) => o.id === 'placeOrder')!;
const DENY = 'Not found: a Perfume you may not see';
const fnOf = (c: C, id: string) => compileRpcs(c).find((r) => r.operation === id)!.sql;
const before = (sql: string, a: string, b: string) =>
  sql.indexOf(a) >= 0 && sql.indexOf(a) < sql.indexOf(b);

/** One line added to an order: the line is the main row of the function. */
const addLine: Operation = {
  ...placeOrder,
  id: 'addLine',
  target: { ...placeOrder.target, entity: 'OrderItem' },
  entities: ['OrderItem', 'Order', 'Perfume'],
  input: ['order', 'perfume', 'quantity'],
  nested: [],
};
const withAddLine: C = { ...base, operations: [...base.operations, addLine] };

describe('snapshots in database functions', () => {
  it('lines: checked before they are written', () => {
    expect(before(fnOf(base, 'placeOrder'), DENY, 'insert into public."order_items"')).toBe(true);
  });

  it('main row: checked before it is written, and refused on Postgres for a hidden row', async () => {
    const sql = fnOf(withAddLine, 'addLine');
    expect(before(sql, DENY, 'insert into public."order_items"')).toBe(true);
    const [U, P1, P2, AD, O1] = [uid(1), uid(500), uid(501), uid(600), uid(700)];
    const d = await freshDb();
    await d.exec(sqlOf(withAddLine).migration);
    await d.exec(`
      insert into auth.users (id) values ('${U}');
      insert into public.user_roles values ('${U}', 'Shopper');
      insert into public.perfumes (id, name, price, stock, published) values ('${P1}', 'Live', 100, 5, true), ('${P2}', 'Secret', 999, 5, false);
      insert into public.addresses (id, customer_id, city, street) values ('${AD}', '${U}', 'C', 'S');
      insert into public.orders (id, address_id, shopper_id) values ('${O1}', '${AD}', '${U}');`);
    const call = (p: string) =>
      asUser(
        d,
        U,
        `select public.add_line('{"order": "${O1}", "perfume": "${p}", "quantity": "1"}'::jsonb)->>'unit_price' as price`,
      );
    expect(await call(P1)).toMatchObject({ rows: [{ price: '100' }] });
    expect(await call(P2)).toEqual({ error: DENY });
    await d.close();
  }, 60_000);

  it('a linked row (an address) copying from a product: checked before it is written', () => {
    const items = base.entities.find((e) => e.name === 'OrderItem')!;
    const ref = items.fields.find((f) => f.ref === 'Perfume')!;
    const name = items.fields.find((f) => f.snapshotOf === 'Perfume.name')!;
    const c: C = {
      ...base,
      entities: base.entities.map((e) =>
        e.name === 'Address'
          ? {
              ...e,
              fields: [...e.fields, ref, { ...name, column: 'perfume_name', nullable: true }],
            }
          : e,
      ),
      operations: base.operations.map((o) =>
        o.id === 'placeOrder'
          ? {
              ...o,
              nested: o.nested.map((n) =>
                n.entity === 'Address' ? { ...n, input: [...n.input, 'perfume'] } : n,
              ),
            }
          : o,
      ),
    };
    const sql = fnOf(c, 'placeOrder');
    expect(sql).toContain(`((payload->'address')->>'perfume')::uuid is not null and not exists`);
    expect(
      before(
        sql,
        `((payload->'address')->>'perfume')::uuid is not null`,
        'insert into public."addresses"',
      ),
    ).toBe(true);
  });

  it("a public operation's guests copy only from the rows guests read", () => {
    const c: C = {
      ...base,
      operations: base.operations.map((o) =>
        o.id === 'placeOrder' ? { ...o, exposure: 'public' as const } : o,
      ),
    };
    expect(fnOf(c, 'placeOrder')).toMatch(/auth\.uid\(\) is null and \(\("published" = 'true'\)\)/);
  });
});
