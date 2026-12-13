import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { ownerColumn } from '../resolve';
import type { PlannedCase } from '../security/cases';
import { writeColumns } from './grant-columns';
import { jsonValue, keyOf } from './pgtap-payload';
import { EXPECT, type Probe } from './pgtap-probe';
import {
  functionStatement,
  tableStatement,
  type Action,
  type Statement,
  type Target,
} from './pgtap-surface';
import { CAST, type World } from './pgtap-world';
import { inputColumns } from './rpc-parts';
import { lit, q } from './sql';

/*
 * C2-D T-SEC-2 on Supabase: each grant case becomes one probe. Reads and field cases act on the
 * table (as a PostgREST client can); writes go through the grant's operation, its database
 * function when it has one; `direct-table` makes the function's change on the table instead.
 */

type C = BackendContractContent;
export interface Ctx {
  c: C;
  world: World;
  /** Operation id → its database function name. */
  fns: Map<string, string>;
  /** Functions with TODO lines: a call that should succeed cannot be checked yet. */
  unfinished: Set<string>;
}

/** Why a probe of an unfinished function cannot be run, when it cannot. */
export const unfinishedReason = (x: Ctx, action: string, expect: string, positive = false) => {
  const fn = /^select public\."([^"]+)"/.exec(action)?.[1];
  return fn &&
    x.unfinished.has(fn) &&
    (positive || expect === EXPECT.allow || expect === EXPECT.denyUnchanged)
    ? `${fn} still has TODO lines; a call that runs to the end cannot be checked until they are filled in`
    : undefined;
};

/** Does the function take `column` of `entity` from its payload (main row or its lines)? */
function carries(c: C, op: Operation, column: string, entity: string) {
  const main = op.entities[0] === entity && !!keyOf(c, op, column);
  const e = c.entities.find((x) => x.name === entity);
  const nested = op.nested.some(
    (n) =>
      n.entity === entity &&
      !!e &&
      inputColumns(e, { input: n.input }).some((i) => i.field.column === column),
  );
  return main || nested;
}

const NESTED_KINDS = new Set(['allowed', 'no-role', 'signed-out', 'invalid-link']);

export const whoOf = (k: PlannedCase) => (k.caller === 'guest' ? null : CAST[k.caller]);

const TABLE_KINDS = new Set(['field-read', 'field-write', 'server-field', 'direct-table']);

/** A column the function writes that a direct write may not (what a bypass would reach). */
function functionOnly(c: C, e: ContractEntity, op: Operation, action: 'create' | 'update') {
  const direct = writeColumns(c, e, action);
  const taken = e.fields.filter((f) => !!keyOf(c, op, f.column)).map((f) => f.column);
  const server = e.fields
    .filter((f) => f.serverOnly && !f.derived && f.column !== 'id')
    .map((f) => f.column);
  return [...taken, ...server].find((col) => !direct.includes(col) && col !== ownerColumn(e));
}

function statementOf(x: Ctx, k: PlannedCase, n: number): Statement | string {
  const { c, world } = x;
  const e = c.entities.find((y) => y.name === k.entity)!;
  const op = c.operations.find((o) => o.id === k.operation);
  const fn = op && x.fns.get(op.id);
  const action = k.action as Action;
  const t: Target = { row: k.row, n };
  // Rows written only inside another operation (an order's lines): probed through its function.
  const nester =
    !op && action === 'create'
      ? c.operations.find((o) => x.fns.has(o.id) && o.nested.some((m) => m.entity === e.name))
      : undefined;
  if (nester) {
    if (!NESTED_KINDS.has(k.kind))
      return `${e.name} rows are written only inside ${nester.id}; its function cases cover this`;
    if (k.link && !carries(c, nester, k.link.column, e.name))
      return `${nester.id} sets ${k.link.column} itself; a caller cannot name another row`;
    const links = k.link ? { [k.link.target]: k.link.row } : undefined;
    return functionStatement(c, world, nester, x.fns.get(nester.id)!, { ...t, links });
  }
  if (k.link) {
    const id = world.row(k.link.target, k.link.row);
    if (!id) return `no ${k.link.row} ${k.link.target} row could be built`;
    t.set = { [k.link.column]: id };
    if (fn && op) {
      if (!carries(c, op, k.link.column, e.name))
        return `${op.id} sets ${k.link.column} itself; a caller cannot name another row`;
      return functionStatement(c, world, op, fn, {
        ...t,
        set: undefined,
        links: { [k.link.target]: k.link.row },
      });
    }
  }
  if (k.kind === 'direct-table') {
    if (!op || action === 'read' || action === 'delete')
      return 'the function makes no write a table could';
    const col = functionOnly(c, e, op, action);
    if (!col) return 'the function writes nothing a direct write may not';
    const f = e.fields.find((y) => y.column === col)!;
    const set = { [col]: jsonValue(e, f, n, () => world.row(f.ref ?? '', 'base')) };
    return tableStatement(c, world, e, action, { ...t, set }, col, true);
  }
  if (k.kind === 'other-owner' && action === 'create' && k.expect === 'deny') {
    // A row created as owned by another user (the function ignores an owner it does not take).
    const owner = ownerColumn(e);
    if (fn && op)
      return functionStatement(c, world, op, fn, t, { [keyOf(c, op, owner) ?? owner]: CAST.peer });
    t.set = { ...t.set, [owner]: CAST.peer };
  }
  if (fn && op && !TABLE_KINDS.has(k.kind) && action !== 'read') {
    if (
      k.caller === 'guest' &&
      k.expect === 'deny' &&
      op.exposure === 'public' &&
      c.auth.guestAllowed
    )
      return `${op.id} is open to signed-out visitors by design; this rule's refusal applies to the table`;
    return functionStatement(c, world, op, fn, t);
  }
  if (k.column && (k.kind === 'field-write' || k.kind === 'server-field') && action !== 'read') {
    const f = e.fields.find((y) => y.column === k.column)!;
    t.set = { ...t.set, [k.column]: jsonValue(e, f, n, (r) => world.row(r, 'base')) };
  }
  return tableStatement(
    c,
    world,
    e,
    action,
    { ...t, clear: k.kind === 'allowed' },
    k.column,
    false,
    k.expect === 'deny',
  );
}

/** The probe of one grant case, or why Supabase cannot run it. */
export function grantProbe(x: Ctx, k: PlannedCase, n: number): Probe | string {
  const s = statementOf(x, k, n);
  if (typeof s === 'string') return s;
  const e = x.c.entities.find((y) => y.name === k.entity)!;
  const viaFunction = s.action.startsWith('select public.');
  let expect: string =
    k.expect === 'allow' ? EXPECT.allow : viaFunction ? EXPECT.denyFunction : EXPECT.denyTable;
  let watch: string | undefined;
  if (k.kind === 'other-owner' && k.action === 'create' && k.expect === 'deny' && ownerColumn(e)) {
    // Refused, or the owner given was ignored: no row is created as the other user's.
    watch = `select count(*) from public.${q(e.table)} where ${q(ownerColumn(e))} = ${lit(CAST.peer)}`;
    expect = EXPECT.denyUnchanged;
  }
  const unfinished = unfinishedReason(x, s.action, expect, k.kind === 'allowed');
  if (unfinished) return unfinished;
  return {
    who: whoOf(k),
    prep: s.prep,
    action: s.action,
    watch,
    expect,
    needs: x.world.needs(s.action) ?? undefined,
  };
}
