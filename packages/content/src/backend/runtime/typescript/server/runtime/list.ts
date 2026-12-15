import { sql, type SQL } from 'drizzle-orm';
import { ident, rows, withUser } from './db';
import { HttpError } from './errors';
import type { Ctx } from './handlers';
import { equals, scope } from './policy';
import type { Entity, ListQuery } from './types';

const NUMBER = new Set(['int', 'money', 'numeric']);

/** One query-string value, checked against the column type before the database sees it. */
function checked(f: ListQuery['filters'][number], v: string): string {
  const bad =
    (NUMBER.has(f.type) && !Number.isFinite(Number(v))) ||
    ((f.type === 'date' || f.type === 'timestamptz') && Number.isNaN(Date.parse(v))) ||
    ((f.type === 'uuid' || f.type === 'ref') && !/^[0-9a-f-]{36}$/i.test(v)) ||
    (f.type === 'bool' && v !== 'true' && v !== 'false');
  if (bad) throw new HttpError(400, 'invalid_filter', `${f.key} is not a valid value.`);
  return v;
}

const like = (v: string) => `%${v.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

/** The list's fixed slice, the filters the caller sent (`?brand=`, `?priceMax=`, `?q=`), its sort. */
function filtersFor(e: Entity, q: ListQuery, query: Record<string, string | undefined>) {
  const where: SQL[] = q.where.map((w) => equals(e, w.column, w.value));
  for (const f of q.filters) {
    const v = query[f.key];
    if (f.match === 'range') {
      const min = query[`${f.key}Min`];
      const max = query[`${f.key}Max`];
      if (min !== undefined) where.push(sql`${ident(f.column)} >= ${checked(f, min)}`);
      if (max !== undefined) where.push(sql`${ident(f.column)} <= ${checked(f, max)}`);
      if (v !== undefined) where.push(equals(e, f.column, checked(f, v)));
    } else if (v !== undefined)
      where.push(
        f.match === 'contains'
          ? sql`${ident(f.column)} ilike ${like(v)}`
          : equals(e, f.column, checked(f, v)),
      );
  }
  if (query.q && q.search.length)
    where.push(
      sql`(${sql.join(
        q.search.map((col) => sql`${ident(col)} ilike ${like(query.q!)}`),
        sql` or `,
      )})`,
    );
  const want = query.sort?.replace(/^-/, '');
  const by = q.sort.find((s) => s.key === want);
  const order = by
    ? sql` order by ${ident(by.column)} ${sql.raw(query.sort!.startsWith('-') ? 'desc' : 'asc')}, id`
    : e.audit
      ? sql` order by created_at desc, id`
      : sql` order by id`;
  return { where, order };
}

/**
 * Totals of the rows the viewer may see (a dashboard): one row per group with `count` and
 * `<column>_sum` per summed column. Column names come from the contract, never the request.
 */
function totals(x: Ctx, a: NonNullable<ListQuery['aggregate']>, where: SQL) {
  const picks: SQL[] = [
    ...a.group.map((col) => ident(col)),
    ...(a.count ? [sql`count(*)::int as count`] : []),
    ...a.sum.map((col) => sql`coalesce(sum(${ident(col)}), 0) as ${ident(`${col}_sum`)}`),
  ];
  const group = a.group.length
    ? sql` group by ${sql.join(a.group.map(ident), sql`, `)} order by ${sql.join(a.group.map(ident), sql`, `)}`
    : sql``;
  return rows(
    x.db,
    sql`select ${sql.join(picks, sql`, `)} from ${ident(x.e.table)} where ${where}${group}`,
  );
}

/**
 * A list the viewer may see, a page at a time (at most 100 rows): the access scope, the list's
 * fixed slice and the caller's filters, then the business rule's own conditions (`where.push`).
 */
export async function list(x: Ctx, query: Record<string, string | undefined>) {
  const allowed = scope(x.c, x.op.entity, 'read', x.viewer, undefined, x.op);
  if (!allowed) return { items: [], nextCursor: null };
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
  const offset = Math.max(Number(query.cursor) || 0, 0);
  const q = x.op.query ?? { where: [], aggregate: null, filters: [], search: [], sort: [] };
  const { where, order } = filtersFor(x.e, q, query);
  if (q.mine) where.push(withUser(q.mine, x.viewer.id));
  await x.rules[x.op.id]?.({
    tx: x.db,
    viewer: x.viewer,
    input: query,
    values: {},
    nested: {},
    where,
    id: null,
    operation: x.op,
  });
  const all = sql.join(
    [allowed, ...where].map((w) => sql`(${w})`),
    sql` and `,
  );
  if (q.aggregate) return { items: await totals(x, q.aggregate, all), nextCursor: null };
  const items = await rows(
    x.db,
    sql`select * from ${ident(x.e.table)} where ${all}${order} limit ${limit} offset ${offset}`,
  );
  return { items, nextCursor: items.length === limit ? String(offset + limit) : null };
}
