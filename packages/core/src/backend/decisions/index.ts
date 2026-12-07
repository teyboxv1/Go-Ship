import type {
  BackendContract,
  BackendDecisionsView,
  OperationVerification,
} from '@go-ship/schemas';
import { roleProvisioning } from './provisioning';
import { operationVerification } from './verification';
import { decisionViews } from './view';

export { applyDecisions, type Actor, type DecisionsOutcome } from './apply';
export { roleProvisioning, unprovisionable } from './provisioning';
export { operationVerification } from './verification';
export { decisionViews, operationStates } from './view';

/** C2-E: everything the permission review shows for one stored revision. */
export function backendDecisionsView(
  c: BackendContract,
  executed: OperationVerification['executed'],
): BackendDecisionsView {
  const decisions = decisionViews(c);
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
