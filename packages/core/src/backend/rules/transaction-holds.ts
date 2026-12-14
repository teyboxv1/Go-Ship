import type { BackendContractContent, ValidationFinding } from '@go-ship/schemas';
import { invariantPlan } from '../compile/invariants/plan';
import { fillOf, unfilledColumns } from '../compile/invariants/withheld';
import { heldOperations } from '../validate/holds';
import { locationOps } from './critical';
import { ruleHoldFinding } from './unenforced';

/*
 * C3-C1 (plan §2, "C3-C stops counting a lock as a capacity artifact"): a `transaction` rule
 * located on an operation ("Stock never negative" on placeOrder) is enforced only by a compiled
 * database artifact that ships. A row lock alone never counted: it serialises orders, but nothing
 * compares or takes the stock. Until the rule is typed (C3-A) into a kind whose artifact ships, the
 * operation is held (`critical-rule-unenforced`): Go Ship never guesses what the counter means or
 * how much an operation takes from it, and never rewrites a stored contract.
 *
 * An operation that already fails closed (a required column nothing fills: untyped travel
 * createBooking) is left as it is: nothing can run it. C3-D3: a column a shipped derived trigger
 * fills counts as filled, so such an operation is checked like any other.
 */

type C = BackendContractContent;

export function unenforcedTransactionHolds(c: C): ValidationFinding[] {
  const plan = invariantPlan(c);
  const shipped = new Set(plan.artifacts.flatMap((a) => a.ids));
  const fills = new Set(plan.artifacts.flatMap(fillOf));
  const held = heldOperations(c);
  return c.operations.flatMap((o) => {
    if (held.has(o.id) || unfilledColumns(c, o, fills).length) return [];
    const rules = c.invariants.filter(
      (v) =>
        v.enforcement === 'transaction' &&
        !shipped.has(v.id) &&
        locationOps(c, v).some((x) => x.id === o.id),
    );
    return rules.length ? [ruleHoldFinding(o.id, rules)] : [];
  });
}
