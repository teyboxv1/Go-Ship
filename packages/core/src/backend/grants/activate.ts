import type {
  BackendContractContent,
  Grant,
  OperationPreview,
  Policy,
  ValidationFinding,
} from '@go-ship/schemas';
import { keepContainmentRoles } from '../access/roles';
import { containAccess } from '../policies';
import { visibilityRules } from '../rules/visibility';
import { ruleHoldFinding, unenforcedFor, widerThanVisibility } from '../rules/unenforced';
import { heldOperations } from '../validate/holds';
import { directWriteConflicts, readConflicts } from './activate-fields';
import { grantPolicies } from './compile-grant';
import { trustworthy } from './context';
import { deniedFindings } from './denials';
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

/*
 * Activation history (C2-C correction). An operation confirmed grants decided once never goes back
 * to C0/C1 containment, which may be wider (any signed-in user instead of a granted role): without
 * confirmed grants it is held until a person confirms grants for it again.
 *
 * The history comes from the stored revisions (server-written rows, never updated in place); one
 * contract's own `grantActivated` can only add to it. A revision is evidence through its
 * `grant-enforced` / `grant-revoked` findings, its `grantActivated` and its grant policies; one
 * with grant policies but no operation named is inconsistent, so every operation on those tables
 * counts (fail closed). The union only grows.
 */
const EVIDENCE = new Set(['grant-enforced', 'grant-revoked']);

/** Operations one revision shows were decided by confirmed grants. */
export function revisionActivated(c: C): Set<string> {
  const named = new Set([
    ...(c.grantActivated ?? []),
    ...c.validation.filter((f) => EVIDENCE.has(f.code)).map((f) => f.subject),
  ]);
  const granted = new Set(c.policies.filter((p) => p.grant !== undefined).map((p) => p.entity));
  if (granted.size && !named.size)
    for (const o of c.operations)
      if (granted.has(o.target.entity) || o.entities.some((e) => granted.has(e))) named.add(o.id);
  return named;
}

/** Every operation the revisions show was decided by confirmed grants (monotonic union). */
export const activationHistory = (revisions: C[]) =>
  new Set(revisions.flatMap((r) => [...revisionActivated(r)]));

const revokedFinding = (op: string): ValidationFinding => ({
  pass: 4,
  code: 'grant-revoked',
  status: 'failed',
  message: `${op} was decided by confirmed grants in an earlier revision and no confirmed grant decides it now. It stays held (never back to the earlier containment) until a person confirms grants for it again.`,
  subject: op,
});

const unfitFinding = (op: string): ValidationFinding => ({
  pass: 4,
  code: 'grant-fields-unenforced',
  status: 'failed',
  message: `${op}'s confirmed grants allow different fields on a table that every signed-in user reaches the same way (one column grant), so a narrower grant would be widened. It stays held until its grants agree or it goes through a function that checks them.`,
  subject: op,
});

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

/** `earlier`: the stored revisions before this one (oldest first), the source of the history. */
export function activateGrants(c: C, earlier: C[] = []): C {
  const history = activationHistory([...earlier, c]);
  const report = grantReport(c);
  const confirmed = new Set(
    report.grants.filter((a) => a.status === 'confirmed' && a.enforceable).map((a) => a.id),
  );
  const trusted = new Map(
    c.grants
      .filter((g) => confirmed.has(g.id) && trustworthy(g, ANY_REVISION))
      .map((g) => [g.id, g]),
  );
  let active = new Map<string, Grant[]>();
  for (const o of trusted.size ? report.operations : []) {
    const used = grantsFor(o, trusted);
    if (used) active.set(o.operation, used);
  }
  // C2 remediation: a business rule nothing enforces keeps its operation held, whatever the
  // grants allow (never executable without the rule, never wider than the decision).
  const heldToday = heldOperations(c);
  const visibility = visibilityRules(c);
  const ruleHolds = c.operations.flatMap((o) => {
    const rules = [
      ...new Set([
        ...unenforcedFor(c, o),
        ...widerThanVisibility(policiesOf(c, active.get(o.id) ?? []), visibility, c.entities),
      ]),
    ];
    return rules.length && (active.has(o.id) || heldToday.has(o.id))
      ? [ruleHoldFinding(o.id, rules)]
      : [];
  });
  for (const f of ruleHolds) active.delete(f.subject);
  const held = new Set([...heldToday, ...ruleHolds.map((f) => f.subject)]);
  // Confirmed grants whose fields cannot be enforced safely: held, never left to containment.
  const unfit = new Set<string>();
  // Field rules are checked on the whole result; an operation that breaks one is dropped, again.
  for (;;) {
    // Decided by grants before, not now: held, never back to containment (revocation narrows).
    const revoked = c.operations
      .map((o) => o.id)
      .filter((id) => history.has(id) && !active.has(id) && !held.has(id));
    const unsafe = [...unfit].filter((id) => !history.has(id));
    // C2-E: a permission a person denied holds every operation not decided by confirmed grants.
    const refused = deniedFindings(c, new Set([...active.keys(), ...revoked, ...unsafe]), held);
    // Nothing to decide (the history, if any, is kept: those operations are held for other reasons).
    if (!active.size && !revoked.length && !unsafe.length && !refused.length) {
      const out = ruleHolds.length ? { ...c, validation: [...c.validation, ...ruleHolds] } : c;
      return history.size ? { ...out, grantActivated: [...history].sort() } : out;
    }
    const exclude = new Set([
      ...held,
      ...active.keys(),
      ...revoked,
      ...unsafe,
      ...refused.map((f) => f.subject),
    ]);
    const base = containAccess(c, { visibility, exclude });
    const granted = policiesOf(c, [...active.values()].flat());
    // A grant never changes who may call an operation it does not decide (C2 remediation).
    const policies = [...keepContainmentRoles(c, base.policies, granted), ...granted];
    const reads = readConflicts(c, policies);
    const ops = c.operations.filter((o) => active.has(o.id));
    const writes = directWriteConflicts(c, policies, ops, (id) => active.get(id) ?? []);
    const drop = ops.filter(
      (o) =>
        writes.has(o.id) ||
        active.get(o.id)!.some((g) => g.action === 'read' && reads.has(g.entity)),
    );
    if (drop.length) {
      for (const o of drop) unfit.add(o.id);
      active = new Map([...active].filter(([id]) => !unfit.has(id)));
      continue;
    }
    const validation = [
      ...c.validation.filter((f) => !(active.has(f.subject) && PERMISSION_HOLDS.has(f.code))),
      ...[...active].map(([op, grants]) => okFinding(op, grants)),
      ...revoked.map(revokedFinding),
      ...unsafe.map(unfitFinding),
      ...refused,
      ...ruleHolds,
    ].sort((a, b) => a.pass - b.pass);
    const grantActivated = [...new Set([...history, ...active.keys()])].sort();
    return { ...c, policies, validation, grantActivated };
  }
}
