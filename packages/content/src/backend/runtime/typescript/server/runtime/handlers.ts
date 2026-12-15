import { sql, type SQL } from 'drizzle-orm';
import type { Rule } from '../rules/types';
import { ident, rows, type Db, type Row } from './db';
import { HttpError } from './errors';
import { remember, replay } from './idempotency';
import { chosenMove } from './moves';
import { checkPreconditions } from './preconditions';
import { scope } from './policy';
import { inputSchema, moveInputSchema } from './validate';
import type { Entity, Operation, RuntimeContract, Viewer } from './types';
import {
  assertLinksVisible,
  assertMayCreate,
  insert,
  inputValues,
  lockSorted,
  prepare,
  value,
} from './write';

export interface Ctx {
  c: RuntimeContract;
  db: Db;
  rules: Record<string, Rule>;
  op: Operation;
  e: Entity;
  viewer: Viewer;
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
    const nested: Record<string, Row[]> = {};
    for (const n of x.op.nested) {
      const sent = input[n.key];
      const list = (Array.isArray(sent) ? sent : sent ? [sent] : []) as Record<string, unknown>[];
      nested[n.key] = list.map((item) => inputValues(n.inputs, item));
    }
    await lockSorted(x, tx, [
      { entity: x.op.entity, values },
      ...x.op.nested.flatMap((n) => nested[n.key]!.map((v) => ({ entity: n.entity, values: v }))),
    ]);
    await prepare(x, tx, x.op.entity, values);
    for (const n of x.op.nested) for (const v of nested[n.key]!) await prepare(x, tx, n.entity, v);
    // C3-C2: preconditions, on stored rows only, before the rule and the write.
    await checkPreconditions(x.c, tx, x.op, x.viewer, { id: null, values });
    await x.rules[x.op.id]?.({
      tx,
      viewer: x.viewer,
      input,
      values,
      nested,
      where: [],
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
  const input = (body ?? {}) as Record<string, unknown>;
  // Any role that may make one of the moves (as before), then (C3-D1) the target the request
  // names when there are several, then the roles allowed to make that one move.
  const any = new Set(x.op.transitions.map((m) => m.by));
  if (!scope(x.c, x.op.entity, 'update', x.viewer, any))
    throw new HttpError(403, 'not_allowed', 'Not allowed.');
  const { to, field, froms, by } = chosenMove(x.op, input);
  // The roles allowed to make this move, each within its own update scope (never a whole table).
  const allowed = scope(x.c, x.op.entity, 'update', x.viewer, by);
  if (!allowed) throw new HttpError(403, 'not_allowed', 'Not allowed.');
  const guards: SQL[] = [allowed];
  // V1 (C5): the move writes its own inputs too (a condition note), never another column.
  const values: Row = {
    ...inputValues(x.op.inputs, moveInputSchema(x.e, x.op).parse(input) as Record<string, unknown>),
    [field]: to,
  };
  const refused = () =>
    new HttpError(409, 'not_allowed_now', 'This cannot change to ' + to + ' now, or not by you.');
  return x.db.transaction(async (tx) => {
    // C3-C2: the caller's scope first, then the preconditions of this move, before the write.
    await checkPreconditions(x.c, tx, x.op, x.viewer, {
      id,
      to,
      values: {},
      scope: sql.join(guards, sql` or `),
      denied: refused,
    });
    await x.rules[x.op.id]?.({
      tx,
      viewer: x.viewer,
      input,
      values,
      nested: {},
      where: [],
      id,
      operation: x.op,
    });
    // The rule may add server-set values (a decision time); the move itself is always `to`.
    values[field] = to;
    const set = sql.join(
      Object.entries(values).map(([k, v]) => sql`${ident(k)} = ${value(x.e, k, v)}`),
      sql`, `,
    );
    const updated = await rows(
      tx,
      sql`update ${ident(x.e.table)} set ${set} where id = ${id}::uuid and ${ident(field)} in (${sql.join(
        froms.map((f) => sql`${f}`),
        sql`, `,
      )}) and (${sql.join(guards, sql` or `)}) returning *`,
    );
    if (!updated[0]) throw refused();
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
    await assertLinksVisible(x, tx, x.op.entity, values);
    await x.rules[x.op.id]?.({
      tx,
      viewer: x.viewer,
      input,
      values,
      nested: {},
      where: [],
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

/** Delete a row the viewer may delete (C1: only for an operation whose declared effect is delete). */
export async function remove(x: Ctx, id: string, body: unknown) {
  const input = inputSchema(x.c, x.e, x.op).parse(body) as Record<string, unknown>;
  const where = scope(x.c, x.op.entity, 'delete', x.viewer);
  if (!where) throw new HttpError(403, 'not_allowed', 'You cannot delete this.');
  return x.db.transaction(async (tx) => {
    await x.rules[x.op.id]?.({
      tx,
      viewer: x.viewer,
      input,
      values: {},
      nested: {},
      where: [],
      id,
      operation: x.op,
    });
    const deleted = await rows(
      tx,
      sql`delete from ${ident(x.e.table)} where id = ${id}::uuid and (${where}) returning *`,
    );
    if (!deleted[0]) throw new HttpError(404, 'not_found', 'Not found, or not yours.');
    return deleted[0];
  });
}
