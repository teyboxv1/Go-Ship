import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { tenantPath } from '../access/tenant-path';
import { isAccountTable } from '../ownership';
import { ownerColumn, ownerParent } from '../resolve';
import type { RowKind } from '../security/oracle';
import { directWriteColumns } from './direct-columns';
import { writeColumns } from './grant-columns';
import { collisionPrep } from './pgtap-collisions';
import { payloadOf, rowValues, type Json, type Refs } from './pgtap-payload';
import { rowId } from './pgtap-fixtures';
import type { World } from './pgtap-world';
import { hasDefault } from './rpc-parts';
import { lit, q } from './sql';

/*
 * C2-D: the statements a security probe runs, on the table (as PostgREST would) or through the
 * entity's database function. A statement that cannot be built is a reason (the case is then
 * reported unsupported on Supabase, never silently skipped).
 */

type C = BackendContractContent;
export type Action = 'read' | 'create' | 'update' | 'delete';
export interface Statement {
  prep?: string;
  action: string;
}

/** Where a probe acts: which row kind, the columns it sets, the links it overrides. */
export interface Target {
  row: RowKind;
  n: number;
  /** column → JSON value written on top of the defaults. */
  set?: Record<string, Json>;
  /** entity → row kind its references point at (defaults to the target's own kind). */
  links?: Record<string, RowKind>;
  /** C3-D1: an allowed create first clears fixture rows it would collide with on a unique key. */
  clear?: boolean;
}

const freshId = (n: number) => rowId(n, 9);

/**
 * References of a written row: the owner parent and shop hop follow the target's kind. A
 * reference to a row of another kind that could not be built is recorded in `missing` (the
 * statement is then unsupported: a refusal of a null link would prove nothing).
 */
export function refsFor(
  c: C,
  w: World,
  e: ContractEntity,
  t: Target,
  missing: string[] = [],
): Refs {
  const follow = new Set<string>();
  const parent = e.owner.via === 'relation' ? ownerParent(c.entities, e) : undefined;
  if (parent) follow.add(parent.name);
  const path = tenantPath(c, e);
  if (path.kind === 'path') follow.add(path.hops[0]!.to);
  return (entity) => {
    const kind = t.links?.[entity] ?? (follow.has(entity) ? t.row : 'base');
    const id = w.row(entity, kind);
    if (!id && kind !== 'base') missing.push(`${kind} ${entity}`);
    return id;
  };
}

/** Columns without a default that a whole new row must name. */
const required = (e: ContractEntity) =>
  e.fields.filter((f) => !hasDefault(e, f)).map((f) => f.column);

/** One statement on the table itself. */
export function tableStatement(
  c: C,
  w: World,
  e: ContractEntity,
  action: Action,
  t: Target,
  column?: string,
  /** Name every required column too (a bypass attempt: any refusal is the answer). */
  whole = false,
  /**
   * R-D: a statement that must be refused writes what the grants name (`writeColumns`), as
   * before; one that must succeed writes only what a direct operation accepts (direct-columns).
   */
  attempt = whole,
): Statement | string {
  const table = `public.${q(e.table)}`;
  const writable = (a: 'create' | 'update') =>
    attempt ? writeColumns(c, e, a) : directWriteColumns(c, e, a);
  if (action === 'create') {
    if (isAccountTable(e)) return 'rows of this table are made by the sign-up trigger';
    const cols = [
      ...new Set([
        ...writable('create'),
        ...(whole ? required(e) : []),
        ...Object.keys(t.set ?? {}),
      ]),
    ];
    const missing = required(e).filter((x) => !cols.includes(x));
    if (missing.length)
      return `a new row needs ${missing.join(', ')}, which this caller may not set`;
    const missingRefs: string[] = [];
    const values = { ...rowValues(e, cols, t.n, refsFor(c, w, e, t, missingRefs)), ...t.set };
    if (missingRefs.length) return `no ${missingRefs.join(', ')} row could be built to link`;
    const absent = required(e).filter((x) => values[x] === null);
    if (absent.length) return `no row to link for ${absent.join(', ')}`;
    const list = Object.keys(values).map(q).join(', ');
    return {
      prep: t.clear ? collisionPrep(c, e, values) : undefined,
      action: `insert into ${table} (${list}) select ${list} from jsonb_populate_record(null::${table}, ${lit(JSON.stringify(values))}::jsonb)`,
    };
  }
  if (action === 'delete') {
    const prep = w.fresh(e.name, t.row, freshId(t.n));
    if (!prep) return `no ${e.name} row of this kind can be copied to delete`;
    return { prep, action: `delete from ${table} where id = ${lit(freshId(t.n))}` };
  }
  const id = w.row(e.name, t.row);
  if (!id) return `no ${t.row} ${e.name} row could be built`;
  if (action === 'read')
    return { action: `select ${column ? q(column) : '1'} from ${table} where id = ${lit(id)}` };
  const set = t.set ?? {};
  const col = column ?? writable('update').find((x) => x !== 'id' && x !== ownerColumn(e));
  if (!col && !Object.keys(set).length) return 'no column a direct update may set';
  const sets = Object.keys(set).length
    ? Object.entries(set).map(([k, v]) => `${q(k)} = ${v === null ? 'null' : lit(String(v))}`)
    : [`${q(col!)} = ${q(col!)}`];
  return { action: `update ${table} set ${sets.join(', ')} where id = ${lit(id)}` };
}

/** One call of the operation's database function. */
export function functionStatement(
  c: C,
  w: World,
  op: Operation,
  fn: string,
  t: Target,
  extra: Record<string, Json> = {},
  prepState?: string,
): Statement | string {
  const e = c.entities.find((x) => x.name === op.entities[0])!;
  let prep: string | undefined;
  let id: string | undefined;
  if (op.effect === 'delete') {
    prep = w.fresh(e.name, t.row, freshId(t.n)) ?? undefined;
    if (!prep) return `no ${e.name} row of this kind can be copied to delete`;
    id = freshId(t.n);
  } else if (op.effect !== 'create') {
    id = w.row(e.name, t.row) ?? undefined;
    if (!id) return `no ${t.row} ${e.name} row could be built`;
  }
  const state = op.effect === 'transition' ? stateOf(c, op, prepState) : undefined;
  if (state && id)
    prep = `update public.${q(e.table)} set ${q(state.column)} = ${lit(state.value)} where id = ${lit(id)}`;
  const missingRefs: string[] = [];
  const payload = { ...payloadOf(c, op, t.n, refsFor(c, w, e, t, missingRefs), id), ...extra };
  if (missingRefs.length) return `no ${missingRefs.join(', ')} row could be built to link`;
  return { prep, action: `select public.${q(fn)}(${lit(JSON.stringify(payload))}::jsonb)` };
}

/** The state column of a status move and the state to start from (one it may leave, by default). */
export function stateOf(c: C, op: Operation, state?: string) {
  const e = c.entities.find((x) => x.name === op.entities[0]);
  const m = c.stateMachines.find(
    (x) => x.entity === op.entities[0] && x.transitions.some((t) => t.operation === op.id),
  );
  const column = e?.fields.find((f) => f.name === m?.field || f.column === m?.field)?.column;
  const from = m?.transitions.find((t) => t.operation === op.id)?.from;
  const value = state ?? from;
  return column && value ? { column, value } : undefined;
}

/** A state the operation may not move a row out of, when the machine has one. */
export function blockedState(c: C, op: Operation) {
  const m = c.stateMachines.find(
    (x) => x.entity === op.entities[0] && x.transitions.some((t) => t.operation === op.id),
  );
  const froms = new Set(m?.transitions.filter((t) => t.operation === op.id).map((t) => t.from));
  return m?.states.find((s) => !froms.has(s));
}
