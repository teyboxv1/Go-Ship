import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { grantsFromPolicies } from './from-policies';

/*
 * The grants of a validated contract (C2 checkpoint A): the draft's and any decision's proposals
 * as they are, then one proposal per containment policy, re-derived from the final policies so a
 * stored contract and a fresh compile of the same draft carry the same grants. A policy whose
 * meaning a draft grant already proposes adds nothing (same id = same meaning).
 */
export function refreshGrants(
  c: Pick<
    BackendContractContent,
    'grants' | 'entities' | 'roles' | 'policies' | 'stateMachines' | 'compilerVersion'
  >,
): Grant[] {
  const kept = c.grants.filter((g) => g.source.kind !== 'policy');
  const ids = new Set(kept.map((g) => g.id));
  return [...kept, ...grantsFromPolicies(c).filter((g) => !ids.has(g.id))];
}
