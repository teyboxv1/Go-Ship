import { sql } from 'drizzle-orm';
import { ident, rows, withUser, type Db, type Row } from './db';
import { applies, serves } from './policy';
import { addRelated } from './related';
import type { Operation, Policy, RuntimeContract, Viewer } from './types';

/*
 * What a response may show. Staff-only columns (cost price, margin) never leave the server through
 * an app operation. V1: when a table's read rules list fields, each row shows only the fields of
 * the rules the viewer reads it under (your own member row: your email; another member's row: the
 * name only). A rule made for one list (a calendar's dates) counts for that list only. A row the
 * viewer reads under no rule shows its id only (never more than allowed).
 */

/** When a row was made or changed is a detail too: shown only with every field of the row. */
const AUDIT = ['created_at', 'updated_at'];

type Seen = (entity: string, row: Row) => Row;

const hide = (c: RuntimeContract, entity: string, row: Row): Row => {
  const e = c.entities[entity];
  if (!e) return row;
  const out: Row = { ...row };
  for (const col of e.columns) if (col.staffOnly) delete out[col.column];
  return out;
};

/** Ids of `ids` the SQL condition holds for (own and tenant rules, decided by the database). */
async function holding(db: Db, table: string, ids: string[], cond: string, viewer: Viewer) {
  if (!ids.length) return new Set<string>();
  const list = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const found = await rows(
    db,
    sql`select id from ${ident(table)} where id in (${list}) and (${withUser(cond, viewer.id)})`,
  );
  return new Set(found.map((r) => String(r.id)));
}

/** Per row, the columns the viewer's read rules allow; null when no rule lists fields. */
export async function fieldRule(
  c: RuntimeContract,
  db: Db,
  op: Operation,
  viewer: Viewer,
  entity: string,
  all: Row[],
): Promise<((row: Row) => Set<string>) | null> {
  const e = c.entities[entity];
  const reads = c.policies.filter(
    (p) => p.entity === entity && p.action === 'read' && applies(c, p, viewer) && serves(p, op),
  );
  if (!e || !c.policies.some((p) => p.entity === entity && p.action === 'read' && p.fields))
    return null;
  const ids = all.map((r) => String(r.id));
  const own = e.ownSql ? await holding(db, e.table, ids, e.ownSql, viewer) : new Set<string>();
  const shop = e.tenantSql ? await holding(db, e.table, ids, e.tenantSql, viewer) : new Set();
  const every = [...e.columns.map((col) => col.column), ...AUDIT];
  const matches = (p: Policy, row: Row) => {
    const id = String(row.id);
    if (p.condition === 'all') return p.where.every((w) => String(row[w.column]) === w.value);
    if (p.condition === 'own' && p.party) return row[p.party] === viewer.id;
    if (p.condition === 'own') return own.has(id);
    return p.condition === 'tenant' && shop.has(id);
  };
  return (row) =>
    new Set(['id', ...reads.filter((p) => matches(p, row)).flatMap((p) => p.fields ?? every)]);
}

async function seen(c: RuntimeContract, db: Db, op: Operation, viewer: Viewer, all: Row[]) {
  const rules = new Map<string, ((row: Row) => Set<string>) | null>();
  rules.set(op.entity, await fieldRule(c, db, op, viewer, op.entity, all));
  for (const n of op.nested) {
    const lines = all.flatMap((r) => (Array.isArray(r[n.key]) ? (r[n.key] as Row[]) : []));
    rules.set(n.entity, await fieldRule(c, db, op, viewer, n.entity, lines));
  }
  const show: Seen = (entity, row) => {
    const out = hide(c, entity, row);
    const allowed = rules.get(entity)?.(row);
    const columns = new Set([
      ...(c.entities[entity]?.columns.map((x) => x.column) ?? []),
      ...AUDIT,
    ]);
    if (allowed)
      for (const k of Object.keys(out)) if (columns.has(k) && !allowed.has(k)) delete out[k];
    return out;
  };
  return show;
}

/**
 * Removes what the viewer may not see from an operation's answer: list items, a created or
 * changed row, and the lines written with it (`items`).
 */
export async function visible(
  c: RuntimeContract,
  db: Db,
  op: Operation,
  viewer: Viewer,
  body: unknown,
): Promise<unknown> {
  const isList =
    !!body && typeof body === 'object' && Array.isArray((body as { items?: unknown }).items);
  const all: Row[] = isList
    ? (body as { items: Row[] }).items
    : body && typeof body === 'object'
      ? [body as Row]
      : [];
  const show = await seen(c, db, op, viewer, all);
  const one = (row: Row) => {
    const out = show(op.entity, row);
    for (const n of op.nested)
      if (Array.isArray(row[n.key]))
        out[n.key] = (row[n.key] as Row[]).map((r) => show(n.entity, r));
    return out;
  };
  if (isList) {
    const b = body as { items: Row[]; nextCursor: string | null };
    const items = b.items.map(one);
    await addRelated(c, db, op, viewer, items);
    return { ...b, items };
  }
  return all.length ? one(all[0]!) : body;
}
