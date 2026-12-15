import type {
  BackendContractContent,
  ContractEntity,
  Invariant,
  Operation,
  Policy,
  ValidationFinding,
} from '@go-ship/schemas';
import { resolveEntity, resolveLocation } from '../resolve';
import { requiredRules, stubbable } from './agent';
import { databaseRule, locationOps } from './critical';
import { sliceAllowed, type VisibilityRule, type visibilityRules } from './visibility';

/*
 * C2 remediation: business rules an operation depends on that nothing Go Ship generates enforces
 * (before C3's rule compiler). Until a rule is compiled, confirmed permissions never make its
 * operation executable: the operation is held (`critical-rule-unenforced`), never left to run
 * without the rule or wider than the person's decision. Evidence is a compiled artifact only:
 * a SQL comment, a generated TODO, a test placeholder or a policy on the table is not.
 *
 * - A `service` rule located on the operation: only the coding tool can write it (C0 task 10).
 *   V1 (option B, rules/agent.ts): it holds only when it is required (critical, not a side effect,
 *   not compiled) and the stack cannot ship a fail-closed stub; otherwise the operation is built
 *   and the runtime refuses it until the agent finishes the rule.
 * - A database rule (`constraint` / `rls`) on a table the operation reads or writes that C0 task
 *   10 found no compiled artifact for (`invariant-unenforced`, decided on the containment policies
 *   before any hold: a table closed by a hold is not a missing rule). C0 already blocks such a
 *   contract; each operation is held too, so no permission is shown as able to unlock it.
 * Job rules are the operation's own work (it runs on a schedule; no caller), and transaction
 * rules are compiled as the operation's transaction (C0 task 10 checks their artifact).
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'operations' | 'policies' | 'invariants' | 'stateMachines' | 'validation' | 'target'
>;

/** C0 task 10 found no artifact for this table rule (it blocks the whole contract). */
const tableRuleUnenforced = (c: C, v: Invariant) =>
  c.validation.some(
    (f) => f.code === 'invariant-unenforced' && f.status === 'failed' && f.subject === v.id,
  );

/** Tables a rule names (`DocumentVersion`, `Review(score)`, `Booking, Payment`). */
function ruleTables(c: C, v: Invariant): string[] {
  const loc = resolveLocation(c.entities, v.location);
  if (loc?.entity) return [loc.entity.name];
  return v.location
    .split(',')
    .map((x) => resolveEntity(c.entities, x.trim())?.name)
    .filter((x): x is string => !!x);
}

/** The rules `op` depends on that no compiled artifact enforces. */
export function unenforcedFor(c: C, op: Operation): Invariant[] {
  // V1 (option B): a code-only rule holds only when it is required and no stub can ship.
  const required = stubbable(c) ? new Set<Invariant>() : new Set(requiredRules(c, op));
  return c.invariants.filter((v) => {
    if (locationOps(c, v).some((o) => o.id === op.id)) return required.has(v);
    if (!databaseRule(v) || locationOps(c, v).length) return false;
    return ruleTables(c, v).some((t) => op.entities.includes(t)) && tableRuleUnenforced(c, v);
  });
}

/** The person-readable reason an operation is held for its rules. */
export const ruleHoldMessage = (op: string, rules: Invariant[]) =>
  `${op} depends on ${rules
    .map(
      (v) => `${v.id} "${v.statement}" (${v.enforcement}${v.location ? ` on ${v.location}` : ''})`,
    )
    .join(
      ', ',
    )}, which nothing Go Ship generates enforces yet (no compiled check, or a confirmed read wider than the rule). It stays held until the rule is enforced, whatever the permissions allow.`;

/** The `critical-rule-unenforced` hold of an operation (pass 4, scoped to the operation). */
export const ruleHoldFinding = (op: string, rules: Invariant[]): ValidationFinding => ({
  pass: 4,
  code: 'critical-rule-unenforced',
  status: 'failed',
  message: ruleHoldMessage(op, rules),
  subject: op,
});

/**
 * C2 remediation: row-visibility rules a confirmed read is wider than (visitors reading every
 * listing while R1 shows buyers live listings only). The operation is held for the rule; Go Ship
 * never narrows the person's permission itself.
 */
export function widerThanVisibility(
  policies: Policy[],
  visibility: ReturnType<typeof visibilityRules>,
  entities: ContractEntity[] = [],
): Invariant[] {
  return policies.flatMap((p) => {
    if (p.action !== 'read' || p.condition !== 'all') return [];
    return (visibility.get(p.entity) ?? [])
      .filter((r) => sliceAllowed([r], p.where) && !anonymous(entities, p, r))
      .map((r) => r.rule);
  });
}

/**
 * V1 (C5): a read the owner confirmed that shows nothing of whose rows they are (an availability
 * calendar's dates): none of the columns the rule names, no personal data, no link to a row.
 */
function anonymous(entities: ContractEntity[], p: Policy, r: VisibilityRule): boolean {
  const e = entities.find((x) => x.name === p.entity);
  if (!e || !p.fields?.length || !r.columns.length) return false;
  return p.fields.every((col) => {
    const f = e.fields.find((x) => x.column === col);
    return !!f && !r.columns.includes(col) && !f.pii && !f.staffOnly && f.type !== 'ref';
  });
}
