import type { ContractEntity, ContractField } from '@go-ship/schemas';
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

/**
 * The owner path of a table, parsed in this one place (`bookings.customer_id`,
 * `payments.booking_id → bookings`): the owner column and, for ownership through a parent, the
 * parent table. Null when the table has no owner path.
 */
export function ownerRef(e: ContractEntity): { column: string; parentTable?: string } | null {
  if (!e.owner.path) return null;
  const [head, parent] = e.owner.path.split('→').map((s) => s.trim());
  const column = /\.(\w+)$/.exec(head ?? '')?.[1];
  if (!column) return null;
  return parent ? { column, parentTable: parent } : { column };
}

/** The owner column of a row-owned or tenant-owned table (`customer_id`), or ''. */
export const ownerColumn = (e: ContractEntity) => ownerRef(e)?.column ?? '';

/** The parent a `relation` owner path goes through, when it exists. */
export function ownerParent(entities: ContractEntity[], e: ContractEntity) {
  const t = ownerRef(e)?.parentTable;
  return t ? entities.find((x) => x.table === t) : undefined;
}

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
