import { activateGrants } from '../grants/activate';
import { refreshGrants } from '../grants/refresh';
import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { massAssignment, objectAccess } from './access';
import { containment } from './containment';
import { concurrency, money, stateMachines } from './domain';
import { effects } from './effects';
import { linkHolds } from './links';
import type { Pass } from './finding';
import { enforceable, guestConflicts, refsResolve, traceable } from './refs';
import { normalization } from './normal';
import { indexes, migrationSafety } from './schema-checks';
import { narrowedFindings } from './security-changes';

/** Fixing passes run first so the checks see the fixed contract. */
const PASSES: Pass[] = [
  guestConflicts,
  money,
  normalization,
  massAssignment,
  refsResolve,
  traceable,
  enforceable,
  containment,
  objectAccess,
  stateMachines,
  effects,
  concurrency,
  indexes,
];

/**
 * The 12 deterministic validation passes (Phase 2, §6). Mechanical problems are fixed
 * (`autofix`); design questions go to the user (`judgment`); real defects are `failed` and
 * block prompt generation (gate G1). No AI involved.
 */
export function validateContract(
  contract: BackendContractContent,
  previous: BackendContractContent | null = null,
  /** C2-C: every stored revision of the project (oldest first): the grant-activation history. */
  stored: BackendContractContent[] = [],
): BackendContractContent {
  let c = contract;
  const findings: ValidationFinding[] = [];
  for (const pass of PASSES) {
    const r = pass(c);
    if (r.contract) c = r.contract;
    findings.push(...r.findings);
  }
  findings.push(...migrationSafety(previous, c), ...narrowedFindings(previous, c));
  // C2-A/B: grant proposals follow the final policies and holds, and confirmations carry forward
  // only where they still hold exactly. C2-C: an operation whose every grant is confirmed and
  // enforceable is decided by those grants; every other one keeps its C0/C1 containment, except
  // one grants decided in a stored revision before: it stays held, never back to containment.
  const activated = activateGrants(
    {
      ...c,
      grants: refreshGrants(c, previous),
      validation: findings.sort((a, b) => a.pass - b.pass),
    },
    previous ? [...stored, previous] : stored,
  );
  // C2-D: on the final policies, hold operations that reference rows their callers cannot read.
  return { ...activated, validation: [...activated.validation, ...linkHolds(activated)] };
}

export { contractBlocked, heldOperations, operationBlocks, withoutHeld } from './holds';
export { securityChanges } from './security-changes';
