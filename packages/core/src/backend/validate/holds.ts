import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';

/* Operation-scoped blocking (C0 task 5b): a held operation does not block the whole contract. */

/** Failed findings that hold one operation, not the whole contract (C0 task 5b). */
const OPERATION_SCOPED = new Set([
  'unresolved-permission',
  'unresolved-scope',
  'invariant-unenforced',
  // C1: an effect that does not match the structure, or a secondary write not generated yet.
  'effect-unsupported',
  // C2-C: decided by confirmed grants before, and no longer (never back to containment).
  'grant-revoked',
  // C2-C: confirmed grants whose fields one column grant cannot keep apart (never containment).
  'grant-fields-unenforced',
  // C2-D: sets a reference to rows its callers may not read (cannot be checked: held).
  'linked-row-unreadable',
  // C2-E: needs a permission a person answered "nobody" to.
  'grant-denied',
  // C2 remediation: depends on a business rule nothing Go Ship generates enforces yet.
  'critical-rule-unenforced',
  // R-D: a direct write the shared column grant cannot keep to each role's own fields.
  'direct-fields-unenforced',
]);

const operationScoped = (c: BackendContractContent, f: ValidationFinding) =>
  f.status === 'failed' &&
  OPERATION_SCOPED.has(f.code) &&
  c.operations.some((o) => o.id === f.subject);

/** Gate G1: no failed pass outside held operations. Judgment items are shown but do not block. */
export const contractBlocked = (c: BackendContractContent) =>
  c.validation.filter((f) => f.status === 'failed' && !operationScoped(c, f));

/** Held operations: failed findings scoped to one operation (its id is the subject). */
export const operationBlocks = (c: BackendContractContent) =>
  c.validation.filter((f) => operationScoped(c, f));

/** Ids of held operations. */
export const heldOperations = (c: BackendContractContent) =>
  new Set(operationBlocks(c).map((f) => f.subject));

/**
 * The contract as Go Ship generates it: held operations are left out of the RPCs, routes,
 * runtime contract, adapter map and phase steps. Every table stays (a table with no remaining
 * policy is deny-all). The held operations are listed in the pack instead (`operationBlocks`).
 */
export function withoutHeld(c: BackendContractContent): BackendContractContent {
  const held = heldOperations(c);
  if (!held.size) return c;
  return { ...c, operations: c.operations.filter((o) => !held.has(o.id)) };
}
