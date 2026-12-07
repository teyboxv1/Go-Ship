import type { BackendContractContent } from '@go-ship/schemas';
import type { PlannedCase } from './cases';
import { securityGrantCases } from './rules';
import { functionAndHeldCases } from './function-cases';

/*
 * C2-D: the security plan of a contract: T-SEC-2 cases of its confirmed grants, T-SEC-4 cases of
 * its database functions, and its held operations. Deterministic (same contract, same plan).
 */

export function securityPlan(c: BackendContractContent): PlannedCase[] {
  const all = [...securityGrantCases(c), ...functionAndHeldCases(c)];
  const ids = new Set<string>();
  for (const x of all) {
    if (ids.has(x.id)) throw new Error(`Duplicate security case ${x.id}`);
    ids.add(x.id);
  }
  return all;
}

export type { PlannedCase };
