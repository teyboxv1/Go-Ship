import type { BackendContractV2Content, BackendContractV3Content } from '@go-ship/schemas';
import { grantsFromPolicies } from '../grants/from-policies';

/*
 * v2 → v3, pure and without AI (fix plan C2 checkpoint A). It only adds data with explicit
 * provenance: one grant proposal per stored policy (`source: policy`, with the compiler that
 * derived it), never confirmed. Policies stay as they are and still decide access.
 */
export function upgradeV2ToV3(v2: BackendContractV2Content): BackendContractV3Content {
  return {
    ...v2,
    version: 3,
    grants: grantsFromPolicies(v2),
    // A v1 row keeps the version it was stored as.
    upgradedFrom: v2.upgradedFrom ?? { version: 2, compilerVersion: v2.compilerVersion },
  };
}
