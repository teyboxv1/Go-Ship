import type { ContractEntity, ContractField, FieldRef } from '@go-ship/schemas';
import { findName, snake } from './names';

/*
 * The one name resolver shared by the compiler and the validator (fix plan C0, task 1). Names the
 * AI drafted (`reviewer`, `startsAt`, `Pledge`) are matched to real columns and tables by fixed
 * rules, in order, and never fuzzily: an unknown name stays unresolved and is reported.
 */

export type ColumnHit = { column: string; field?: ContractField };
export type ColumnMiss = { unresolved: string; candidates: string[] };
export type ColumnResult = ColumnHit | ColumnMiss;

const AUDIT = ['created_at', 'updated_at'];

export const isMiss = (r: ColumnResult): r is ColumnMiss => 'unresolved' in r;

/** Every column of a table, audit columns included (for candidate lists). */
export const columnsOf = (e: ContractEntity) => [
  ...e.fields.map((f) => f.column),
  ...(e.audit ? AUDIT.filter((a) => !e.fields.some((f) => f.column === a)) : []),
];

/**
 * A column of `e` by name: exact column; exact name (case ignored); `snake(name)` as a column;
 * for link and owner columns, `<snake(name)>_id` (`reviewer` → `reviewer_id`, the column the
 * ownership line `Review: reviewer` generated); the audit columns every table gets.
 */
export function resolveColumn(e: ContractEntity, raw: string): ColumnResult {
  const name = raw.trim().replace(/\s+(asc|desc)$/i, '');
  const hit = (field: ContractField): ColumnHit => ({ column: field.column, field });
  const fields = e.fields;
  const exact =
    fields.find((f) => f.column === name) ??
    fields.find((f) => f.name.toLowerCase() === name.toLowerCase()) ??
    fields.find((f) => f.column === snake(name));
  if (exact) return hit(exact);
  const idCol = `${snake(name).replace(/_id$/, '')}_id`;
  const owner = ownerRef(e)?.column;
  const link = fields.find(
    (f) => f.column === idCol && (f.type === 'ref' || f.type === 'uuid' || f.column === owner),
  );
  if (link) return hit(link);
  if (e.audit && AUDIT.includes(snake(name))) return { column: snake(name) };
  return { unresolved: name, candidates: columnsOf(e) };
}

/** A table by the name the AI wrote (`pledges`, `Pledge`), or undefined. */
export function resolveEntity(entities: ContractEntity[], name: string) {
  const n = findName(
    entities.map((e) => e.name),
    name.trim(),
  );
  return (
    entities.find((e) => e.name === n) ?? entities.find((e) => e.table === name.trim()) ?? undefined
  );
}

/*
 * Owner paths and unique keys are typed references (C1): `[owner field]`, or `[link field,
 * parent id]` for ownership through a parent. Nothing is parsed here; v1 text is converted once,
 * at the version boundary (core/backend/versions).
 */

/** The column a field of `e` is stored in; the field name itself when it is unknown (reported by the validator). */
const columnOfField = (e: ContractEntity, field: string) =>
  e.fields.find((f) => f.name === field)?.column ?? field;

/** A reference to the field of `e` stored in `column`. */
export const fieldRef = (e: ContractEntity, column: string): FieldRef => ({
  entity: e.name,
  field: e.fields.find((f) => f.column === column)?.name ?? column,
});

/** The owner path of `e` through `column` (and, for ownership through a parent, the parent's id). */
export const ownerPath = (
  e: ContractEntity,
  column: string,
  parent?: ContractEntity,
): FieldRef[] => (parent ? [fieldRef(e, column), fieldRef(parent, 'id')] : [fieldRef(e, column)]);

/** The owner column and, for ownership through a parent, the parent entity's name. */
export function ownerRef(e: ContractEntity): { column: string; parent?: string } | null {
  const [own, parent] = e.owner.path;
  if (!own) return null;
  const column = columnOfField(e, own.field);
  return parent ? { column, parent: parent.entity } : { column };
}

/** The owner column of a row-owned or tenant-owned table (`customer_id`), or ''. */
export const ownerColumn = (e: ContractEntity) => ownerRef(e)?.column ?? '';

/** The parent a `relation` owner path goes through, when it exists. */
export function ownerParent(entities: ContractEntity[], e: ContractEntity) {
  const p = ownerRef(e)?.parent;
  return p ? entities.find((x) => x.name === p) : undefined;
}

/** A table whose rows are the users themselves (owned through their own id). */
export const ownsItself = (e: ContractEntity) => {
  const r = ownerRef(e);
  return !!r && !r.parent && r.column === 'id';
};

/** The columns of a unique key. */
export const uniqueColumns = (e: ContractEntity, group: FieldRef[]) =>
  group.map((r) => columnOfField(e, r.field));

/** A unique key from resolved columns. */
export const uniqueOf = (e: ContractEntity, columns: string[]) =>
  columns.map((c) => fieldRef(e, c));

/** `Table(col1, col2)` rule locations: the table and each column, resolved. */
export function resolveLocation(entities: ContractEntity[], location: string) {
  const m = /^\s*([^(]+)\(([^)]*)\)\s*$/.exec(location);
  if (!m) return null;
  const e = resolveEntity(entities, m[1]!);
  const cols = m[2]!
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return { table: m[1]!.trim(), entity: e, columns: e ? cols.map((c) => resolveColumn(e, c)) : [] };
}

/** Marker for compile-time names that did not resolve; the validator turns them into failures. */
export const UNRESOLVED = 'Unresolved reference: ';

export const unresolvedIssue = (what: string, miss: ColumnMiss | null, table?: string) =>
  `${UNRESOLVED}${what}${
    miss
      ? ` — no column "${miss.unresolved}"${table ? ` on ${table}` : ''} (columns: ${miss.candidates.join(', ')})`
      : ''
  }`;
