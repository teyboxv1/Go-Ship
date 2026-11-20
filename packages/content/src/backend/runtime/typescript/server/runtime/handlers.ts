import { sql, type SQL } from 'drizzle-orm';
import type { Rule } from '../rules/types';
import { ident, rows, withUser, type Db } from './db';
import { HttpError } from './errors';
import { remember, replay } from './idempotency';
import { isStaff, scope } from './policy';
import { inputSchema } from './validate';
import type { Entity, Operation, RuntimeContract, Viewer } from './types';

export interface Ctx {
  c: RuntimeContract;
  db: Db;
  rules: Record<string, Rule>;
  op: Operation;
  e: Entity;
  viewer: Viewer;
}

const value = (e: Entity, column: string, v: unknown): SQL => {
  const type = e.columns.find((x) => x.column === column)?.type;
  return type === 'jsonb' ? sql`${JSON.stringify(v)}::jsonb` : sql`${v}`;
};

/** A list the viewer may see, newest first, a page at a time (at most 100 rows). */
export async function list(x: Ctx, query: Record<string, string | undefined>) {
  const where = scope(x.c, x.op.entity, 'read', x.viewer);
  if (!where) return { items: [], nextCursor: null };
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
  const offset = Math.max(Number(query.cursor) || 0, 0);
  const order = x.e.audit ? sql` order by created_at desc, id` : sql` order by id`;
  const items = await rows(
    x.db,
    sql`select * from ${ident(x.e.table)} where ${where}${order} limit ${limit} offset ${offset}`,
  );
  return { items, nextCursor: items.length === limit ? String(offset + limit) : null };
}

function inputValues(x: Ctx, input: Record<string, unknown>) {
  const values: Record<string, unknown> = {};
  for (const i of x.op.inputs) if (input[i.key] !== undefined) values[i.column] = input[i.key];
  return values;
}

/** Create a row: validated inputs + the owner + snapshots, under row locks, rules, then insert. */
export async function create(x: Ctx, body: unknown, key: string | undefined) {
  const input = inputSchema(x.e, x.op).parse(body) as Record<string, unknown>;
  if (
    !scope(x.c, x.op.entity, 'create', x.viewer) &&
    !(x.op.exposure === 'public' && x.c.guestAllowed)
  )
    throw new HttpError(403, 'not_allowed', 'You cannot create this.');
  return x.db.transaction(async (tx) => {
    const again = await replay(x.op, x.viewer, tx, key);
    if (again) return again;
    const values = inputValues(x, input);
    for (const lock of x.op.locks) {
      const target = x.c.entities[lock];
      const link = x.e.columns.find((col) => col.ref === lock && values[col.column] !== undefined);
      if (target && link)
        await rows(
          tx,
          sql`select 1 from ${ident(target.table)} where id = ${values[link.column]}::uuid for update`,
        );
    }
    if (x.e.owner === 'self' && x.e.ownerColumn) values[x.e.ownerColumn] = x.viewer.id;
    if (x.e.owner === 'tenant' && x.e.tenantSql && !scopeAll(x)) await assertMember(x, tx, values);
    for (const col of x.e.columns.filter((y) => y.snapshotOf && values[y.column] === undefined)) {
      const [source, field] = col.snapshotOf!.split('.');
      const parent = x.c.entities[source!];
      const from = parent?.columns.find((y) => y.field === field);
      const link = x.e.columns.find((y) => y.ref === source && values[y.column] !== undefined);
      if (parent && from && link) {
        const found = await rows(
          tx,
          sql`select ${ident(from.column)} as v from ${ident(parent.table)} where id = ${values[link.column]}::uuid`,
        );
        values[col.column] = found[0]?.v;
      }
    }
    await x.rules[x.op.id]?.({ tx, viewer: x.viewer, input, values, id: null, operation: x.op });
    const cols = Object.keys(values);
    const inserted = cols.length
      ? await rows(
          tx,
          sql`insert into ${ident(x.e.table)} (${sql.join(cols.map(ident), sql`, `)}) values (${sql.join(
            cols.map((k) => value(x.e, k, values[k])),
            sql`, `,
          )}) returning *`,
        )
      : await rows(tx, sql`insert into ${ident(x.e.table)} default values returning *`);
    // The new row must be one the caller may create (e.g. a review on THEIR visit, not someone
    // else's): checked inside the transaction, so a refused row is rolled back.
    const allowed = scope(x.c, x.op.entity, 'create', x.viewer);
    if (allowed) {
      const mine = await rows(
        tx,
        sql`select 1 from ${ident(x.e.table)} where id = ${inserted[0]!.id}::uuid and (${allowed})`,
      );
      if (!mine.length)
        throw new HttpError(
          403,
          'not_allowed',
          'You cannot add this to a record that is not yours.',
        );
    }
    await remember(x.op, x.viewer, tx, key, inserted[0]!);
    return inserted[0]!;
  });
}

const scopeAll = (x: Ctx) =>
  x.c.policies.some(
    (p) =>
      p.entity === x.op.entity &&
      p.action === 'create' &&
      p.condition === 'all' &&
      x.viewer.roles.has(p.role),
  );

async function assertMember(x: Ctx, tx: Db, values: Record<string, unknown>) {
  const tenant = x.e.tenantColumn ? values[x.e.tenantColumn] : null;
  const member = await rows(
    tx,
    sql`select 1 from tenant_members where tenant_id = ${tenant ?? null}::uuid and user_id = ${x.viewer.id}::uuid`,
  );
  if (!member.length) throw new HttpError(403, 'not_allowed', 'You do not belong to this shop.');
}

/** Move a status, only along the allowed moves and only by the roles (or owners) allowed. */
export async function transition(x: Ctx, id: string, body: unknown) {
  const moves = x.op.transitions;
  const to = moves[0]!.to;
  const field = moves[0]!.field;
  const froms = moves.filter((m) => m.to === to).map((m) => m.from);
  const guards: SQL[] = [];
  for (const by of new Set(moves.map((m) => m.by))) {
    if (isStaff(x.c, by) && x.viewer.roles.has(by)) guards.push(sql`true`);
    else if (x.c.roles[by] === 'user' && x.e.ownSql) guards.push(withUser(x.e.ownSql, x.viewer.id));
  }
  if (!guards.length) throw new HttpError(403, 'not_allowed', 'Not allowed.');
  return x.db.transaction(async (tx) => {
    const input = (body ?? {}) as Record<string, unknown>;
    await x.rules[x.op.id]?.({
      tx,
      viewer: x.viewer,
      input,
      values: { [field]: to },
      id,
      operation: x.op,
    });
    const updated = await rows(
      tx,
      sql`update ${ident(x.e.table)} set ${ident(field)} = ${to} where id = ${id}::uuid and ${ident(field)} in (${sql.join(
        froms.map((f) => sql`${f}`),
        sql`, `,
      )}) and (${sql.join(guards, sql` or `)}) returning *`,
    );
    if (!updated[0])
      throw new HttpError(
        409,
        'not_allowed_now',
        'This cannot change to ' + to + ' now, or not by you.',
      );
    return updated[0];
  });
}

/** Update the allowed fields of a row the viewer may change. */
export async function update(x: Ctx, id: string, body: unknown) {
  const input = inputSchema(x.e, x.op).parse(body) as Record<string, unknown>;
  const where = scope(x.c, x.op.entity, 'update', x.viewer);
  if (!where) throw new HttpError(403, 'not_allowed', 'You cannot change this.');
  return x.db.transaction(async (tx) => {
    const values = inputValues(x, input);
    await x.rules[x.op.id]?.({ tx, viewer: x.viewer, input, values, id, operation: x.op });
    const cols = Object.keys(values);
    if (!cols.length) throw new HttpError(422, 'invalid_input', 'Nothing to change.');
    const sets = sql.join(
      cols.map((k) => sql`${ident(k)} = ${value(x.e, k, values[k])}`),
      sql`, `,
    );
    const updated = await rows(
      tx,
      sql`update ${ident(x.e.table)} set ${sets} where id = ${id}::uuid and (${where}) returning *`,
    );
    if (!updated[0]) throw new HttpError(404, 'not_found', 'Not found, or not yours.');
    return updated[0];
  });
}
