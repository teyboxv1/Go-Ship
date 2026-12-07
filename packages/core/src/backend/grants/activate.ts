import type {
  BackendContractContent,
  Grant,
  OperationPreview,
  Policy,
  ValidationFinding,
} from '@go-ship/schemas';
import { containAccess } from '../policies';
import { visibilityRules } from '../rules/visibility';
import { heldOperations } from '../validate/holds';
import { directWriteConflicts, readConflicts } from './activate-fields';
import { grantPolicies } from './compile-grant';
import { trustworthy } from './context';
import { grantReport } from './report';

/*
 * Staged activation (C2-C). Confirmed grants decide an operation's access only when every grant
 * it needs is confirmed by a named person, unchanged since (meaning and context), and compiled
 * the same way on all three stacks; then the operation's C0 hold is lifted and its policies come
 * from those grants. Every other operation keeps its C0/C1 containment: proposed and unresolved
 * grants change nothing, and a contract with no such operation is returned exactly as it was.
 * Secondary writes and rule holds (effects, invariants) keep their operations held.
 */

type C = BackendContractContent;

const PERMISSION_HOLDS = new Set(['unresolved-permission', 'unresolved-scope']);
const ANY_REVISION = Number.MAX_SAFE_INTEGER;

/** Grants this operation's requirements rest on, when all of them are confirmed and trusted. */
function grantsFor(o: OperationPreview, trusted: Map<string, Grant>): Grant[] | null {
  if (o.underGrants !== 'executable' || !o.requirements.length) return null;
  const used: Grant[] = [];
  for (const r of o.requirements) {
    const ok = r.covering.map((id) => trusted.get(id)).filter((g): g is Grant => !!g);
    if (!ok.length && !r.optional) return null;
    used.push(...ok);
  }
  return used;
}

/** Policies of the grants, plus the read-back of a row the caller adds as its own (as C0). */
function policiesOf(c: C, grants: Grant[]): Policy[] {
  const out = new Map<string, Policy>();
  for (const g of grants)
    for (const p of grantPolicies(c, g)) {
      out.set(JSON.stringify(p), p);
      if (p.action === 'create' && p.condition === 'own') {
        const back: Policy = { ...p, action: 'read' };
        delete back.fields;
        out.set(JSON.stringify(back), back);
      }
    }
  return [...out.values()];
}

const okFinding = (op: string, grants: Grant[]): ValidationFinding => ({
  pass: 4,
  code: 'grant-enforced',
  status: 'ok',
  message: `${op} is authorized by confirmed grants: ${[...new Set(grants.map((g) => g.id))].join(', ')}.`,
  subject: op,
});

export function activateGrants(c: C): C {
  const report = grantReport(c);
  const confirmed = new Set(
    report.grants.filter((a) => a.status === 'confirmed' && a.enforceable).map((a) => a.id),
  );
  const trusted = new Map(
    c.grants
      .filter((g) => confirmed.has(g.id) && trustworthy(g, ANY_REVISION))
      .map((g) => [g.id, g]),
  );
  if (!trusted.size) return c;
  let active = new Map<string, Grant[]>();
  for (const o of report.operations) {
    const used = grantsFor(o, trusted);
    if (used) active.set(o.operation, used);
  }
  const held = heldOperations(c);
  const visibility = visibilityRules(c);
  // Field rules are checked on the whole result; an operation that breaks one is dropped, again.
  for (;;) {
    if (!active.size) return c;
    const base = containAccess(c, { visibility, exclude: new Set([...held, ...active.keys()]) });
    const granted = policiesOf(c, [...active.values()].flat());
    const policies = [...base.policies, ...granted];
    const reads = readConflicts(c, policies);
    const ops = c.operations.filter((o) => active.has(o.id));
    const writes = directWriteConflicts(c, policies, ops);
    const drop = ops.filter(
      (o) =>
        writes.has(o.id) ||
        active.get(o.id)!.some((g) => g.action === 'read' && reads.has(g.entity)),
    );
    if (drop.length) {
      active = new Map([...active].filter(([id]) => !drop.some((o) => o.id === id)));
      continue;
    }
    const validation = [
      ...c.validation.filter((f) => !(active.has(f.subject) && PERMISSION_HOLDS.has(f.code))),
      ...[...active].map(([op, grants]) => okFinding(op, grants)),
    ].sort((a, b) => a.pass - b.pass);
    return { ...c, policies, validation };
  }
}
