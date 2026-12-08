import type {
  BackendContractContent,
  DecisionImpact,
  OperationChange,
  PermissionDecisionInput,
  PermissionDecisionView,
} from '@go-ship/schemas';
import { DomainError } from '../../shared/result';
import { applyDecisions, type Actor } from './apply';
import { operationStates } from './view';

/*
 * C2 remediation: what a decision would change, before the person makes it. The submission is
 * applied to the stored revision by the same code that saves it (validation, activation history,
 * every operation that depends on the permission through a shared table or a linked row), and the
 * result is compared with today's states. Nothing is stored. Web and MCP read the same preview.
 */

type C = BackendContractContent & { revision: number };

const PREVIEW: Actor = { by: 'preview', at: '1970-01-01T00:00:00.000Z', channel: 'local' };

/**
 * Operations whose access a submission changes; it throws as saving would (a stale `revision`,
 * a forged meaning or context, an invalid choice).
 */
export function previewDecisions(
  c: C,
  earlier: BackendContractContent[],
  decisions: PermissionDecisionInput[],
  revision = c.revision,
): OperationChange[] {
  const out = applyDecisions(c, earlier, { projectId: 'preview', revision, decisions }, PREVIEW);
  if (!out.changed) return [];
  const before = operationStates(c);
  const after = operationStates(out.content);
  return [...after.values()].flatMap((a) => {
    const b = before.get(a.operation);
    if (!b || b.state === a.state) return [];
    return [
      {
        operation: a.operation,
        before: b.state,
        after: a.state,
        heldFor: a.heldFor,
        reasons: a.reasons,
      },
    ];
  });
}

/** The changes of one choice, or null when that choice is not possible for this permission. */
function changesOf(
  c: C,
  earlier: BackendContractContent[],
  v: PermissionDecisionView,
  choice: PermissionDecisionInput['choice'],
): OperationChange[] | null {
  try {
    return previewDecisions(c, earlier, [
      {
        grant: v.grant,
        semantics: v.semantics,
        context: v.context,
        choice,
        acknowledgeBroad: true,
        acknowledgeRole: true,
      },
    ]);
  } catch (e) {
    if (e instanceof DomainError) return null;
    throw e;
  }
}

/** What Allow, Nobody and Undo would change for one permission. */
export function decisionImpact(
  c: C,
  earlier: BackendContractContent[],
  v: PermissionDecisionView,
): DecisionImpact {
  const open = v.state === 'needs-decision';
  const decided = v.state === 'confirmed' || v.state === 'denied';
  return {
    confirm: open ? changesOf(c, earlier, v, 'confirm') : null,
    deny: open ? changesOf(c, earlier, v, 'deny') : null,
    undo: decided ? changesOf(c, earlier, v, 'revoke') : null,
  };
}
