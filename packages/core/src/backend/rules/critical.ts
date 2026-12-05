import type { BackendContractContent, Invariant, Operation } from '@go-ship/schemas';
import { writeAction } from '../access/needs';
import { inputColumns } from '../compile/rpc-parts';
import { ownerColumn } from '../resolve';

/*
 * C0-critical rules (fix plan C0 task 10, a subset of §1.4 computable before C3's rule kinds):
 * enforced by the database (constraint, rls) or a transaction, invented by Go Ship
 * (`needsReview`), or located on an operation that writes money or owner columns.
 */

type C = Pick<BackendContractContent, 'entities' | 'operations' | 'stateMachines' | 'invariants'>;

/** The operations a rule location names (`placeOrder`, `createBooking, cancelBooking`). */
export const locationOps = (c: Pick<C, 'operations'>, v: Invariant): Operation[] =>
  v.location
    .split(',')
    .map((x) => c.operations.find((o) => o.id === x.trim()))
    .filter((o): o is Operation => !!o);

/** A command that writes a money column, or creates owned rows (the owner column is written). */
export function writesMoneyOrOwner(c: C, o: Operation): boolean {
  if (o.kind !== 'command') return false;
  const e = c.entities.find((x) => x.name === o.entities[0]);
  if (!e) return false;
  if (inputColumns(e, o).some((i) => i.field.type === 'money')) return true;
  return !!ownerColumn(e) && e.owner.via !== 'tenant' && writeAction(c, o) === 'create';
}

export function c0Critical(c: C, v: Invariant): boolean {
  if (['constraint', 'rls', 'transaction'].includes(v.enforcement) || v.needsReview) return true;
  return locationOps(c, v).some((o) => writesMoneyOrOwner(c, o));
}

/** Database rules need a compiled artifact; server rules are code the coding tool writes. */
export const databaseRule = (v: Invariant) =>
  v.enforcement === 'constraint' || v.enforcement === 'rls';

/** Critical rules only the coding tool can implement (C0 cannot check them: never "passed"). */
export const unverifiedRules = (c: C) =>
  c.invariants.filter((v) => !databaseRule(v) && c0Critical(c, v));
