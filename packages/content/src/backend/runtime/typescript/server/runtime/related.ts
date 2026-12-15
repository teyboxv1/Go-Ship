import { sql } from 'drizzle-orm';
import { ident, rows, type Db, type Row } from './db';
import { scope } from './policy';
import type { Operation, RuntimeContract, Viewer } from './types';
import { fieldRule } from './visible';

/*
 * The names a list shows for the rows it points at (a tool's owner). Runs after the list's own
 * rows are stripped to what the viewer may see, so a link the viewer may not see gives no name.
 * The linked table's own read rules decide each name: its rows and its fields. Without permission
 * the name is left out, and nothing else of the linked row ever leaves the server. One query per
 * linked table, however many rows.
 */
export async function addRelated(
  c: RuntimeContract,
  db: Db,
  op: Operation,
  viewer: Viewer,
  items: Row[],
): Promise<void> {
  const related = op.related ?? [];
  for (const entity of new Set(related.map((r) => r.entity))) {
    const e = c.entities[entity];
    const links = related.filter((r) => r.entity === entity);
    const ids = [
      ...new Set(items.flatMap((x) => links.map((r) => x[r.column]).filter((id) => !!id))),
    ].map(String);
    const allowed = scope(c, entity, 'read', viewer, undefined, op);
    if (!e || !ids.length || !allowed) continue;
    const list = sql.join(
      ids.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const found = await rows(
      db,
      sql`select * from ${ident(e.table)} where id in (${list}) and (${allowed})`,
    );
    const rule = await fieldRule(c, db, op, viewer, entity, found);
    const byId = new Map(found.map((row) => [String(row.id), row]));
    for (const item of items)
      for (const r of links) {
        const row = byId.get(String(item[r.column]));
        if (row && (!rule || rule(row).has(r.field))) item[r.key] = row[r.field];
      }
  }
}
