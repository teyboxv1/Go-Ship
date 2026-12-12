import type { BackendContractContent } from '@go-ship/schemas';
import type { Identity } from '../identity';
import { preconditionPlan } from './plan';
import { preconditionTriggersSql } from './triggers';

type Partial4 = Pick<BackendContractContent, 'entities'> &
  Partial<
    Pick<BackendContractContent, 'invariants' | 'stateMachines' | 'operations' | 'validation'>
  >;

/** The plan of any contract shape (a structure-only one has no typed rule, so nothing). */
export const preconditionsPlan = (c: Partial4) =>
  preconditionPlan({
    entities: c.entities,
    invariants: c.invariants ?? [],
    stateMachines: c.stateMachines ?? [],
    operations: c.operations ?? [],
    ...(c.validation ? { validation: c.validation } : {}),
  });

/** C3-C2: the database artifacts of the compiled preconditions, after the tables (re-runnable). */
export const preconditionsSql = (c: Partial4, identity: Identity): string[] =>
  preconditionTriggersSql(preconditionsPlan(c).compiled, identity.users === 'auth.users');

/**
 * What a rollback from `to` to `from` keeps on purpose: the precondition triggers `to` added. The
 * rollback never re-creates or drops a function, so the guarded functions stay; their direct-write
 * guards and lock triggers stay with them (fail closed, never an unguarded path).
 */
export function preconditionsKept(from: Partial4, to: Partial4): string[] {
  const before = new Set(preconditionsPlan(from).compiled.map((a) => a.name));
  return preconditionsPlan(to)
    .compiled.filter((a) => !before.has(a.name))
    .map((a) => `${a.name} (goship:${a.id})`);
}

export { preconditionPlan, preconditionRules, preconditionsOf } from './plan';
export { preconditionSql } from './rpc';
export { preNames } from './triggers';
export type { PathStep, PreArtifact, PrePlan, PreTest } from './types';
