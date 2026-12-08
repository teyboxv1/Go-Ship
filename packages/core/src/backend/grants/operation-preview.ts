import type {
  BackendContractContent,
  Grant,
  GrantFinding,
  OperationPreview,
  Principal,
  RequirementCoverage,
} from '@go-ship/schemas';
import { heldOperations } from '../validate/holds';
import { appliesTo, coverage, type GrantAxes } from './coverage';
import { allowedFields, refKey } from './fields';
import { operationRequirements } from './requirements';

/*
 * `op-grant` and the preview of what grants would hold (C2 checkpoint B). An operation is
 * executable under grants only when, for every caller and every table it reads or writes, a
 * grant that a person confirmed and that C2-C can enforce covers it: several tables need several
 * grants, all of them. A secondary write (a status moved on another table) also waits for its
 * enforcement in C2-C. Holds that are not about permissions (effects, rules) stay as they are.
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'stateMachines' | 'operations' | 'validation' | 'roles'
>;

const NOT_PERMISSION = new Set([
  'effect-unsupported',
  'invariant-unenforced',
  'critical-rule-unenforced',
]);
const who = (p: Principal) =>
  p.kind === 'role' ? p.role : p.kind === 'anonymous' ? 'Signed-out visitors' : 'Signed-in users';
const what = (r: RequirementCoverage) =>
  `${r.action} ${r.entity}${r.fields.length ? ` (${r.fields.map((f) => f.field).join(', ')})` : ''}`;

/** Grants that match the caller, table and action but not every field: the fields they lack. */
function missingFields(c: C, grants: Grant[], r: RequirementCoverage): string[] {
  const near = grants.filter(
    (g) =>
      g.entity === r.entity &&
      g.action === r.action &&
      g.scope.kind !== 'none' &&
      appliesTo(g.principal, r.caller),
  );
  return near.map((g) => {
    const allowed = allowedFields(c, g);
    return `${g.id} does not allow ${r.fields
      .filter((f) => !allowed.has(refKey(f)))
      .map((f) => f.field)
      .join(', ')}`;
  });
}

function sentence(
  c: C,
  grants: Grant[],
  op: string,
  r: RequirementCoverage,
): { status: GrantFinding['status']; text: string } | null {
  const head = `*${who(r.caller)} › ${op}* needs to ${what(r)}`;
  switch (r.coverage) {
    case 'confirmed-enforceable':
      return null;
    case 'confirmed-unenforceable':
      return {
        status: 'failed',
        text: `${head}: ${r.covering[0]} is confirmed but cannot be enforced yet.`,
      };
    case 'proposed':
      return {
        status: 'judgment',
        text: `${head}: ${r.covering.join(', ')} would allow it once a person confirms it.`,
      };
    case 'unresolved':
      return {
        status: 'failed',
        text: `${head}: ${r.covering.join(', ')} would allow it but is unresolved.`,
      };
    case 'missing': {
      const near = missingFields(c, grants, r);
      return {
        status: 'failed',
        text: `${head}: no grant allows it${near.length ? ` (${near.join('; ')})` : ''}.`,
      };
    }
  }
}

export function previewOperations(
  c: C,
  grants: Grant[],
  axes: Map<string, GrantAxes>,
): { operations: OperationPreview[]; findings: GrantFinding[] } {
  const heldToday = heldOperations(c as BackendContractContent);
  const findings: GrantFinding[] = [];
  const operations = c.operations.map((op): OperationPreview => {
    const requirements = operationRequirements(c, op).map((r) => ({
      ...r,
      ...coverage(c, grants, axes, r),
    }));
    const reasons: string[] = [];
    for (const r of requirements.filter((x) => !x.optional)) {
      const s = sentence(c, grants, op.id, r);
      if (!s) continue;
      reasons.push(s.text);
      findings.push({
        check: 'op-grant',
        status: s.status,
        message: s.text,
        subject: op.id,
        grants: r.covering,
      });
    }
    for (const r of requirements.filter((x) => x.kind === 'secondary' && !x.optional))
      reasons.push(
        `${op.id} also writes ${r.entity}.${r.fields.map((f) => f.field).join(', ')}: secondary writes are enforced from C2-C, so it stays held until then.`,
      );
    for (const f of c.validation.filter(
      (x) => x.subject === op.id && x.status === 'failed' && NOT_PERMISSION.has(x.code),
    ))
      reasons.push(f.message);
    return {
      operation: op.id,
      heldToday: heldToday.has(op.id),
      underGrants: reasons.length ? 'held' : 'executable',
      reasons: [...new Set(reasons)],
      requirements,
    };
  });
  return { operations, findings };
}
