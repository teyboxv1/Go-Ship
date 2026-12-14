import { sql, type SQL } from 'drizzle-orm';
import { ident, rows, type Db, type Row } from './db';
import { HttpError } from './errors';
import { fillParty, partyOf } from './party';
import { scope } from './policy';
import type { Entity, Operation, RuntimeContract, Viewer } from './types';

/* Writing one new row: locks, owner, tenant, snapshots, then the insert and its access check. */

export interface WriteCtx {
  c: RuntimeContract;
  op: Operation;
  viewer: Viewer;
}

const value = (e: Entity, column: string, v: unknown): SQL => {
  const type = e.columns.find((x) => x.column === column)?.type;
  return type === 'jsonb' ? sql`${JSON.stringify(v)}::jsonb` : sql`${v}`;
};

/** Request keys → column values (only the keys the operation accepts). */
export function inputValues(inputs: Operation['inputs'], input: Record<string, unknown>): Row {
  const values: Row = {};
  for (const i of inputs) if (input[i.key] !== undefined) values[i.column] = input[i.key];
  return values;
}

/** May the viewer add rows to this table at all (or is it a guest checkout)? */
export function assertMayCreate(x: WriteCtx, entity: string) {
  if (!scope(x.c, entity, 'create', x.viewer) && !(x.op.exposure === 'public' && x.c.guestAllowed))
    throw new HttpError(403, 'not_allowed', 'You cannot create this.');
}

/**
 * C3-C1: locks every contested parent of the whole write (an order's products) in one sorted
 * order before anything is written, so two writes over the same rows never deadlock. The capacity
 * trigger stays correct without it; this only keeps concurrent orders from aborting each other.
 */
export async function lockSorted(x: WriteCtx, tx: Db, groups: { entity: string; values: Row }[]) {
  const wanted = new Map<string, Set<string>>();
  for (const { entity, values } of groups) {
    const e = x.c.entities[entity];
    for (const lock of x.op.locks) {
      const target = x.c.entities[lock];
      const link = e?.columns.find((col) => col.ref === lock && values[col.column] != null);
      if (!target || !link) continue;
      const ids = wanted.get(target.table) ?? new Set<string>();
      ids.add(String(values[link.column]));
      wanted.set(target.table, ids);
    }
  }
  for (const table of [...wanted.keys()].sort())
    for (const id of [...wanted.get(table)!].sort())
      await rows(tx, sql`select 1 from ${ident(table)} where id = ${id}::uuid for update`);
}

/**
 * Fills what the server owns before the business rule runs: row locks on contested parents (a
 * product's stock), the owner, tenant membership and snapshots (a line's price at checkout).
 */
export async function prepare(x: WriteCtx, tx: Db, entity: string, values: Row) {
  const e = x.c.entities[entity]!;
  for (const lock of x.op.locks) {
    const target = x.c.entities[lock];
    const link = e.columns.find((col) => col.ref === lock && values[col.column] !== undefined);
    if (target && link)
      await rows(
        tx,
        sql`select 1 from ${ident(target.table)} where id = ${values[link.column]}::uuid for update`,
      );
  }
  const party = partyOf(x.c, entity, x.viewer);
  if (party) await fillParty(x.c, tx, entity, x.viewer, party, values);
  else if (e.owner === 'self' && e.ownerColumn) values[e.ownerColumn] = x.viewer.id;
  if (e.owner === 'tenant' && e.tenantSql && !createsForAll(x, entity))
    await assertMember(x, tx, e, values);
  for (const col of e.columns.filter((y) => y.snapshotOf && values[y.column] === undefined)) {
    const [source, field] = col.snapshotOf!.split('.');
    const parent = x.c.entities[source!];
    const from = parent?.columns.find((y) => y.field === field);
    const link = e.columns.find((y) => y.ref === source && values[y.column] != null);
    if (parent && from && link) {
      // Copied only from a row the caller may read (never an unpublished product's price).
      const readable = scope(x.c, source!, 'read', x.viewer);
      const found = readable
        ? await rows(
            tx,
            sql`select ${ident(from.column)} as v from ${ident(parent.table)} where id = ${values[link.column]}::uuid and (${readable})`,
          )
        : [];
      if (!found[0]) throw new HttpError(404, 'not_found', `No ${source} you may see.`);
      values[col.column] = found[0].v;
    }
  }
  await assertLinksVisible(x, tx, entity, values);
}

/**
 * C2-D: every reference the operation sets that its write policies do not check names a row the
 * caller may read (never another shop's equipment or a listing they cannot see).
 */
export async function assertLinksVisible(x: WriteCtx, tx: Db, entity: string, values: Row) {
  for (const l of x.op.links.filter((y) => y.entity === entity && values[y.column] != null)) {
    const target = x.c.entities[l.target];
    const readable = scope(x.c, l.target, 'read', x.viewer);
    const found =
      target && readable
        ? await rows(
            tx,
            sql`select 1 from ${ident(target.table)} where id = ${values[l.column]}::uuid and (${readable})`,
          )
        : [];
    if (!found.length) throw new HttpError(404, 'not_found', `No ${l.target} you may see.`);
  }
}

/** Inserts the row, then checks it is one the caller may create (rolled back if not). */
export async function insert(x: WriteCtx, tx: Db, entity: string, values: Row): Promise<Row> {
  const e = x.c.entities[entity]!;
  const cols = Object.keys(values);
  const inserted = cols.length
    ? await rows(
        tx,
        sql`insert into ${ident(e.table)} (${sql.join(cols.map(ident), sql`, `)}) values (${sql.join(
          cols.map((k) => value(e, k, values[k])),
          sql`, `,
        )}) returning *`,
      )
    : await rows(tx, sql`insert into ${ident(e.table)} default values returning *`);
  // A review on THEIR visit, a line on THEIR order — not someone else's.
  const allowed = scope(x.c, entity, 'create', x.viewer);
  if (allowed) {
    const mine = await rows(
      tx,
      sql`select 1 from ${ident(e.table)} where id = ${inserted[0]!.id}::uuid and (${allowed})`,
    );
    if (!mine.length)
      throw new HttpError(403, 'not_allowed', 'You cannot add this to a record that is not yours.');
  }
  return inserted[0]!;
}

const createsForAll = (x: WriteCtx, entity: string) =>
  x.c.policies.some(
    (p) =>
      p.entity === entity &&
      p.action === 'create' &&
      p.condition === 'all' &&
      x.viewer.roles.has(p.role),
  );

async function assertMember(x: WriteCtx, tx: Db, e: Entity, values: Row) {
  const tenant = e.tenantColumn ? values[e.tenantColumn] : null;
  const member = await rows(
    tx,
    sql`select 1 from tenant_members where tenant_id = ${tenant ?? null}::uuid and user_id = ${x.viewer.id}::uuid`,
  );
  if (!member.length) throw new HttpError(403, 'not_allowed', 'You do not belong to this shop.');
}

export { value };
