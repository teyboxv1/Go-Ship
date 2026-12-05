import type {
  BackendContractContent,
  ContractTarget,
  Operation,
  OperationEffect,
} from '@go-ship/schemas';
import { hasDefault } from './compile/rpc-parts';
import { ownerColumn } from './resolve';

/*
 * Deterministic transport (fix plan C1). Never chosen from an operation's name. A direct table
 * write (Supabase: RLS + column grants) is allowed only when the database's row rules can enforce
 * everything the operation needs:
 * - the effect is create, update or delete, on its target table only (no nested rows, no
 *   status move of this or another table);
 * - no preconditions, no lock or unique-claim transaction;
 * - no transaction, service or job rule names the operation;
 * - a create leaves no server-set column to fill (other than the owner, defaults and calculated
 *   columns), and money is not written while money matters.
 * Otherwise it runs as a guarded database function (Supabase) or a server handler with a
 * transaction (own server). Queries read the table, except totals (a database function).
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'stateMachines' | 'invariants' | 'queryPatterns'
>;

const DIRECT: OperationEffect[] = ['create', 'update', 'delete'];

/** Status moves this operation makes on tables other than its target. */
export const secondaryMoves = (c: Pick<C, 'stateMachines'>, op: Operation) =>
  c.stateMachines.filter(
    (m) => m.entity !== op.target.entity && m.transitions.some((t) => t.operation === op.id),
  );

/** Server-only columns with no default that a direct insert would leave empty (the owner is filled). */
function serverSetOnCreate(c: C, op: Operation): string[] {
  const e = c.entities.find((x) => x.name === op.target.entity);
  if (!e) return [];
  const owner = ownerColumn(e);
  return e.fields
    .filter((f) => f.serverOnly && f.column !== owner && !hasDefault(e, f))
    .map((f) => f.column);
}

const writesMoney = (c: C, op: Operation) => {
  const e = c.entities.find((x) => x.name === op.target.entity);
  const nested = op.nested.flatMap((n) => c.entities.filter((x) => x.name === n.entity));
  return [e, ...nested].some((x) => x?.fields.some((f) => f.type === 'money'));
};

/** Why the operation cannot be a direct table write; [] when it can. */
export function serverReasons(c: C, op: Operation, moneyHigh: boolean): string[] {
  if (op.effect === 'read') return [];
  const out: string[] = [];
  if (!DIRECT.includes(op.effect)) out.push(`its effect is ${op.effect}`);
  if (op.nested.length) out.push('it writes nested rows');
  if (secondaryMoves(c, op).length) out.push('it moves the status of another table');
  if (op.preconditions.length) out.push('it has preconditions');
  if (op.transaction) out.push('it locks or claims rows in a transaction');
  const rule = c.invariants.find(
    (v) => v.location === op.id && ['transaction', 'service', 'job'].includes(v.enforcement),
  );
  if (rule) out.push(`${rule.id} (${rule.enforcement}) names it`);
  if (op.effect === 'create' && serverSetOnCreate(c, op).length)
    out.push(`the server must set ${serverSetOnCreate(c, op).join(', ')}`);
  if (moneyHigh && writesMoney(c, op)) out.push('it writes money');
  return out;
}

/** The transport of an operation on `target`. */
export function transportFor(
  c: C,
  op: Operation,
  target: ContractTarget,
  moneyHigh: boolean,
): Operation['transport'] {
  if (target === 'typescript' || target === 'laravel') return 'http';
  if (op.exposure === 'internal') return 'edge';
  if (op.effect === 'read')
    return c.queryPatterns.some((p) => p.by === op.id && p.aggregate) ? 'rpc' : 'table';
  return serverReasons(c, op, moneyHigh).length ? 'rpc' : 'table';
}

/** Idempotency keys for writes that claim rows or money (a retried request must not repeat them). */
export const needsIdempotency = (c: C, op: Operation, moneyHigh: boolean) =>
  op.effect === 'read' || !!op.transaction || (moneyHigh && writesMoney(c, op));
