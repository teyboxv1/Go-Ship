import type { BackendContractContent, BackendContractV3Content } from '@go-ship/schemas';
import { typeRules } from '../typing';

/*
 * v3 → v4, pure and without AI (fix plan C3 checkpoint A). Every rule is typed from Go Ship's own
 * structures only (no draft spec exists for a stored v3 row); what they cannot type is unresolved
 * with a decision. Nothing else changes: entities, operations, policies, grants, holds and findings
 * are carried as stored, so an upgraded contract gives no operation more than it had.
 */
export function upgradeV3ToV4(v3: BackendContractV3Content): BackendContractContent {
  const { upgradedFrom, ...rest } = v3;
  return typeRules({
    ...rest,
    version: 4,
    // A `kind` string was never written before v4; the typing pass sets it from structure.
    invariants: v3.invariants.map(({ kind: _kind, ...v }) => v),
    // A v1 or v2 row keeps the version it was stored as.
    upgradedFrom: upgradedFrom ?? { version: 3, compilerVersion: v3.compilerVersion },
  });
}
