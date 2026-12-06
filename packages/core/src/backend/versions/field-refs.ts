import type { ContractEntityV1, FieldRef } from '@go-ship/schemas';

/** What these helpers read of an entity (the same in v1 and v2). */
type Ent = Pick<ContractEntityV1, 'name' | 'table' | 'fields'>;

/*
 * The compatibility boundary: the only place v1 owner-path text is parsed (C1). v1 stored columns and owner paths as text (`payments.booking_id → bookings`); v2 stores typed
 * references. These convert between the two for the upgrader, and back for display and the
 * lossless round-trip check.
 */

/** The field of `e` whose column is `column`, as a reference; null when no field has it. */
export function columnRef(e: Ent, column: string): FieldRef | null {
  const f = e.fields.find((x) => x.column === column.trim());
  return f ? { entity: e.name, field: f.name } : null;
}

/** The column a reference names, or null when it does not resolve. */
export function refColumn(entities: Ent[], r: FieldRef): string | null {
  const e = entities.find((x) => x.name === r.entity);
  return e?.fields.find((f) => f.name === r.field)?.column ?? null;
}

/**
 * A v1 owner path as references: `[owner column]`, or `[link column, parent id]` for ownership
 * through a parent. `[]` for no path; null when a part does not resolve.
 */
export function ownerPathRefs(entities: Ent[], e: ContractEntityV1): FieldRef[] | null {
  const text = e.owner.path.trim();
  if (!text) return [];
  const [head, parentTable, ...rest] = text.split('→').map((s) => s.trim());
  const m = /^(\w+)\.(\w+)$/.exec(head ?? '');
  if (!m || m[1] !== e.table || rest.length) return null;
  const own = columnRef(e, m[2]!);
  if (!own) return null;
  if (parentTable === undefined) return [own];
  const parent = entities.find((x) => x.table === parentTable);
  const id = parent && columnRef(parent, 'id');
  return id ? [own, id] : null;
}

/** The v1 text of an owner path (`payments.booking_id → bookings`); null when a ref does not resolve. */
export function ownerPathText(entities: Ent[], path: FieldRef[]): string | null {
  if (!path.length) return '';
  const table = (r: FieldRef) => entities.find((x) => x.name === r.entity)?.table;
  const [own, parent] = path;
  const col = refColumn(entities, own!);
  if (!col || !table(own!)) return null;
  const head = `${table(own!)}.${col}`;
  if (!parent) return head;
  return table(parent) ? `${head} → ${table(parent)}` : null;
}

/** A v1 unique group (column names) as references; null when a column does not resolve. */
export function uniqueRefs(e: Ent, group: string[]): FieldRef[] | null {
  const refs = group.map((c) => columnRef(e, c));
  return refs.every((r): r is FieldRef => r !== null) ? refs : null;
}
