import type { BackendContractContent, Policy, ValidationFinding } from '@go-ship/schemas';
import { finding } from './finding';
import { operationBlocks } from './holds';

/*
 * Security changes between two revisions (C0 tasks 8–9): every policy the new revision no longer
 * has (narrowed access) and every operation it holds. Reported by pass 11 and returned to the
 * service as the security-update flag; nothing here widens access.
 */

const key = (p: Policy) =>
  `${p.action} ${p.role} ${p.entity} ${p.condition}${(p.where ?? []).map((w) => ` ${w.column}=${w.value}`).join('')}`;

const say = (p: Policy) =>
  `${p.role} may no longer ${p.action} ${p.entity} rows (${p.condition === 'all' ? 'every row' : `${p.condition} rows`})`;

export function narrowedPolicies(prev: BackendContractContent, next: BackendContractContent) {
  const now = new Set(next.policies.map(key));
  return prev.policies.filter((p) => !now.has(key(p)));
}

/** Plain lines: narrowed policies, then operations held in `next` that were not held before. */
export function securityChanges(prev: BackendContractContent, next: BackendContractContent) {
  const before = new Set(operationBlocks(prev).map((f) => f.subject));
  return [
    ...narrowedPolicies(prev, next).map((p) => `${say(p)}.`),
    ...operationBlocks(next)
      .filter((f) => !before.has(f.subject))
      .map((f) => `${f.subject} is held: ${f.message}`),
  ];
}

/** Pass 11 findings: one `security-change` per narrowed policy. */
export const narrowedFindings = (
  prev: BackendContractContent | null,
  next: BackendContractContent,
): ValidationFinding[] =>
  prev
    ? narrowedPolicies(prev, next).map((p) =>
        finding(11, 'security-change', 'judgment', `Security change: ${say(p)}.`, p.entity),
      )
    : [];
