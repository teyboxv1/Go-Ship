import type {
  BackendContract,
  BackendContractContent,
  BackendDecisionsView,
  OperationVerification,
} from '@go-ship/schemas';
import { decisionImpact } from './preview';
import { roleProvisioning } from './provisioning';
import { operationVerification } from './verification';
import { decisionViews } from './view';

export { applyDecisions, type Actor, type DecisionsOutcome } from './apply';
export { roleProvisioning, unprovisionable } from './provisioning';
export { applySignUpRoles, signUpRefusal, undecidedSignUp } from './sign-up';
export { operationVerification } from './verification';
export { decisionImpact, previewDecisions } from './preview';
export { decisionViews, operationStates } from './view';

/**
 * C2-E: everything the permission review shows for one stored revision. `earlier`: the stored
 * revisions before it (oldest first), so each choice's preview follows the activation history.
 */
export function backendDecisionsView(
  c: BackendContract,
  executed: OperationVerification['executed'],
  earlier: BackendContractContent[] = [],
): BackendDecisionsView {
  const decisions = decisionViews(c).map((d) => ({ ...d, impact: decisionImpact(c, earlier, d) }));
  const counts = { 'needs-decision': 0, confirmed: 0, denied: 0, unsupported: 0 };
  for (const d of decisions) counts[d.state]++;
  const shown = new Set(decisions.map((d) => d.grant));
  return {
    projectId: c.projectId,
    revision: c.revision,
    decisions,
    counts,
    roles: roleProvisioning(
      c,
      c.grants.filter((g) => shown.has(g.id)),
    ),
    operations: operationVerification(c, executed),
  };
}
