import type {
  HeldFor,
  BackendContractContent,
  Grant,
  OperationPreview,
  PermissionDecisionView,
  PermissionOperation,
  PermissionState,
} from '@go-ship/schemas';
import { assessGrant } from '../grants/assess';
import { denied, statusIn } from '../grants/context';
import { allowedFields } from '../grants/fields';
import { grantReport } from '../grants/report';
import { grantSemantics, hasUnsupported } from '../grants/semantics';
import { grantContext } from '../grants/context';
import { operationBlocks } from '../validate/holds';
import { roleNewlyRequired, unprovisionable } from './provisioning';
import { needsAcknowledgement, riskFlags } from './risks';
import { conditionText, ifDeniedOf, rowsOf, sentenceOf } from './sentence';

/*
 * C2-E: every permission a person can decide, as plain data. A permission is shown when an
 * operation needs it or a person already decided it. Its state comes from the stored contract
 * only: confirmed (a named person allowed exactly this meaning, in this context), denied
 * ("nobody"), unsupported (Go Ship cannot implement it as written, whoever confirms it), or
 * needs-decision. Confirmed never means enforced or tested: those are separate facts.
 */

type C = BackendContractContent;

/** The meaning as a person's own decision: what confirming it would make. */
export const asDecision = (g: Grant, ref: string): Grant => ({
  ...g,
  source: { kind: 'decision', ref },
  status: 'proposed',
  unresolvedReasons: [],
  confirmation: null,
});

/** Why Go Ship cannot implement this meaning as written (empty: it can). */
export function unsupportedReasons(c: C, g: Grant): string[] {
  const d = asDecision(g, 'check');
  const gaps = assessGrant(c, c.grants, d).assessment.gaps;
  const role = g.principal.kind === 'role' ? unprovisionable(c, g.principal.role) : null;
  return [
    ...gaps,
    ...(hasUnsupported(g) ? ['A condition is written in words Go Ship cannot check.'] : []),
    ...(role ? [role] : []),
    ...(g.scope.kind === 'none' ? ['It gives no rows.'] : []),
  ];
}

function stateOf(c: C, g: Grant, unsupported: string[]): PermissionState {
  if (denied(g)) return 'denied';
  if (statusIn(c, g) === 'confirmed') return 'confirmed';
  return unsupported.length ? 'unsupported' : 'needs-decision';
}

const granted = (c: C) =>
  new Set(c.validation.filter((f) => f.code === 'grant-enforced').map((f) => f.subject));

/** C2 remediation: holds a permission can lift, holds only an enforced rule can lift. */
const RULE_HOLDS = new Set(['critical-rule-unenforced', 'invariant-unenforced']);
const OTHER_HOLDS = new Set(['effect-unsupported']);
const heldFor = (code: string): HeldFor =>
  RULE_HOLDS.has(code) ? 'rule' : OTHER_HOLDS.has(code) ? 'other' : 'permission';

/** Each operation's access today: granted by confirmed permissions, default rules, or held. */
export function operationStates(c: C): Map<string, PermissionOperation> {
  const blocks = operationBlocks(c);
  const byGrant = granted(c);
  return new Map(
    c.operations.map((o) => {
      const mine = blocks.filter((f) => f.subject === o.id);
      const reasons = mine.map((f) => f.message);
      const state = reasons.length ? 'held' : byGrant.has(o.id) ? 'granted' : 'default';
      const why = [...new Set(mine.map((f) => heldFor(f.code)))].sort();
      return [o.id, { operation: o.id, state, reasons, heldFor: why }];
    }),
  );
}

const usedBy = (ops: OperationPreview[], id: string) =>
  ops.filter((o) => o.requirements.some((r) => r.covering.includes(id))).map((o) => o.operation);

export function decisionView(
  c: C,
  g: Grant,
  ops: OperationPreview[],
  states: Map<string, PermissionOperation>,
): PermissionDecisionView {
  const unsupported = unsupportedReasons(c, g);
  const state = stateOf(c, g, unsupported);
  const risks = riskFlags(c, g);
  const fields = g.fields.kind === 'list' ? g.fields.fields.map((f) => f.field) : ('all' as const);
  const allowed = [...allowedFields(c, g)].map((k) => k.slice(k.indexOf('.') + 1));
  const operations = usedBy(ops, g.id);
  return {
    grant: g.id,
    semantics: grantSemantics(g),
    context: grantContext(c, g),
    entity: g.entity,
    who: g.principal,
    action: g.action,
    rows: rowsOf(g),
    fields,
    conditions: g.where.map(conditionText),
    sentence: sentenceOf(g, fields),
    ifDenied: ifDeniedOf(operations),
    state,
    source: g.source.kind,
    critical: risks.length > 0,
    risks,
    needsAcknowledgement: needsAcknowledgement(g, risks),
    unsupportedReasons: unsupported,
    pendingReasons: state === 'needs-decision' ? g.unresolvedReasons : [],
    narrowable: g.action !== 'delete' && allowed.length > 1 ? allowed : [],
    confirmation: g.confirmation
      ? {
          by: g.confirmation.by,
          at: g.confirmation.at,
          revision: g.confirmation.revision,
          choice: g.confirmation.choice,
        }
      : null,
    role: g.principal.kind === 'role' ? g.principal.role : null,
    roleNewlyRequired: state !== 'confirmed' && roleNewlyRequired(c, g),
    operations: operations.map((id) => states.get(id)!).filter(Boolean),
  };
}

/** The permissions to show: needed by an operation, or decided by a person. */
export function decisionViews(c: C): PermissionDecisionView[] {
  const ops = grantReport(c).operations;
  const states = operationStates(c);
  return c.grants
    .filter((g) => g.source.kind === 'decision' || usedBy(ops, g.id).length > 0)
    .map((g) => decisionView(c, g, ops, states))
    .sort((a, b) => a.entity.localeCompare(b.entity) || a.action.localeCompare(b.action));
}
