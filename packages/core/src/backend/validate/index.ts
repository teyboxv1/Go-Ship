import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { massAssignment, objectAccess } from './access';
import { concurrency, money, stateMachines } from './domain';
import type { Pass } from './finding';
import { enforceable, guestConflicts, refsResolve, traceable } from './refs';
import { normalization } from './normal';
import { indexes, migrationSafety } from './schema-checks';

/** Fixing passes run first so the checks see the fixed contract. */
const PASSES: Pass[] = [
  guestConflicts,
  money,
  normalization,
  massAssignment,
  refsResolve,
  traceable,
  enforceable,
  objectAccess,
  stateMachines,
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
): BackendContractContent {
  let c = contract;
  const findings: ValidationFinding[] = [];
  for (const pass of PASSES) {
    const r = pass(c);
    if (r.contract) c = r.contract;
    findings.push(...r.findings);
  }
  findings.push(...migrationSafety(previous, c));
  return { ...c, validation: findings.sort((a, b) => a.pass - b.pass) };
}

/** Gate G1: no failed pass. Judgment items are shown to the user but do not block. */
export const contractBlocked = (c: BackendContractContent) =>
  c.validation.filter((f) => f.status === 'failed');
