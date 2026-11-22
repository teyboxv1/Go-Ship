import { sql, type SQL } from 'drizzle-orm';
import type { Rule } from '../rules/types';
import { ident, rows, withUser, type Db, type Row } from './db';
import { HttpError } from './errors';
import { remember, replay } from './idempotency';
import { isStaff, scope } from './policy';
import { inputSchema } from './validate';
import type { Entity, Operation, RuntimeContract, Viewer } from './types';
import { assertMayCreate, insert, inputValues, prepare, value } from './write';

export interface Ctx {
  c: RuntimeContract;
  db: Db;
  rules: Record<string, Rule>;
  op: Operation;
  e: Entity;
  viewer: Viewer;
}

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

/**
 * Create a row: validated inputs, then — in one transaction, under row locks — the rows it points
 * at (a delivery address), the business rule, the row itself and its lines (an order's items).
 */
export async function create(x: Ctx, body: unknown, key: string | undefined) {
  const input = inputSchema(x.c, x.e, x.op).parse(body) as Record<string, unknown>;
  assertMayCreate(x, x.op.entity);
  for (const n of x.op.nested) assertMayCreate(x, n.entity);
  return x.db.transaction(async (tx) => {
    const again = await replay(x.op, x.viewer, tx, key);
    if (again) return again;
    const values = inputValues(x.op.inputs, input);
    await prepare(x, tx, x.op.entity, values);
    const nested: Record<string, Row[]> = {};
    for (const n of x.op.nested) {
      const sent = input[n.key];
      const list = (Array.isArray(sent) ? sent : sent ? [sent] : []) as Record<string, unknown>[];
      nested[n.key] = [];
      for (const item of list) {
        const v = inputValues(n.inputs, item);
        await prepare(x, tx, n.entity, v);
        nested[n.key]!.push(v);
      }
    }
    await x.rules[x.op.id]?.({
      tx,
      viewer: x.viewer,
      input,
      values,
      nested,
      id: null,
      operation: x.op,
    });
    for (const n of x.op.nested.filter((y) => y.link === 'parent'))
      for (const v of nested[n.key]!) values[n.column] = (await insert(x, tx, n.entity, v)).id;
    const row: Row = { ...(await insert(x, tx, x.op.entity, values)) };
    for (const n of x.op.nested.filter((y) => y.link === 'child')) {
      const lines: Row[] = [];
      for (const v of nested[n.key]!)
        lines.push(await insert(x, tx, n.entity, { ...v, [n.column]: row.id }));
      row[n.key] = lines;
    }
    await remember(x.op, x.viewer, tx, key, row);
    return row;
  });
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
      nested: {},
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
  const input = inputSchema(x.c, x.e, x.op).parse(body) as Record<string, unknown>;
  const where = scope(x.c, x.op.entity, 'update', x.viewer);
  if (!where) throw new HttpError(403, 'not_allowed', 'You cannot change this.');
  return x.db.transaction(async (tx) => {
    const values = inputValues(x.op.inputs, input);
    await x.rules[x.op.id]?.({
      tx,
      viewer: x.viewer,
      input,
      values,
      nested: {},
      id,
      operation: x.op,
    });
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
