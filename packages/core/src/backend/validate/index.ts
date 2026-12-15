import { activateGrants } from '../grants/activate';
import { refreshGrants } from '../grants/refresh';
import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { massAssignment, objectAccess } from './access';
import { containment } from './containment';
import { concurrency, money, stateMachines } from './domain';
import { effects } from './effects';
import { directFieldHolds } from './direct-fields';
import { linkHolds } from './links';
import type { Pass } from './finding';
import { ownRows } from './own-rows';
import { enforceable, guestConflicts, refsResolve, traceable } from './refs';
import { normalization } from './normal';
import { indexes, migrationSafety } from './schema-checks';
import { narrowedFindings } from './security-changes';
import { ruleHoldFinding, unenforcedFor } from '../rules/unenforced';
import { unenforcedTransactionHolds } from '../rules/transaction-holds';
import { heldOperations, withoutHeld } from './holds';
import { shippedRuleHolds } from './invariants';
import { filledReleaseHolds } from '../rules/c3d3-evidence';
import { keepSignUp } from '../decisions/sign-up';
import { carryCritical, typeRules } from '../typing';

/** Rule holds of held operations not marked yet (activation marks the ones it holds itself). */
function ruleHoldsOf(c: BackendContractContent): ValidationFinding[] {
  const held = heldOperations(c);
  const marked = new Set(
    c.validation.filter((f) => f.code === 'critical-rule-unenforced').map((f) => f.subject),
  );
  return c.operations.flatMap((o) => {
    const rules = held.has(o.id) && !marked.has(o.id) ? unenforcedFor(c, o) : [];
    return rules.length ? [ruleHoldFinding(o.id, rules)] : [];
  });
}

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
  // C3-A: a critical rule of a stored revision that the new draft dropped is kept (plan §10.7).
  const history = previous ? [...stored, previous] : stored;
  let c = carryCritical(contract, history);
  const findings: ValidationFinding[] = [];
  for (const pass of [...PASSES, ownRows(previous)]) {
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
    history,
  );
  // C2-D: on the final policies, hold operations that reference rows their callers cannot read.
  const linked = { ...activated, validation: [...activated.validation, ...linkHolds(activated)] };
  // C2 remediation: every held operation also says which unenforced rule keeps it held.
  const held = { ...linked, validation: [...linked.validation, ...ruleHoldsOf(linked)] };
  // C3-A: rules typed last, against the final contract and its confirmed grants. Metadata only:
  // nothing above reads it.
  const typed = typeRules(held, history);
  // C3-C1: a transaction rule on an operation counts as enforced only by a shipped database
  // artifact (never by a row lock): otherwise the operation is held. Typing can only hold here,
  // never release (a hold above is kept whatever the typed kind).
  const transaction = {
    ...typed,
    validation: [...typed.validation, ...unenforcedTransactionHolds(typed)],
  };
  // R-D: last, on the final policies and holds: a direct write one shared column grant cannot keep
  // to each role's own fields is held (holding only narrows).
  const done = {
    ...transaction,
    validation: [...transaction.validation, ...directFieldHolds(transaction)],
  };
  // C3-D2 (E1): a table rule C0 counted as enforced by a C3-B artifact must be enforced by the
  // pack actually shipped (the final contract without its held operations); otherwise it blocks.
  const proven = shippedRuleHolds(done, withoutHeld(done));
  // C3-D3: an operation a shipped derived trigger makes runnable is held unless every rule it
  // depends on is proven in the shipped pack (artifact, marker, bound refusal case).
  // The owner's registration decision, checked again on the final policies.
  return keepSignUp(filledReleaseHolds(proven, withoutHeld(proven)), previous);
}

export { contractBlocked, heldOperations, operationBlocks, withoutHeld } from './holds';
export { securityChanges } from './security-changes';
