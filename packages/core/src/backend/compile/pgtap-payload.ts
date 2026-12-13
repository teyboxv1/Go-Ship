import type {
  BackendContractContent,
  ContractEntity,
  ContractField,
  Operation,
} from '@go-ship/schemas';
import { movesOf, multiTarget, TARGET_KEY } from './moves';
import { inputColumns } from './rpc-parts';

/*
 * C2-D: JSON values and database-function payloads for the generated security tests. Every
 * written row gets values of its own (`n`): unique text, a free time slot in 2031, numbers
 * inside the column's checks. A reference points at the row `refs` names for its table.
 */

type C = BackendContractContent;
export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
export type Refs = (entity: string) => string | null;

const isEnd = (e: ContractEntity, f: ContractField) =>
  /(^|_)(end|ends|until|finish|to|checkout|return)(_|$)/i.test(f.column) ||
  e.exclusions.some((x) => x.end === f.column) ||
  e.checks.some((x) => x.kind === 'compare' && x.other === f.column && !!x.op?.startsWith('<'));

const day = (n: number) => new Date(Date.UTC(2031, 0, 1 + n)).toISOString().slice(0, 10);

function number(e: ContractEntity, f: ContractField, base: number) {
  const r = e.checks.find((x) => x.kind === 'range' && x.column === f.column);
  let v = base;
  if (r?.max !== undefined) v = Math.min(v, r.max);
  if (r?.min !== undefined) v = Math.max(v, r.min);
  return v;
}

/** A valid JSON value for one column of the n-th written row. */
export function jsonValue(e: ContractEntity, f: ContractField, n: number, refs: Refs): Json {
  const allowed = e.checks.find((x) => x.kind === 'in' && x.column === f.column)?.values?.[0];
  if (allowed) return allowed;
  switch (f.type) {
    case 'ref':
      return refs(f.ref ?? '');
    case 'uuid':
      return null;
    case 'int':
    case 'numeric':
      return number(e, f, 1);
    case 'money':
      return number(e, f, 1000);
    case 'bool':
      return false;
    case 'date':
      return day(n * 2 + (isEnd(e, f) ? 1 : 0));
    case 'timestamptz':
      return `${day(n * 2)}T${isEnd(e, f) ? '11' : '10'}:00:00Z`;
    case 'enum':
      return f.enumValues?.[0] ?? null;
    case 'jsonb':
      return [];
    default:
      return /email/i.test(f.column) ? `gs${n}@security.test` : `gs-${n}-${f.name}`.slice(0, 30);
  }
}

/** Column → value of a whole row the caller writes (only `columns`). */
export function rowValues(e: ContractEntity, columns: string[], n: number, refs: Refs) {
  const out: Record<string, Json> = {};
  for (const f of e.fields.filter((x) => columns.includes(x.column) && !x.derived))
    out[f.column] = jsonValue(e, f, n, refs);
  return out;
}

/** The payload of a database function: its inputs, the target row id, its nested rows. */
export function payloadOf(c: C, op: Operation, n: number, refs: Refs, id?: string) {
  const e = c.entities.find((x) => x.name === op.entities[0])!;
  const out: Record<string, Json> = id ? { id } : {};
  // C3-D1: a move with several targets is told which (the generated cases use the first declared).
  const moves = movesOf(c, op);
  if (id && multiTarget(moves)) out[TARGET_KEY] = moves.targets[0]!.to;
  for (const i of inputColumns(e, op)) out[i.key] = jsonValue(e, i.field, n, refs);
  for (const nest of op.nested) {
    const ne = c.entities.find((x) => x.name === nest.entity);
    if (!ne) continue;
    const row: Record<string, Json> = {};
    for (const i of inputColumns(ne, { input: nest.input }))
      row[i.key] = jsonValue(ne, i.field, n, refs);
    out[nest.key] = nest.link === 'parent' ? row : [row];
  }
  return out;
}

/** The payload key a function would read for a column, when it takes one. */
export const keyOf = (c: C, op: Operation, column: string) =>
  inputColumns(
    c.entities.find((x) => x.name === op.entities[0])!,
    op,
  ).find((i) => i.field.column === column)?.key;
