import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { carryForward } from './context';
import { grantsFromHolds } from './from-holds';
import { grantsFromPolicies } from './from-policies';
import { heldScopedGrants, junctionReadGrants } from './from-structure';

/*
 * The grants of a validated contract (C2 checkpoints A and B), in this order:
 * 1. the draft's and any decision's grants, as they are (explicit proposals);
 * 2. one proposal per containment policy, from the final policies (C0 suggests, never confirms);
 * 3. junction reads the RLS compiler allows structurally (proposals);
 * 4. unresolved suggestions: needs of held operations containment could scope, and needs it held;
 * then confirmations of the previous revision carried forward where they still hold exactly.
 * The same meaning (same id) is kept once, from the first source that proposes it.
 */

type C = Parameters<typeof grantsFromHolds>[0] &
  Pick<BackendContractContent, 'grants' | 'policies'>;

export function refreshGrants(
  c: C,
  previous: { grants?: Grant[]; revision?: number } | null = null,
): Grant[] {
  const out = new Map<string, Grant>();
  const derived = (g: Grant) => g.source.kind === 'policy' || g.source.kind === 'containment';
  for (const g of [
    ...c.grants.filter((g) => !derived(g)),
    ...grantsFromPolicies(c),
    ...junctionReadGrants(c),
    ...heldScopedGrants(c),
    ...grantsFromHolds(c),
  ])
    if (!out.has(g.id)) out.set(g.id, g);
  return carryForward(c, previous?.grants ?? [], previous?.revision ?? Number.MAX_SAFE_INTEGER, [
    ...out.values(),
  ]);
}
