import type { BackendContractContent, Invariant, ValidationFinding } from '@go-ship/schemas';
import { hasArtifact } from '../rules/artifact';
import { c3bEvidence, shippedOutput } from '../rules/c3b-evidence';
import { derivedProof } from '../rules/c3d3-evidence';
import { c0Critical, databaseRule, locationOps } from '../rules/critical';
import { typeRule } from '../typing';
import { finding } from './finding';

/** C3-D2: the `ok` evidence that a C3-B artifact enforces a table rule (C0 task 10). */
export const COMPILED_RULE = 'invariant-compiled';

const why = (v: Invariant) =>
  `${v.id} (${v.source}) "${v.statement}" must be enforced by the database (${v.enforcement} on ${v.location || 'no location'}), but nothing Go Ship generates enforces it`;

/**
 * C3-D2, decision E1 (a): the rules typed on the contract as it stands, holds aside ("would
 * compile"). Typing is pure; nothing is stored. The end of validation checks this prediction
 * against the pack Go Ship ships (`shippedRuleHolds`), and blocks again when they differ.
 */
const counterfactual = (c: BackendContractContent): BackendContractContent => ({
  ...c,
  invariants: c.invariants.map((v) => typeRule(c, v, false)),
});

const compiled = (v: Invariant, a: { kind: string; name: string; table: string }) =>
  finding(
    4,
    COMPILED_RULE,
    'ok',
    `${v.id} (${v.source}) "${v.statement}" is enforced by the ${a.kind} ${a.name} on ${a.table} (goship:${v.id}), with a bound [${v.id}] refusal case.`,
    v.id,
  );

const triggerOf = (id: string, out: ReturnType<typeof shippedOutput>) =>
  out.plan.artifacts.find((a) => a.ids.includes(id)) ?? null;

/**
 * Unenforced critical database rules (C0 task 10): a C0-critical `constraint` / `rls` rule with no
 * compiled artifact is `invariant-unenforced`. When the location names operations, those
 * operations are held; when it names only a table, the whole contract is blocked, because every
 * write to that table would be unprotected. Runs in pass 4, on the re-derived policies.
 *
 * C3-D2 (plan §2.2): a table rule whose typed C3-B artifact ships with its marker and a bound
 * `[INV-n]` refusal case counts as enforced (`invariant-compiled`, status ok, with the evidence).
 * Any part missing keeps the rule unenforced, exactly as before.
 */
export function unenforcedRules(
  c: BackendContractContent,
  ruleHeld: Set<string> = new Set(),
): ValidationFinding[] {
  const open = c.invariants.filter(
    (v) => databaseRule(v) && c0Critical(c, v) && !hasArtifact(c, v, ruleHeld),
  );
  if (!open.length) return [];
  const typed = counterfactual(c);
  const out = shippedOutput(typed);
  return open.flatMap((v) => {
    const ops = locationOps(c, v);
    if (ops.length)
      return ops.map((o) =>
        finding(4, 'invariant-unenforced', 'failed', `${why(v)}, so ${o.id} is held.`, o.id),
      );
    const t = typed.invariants.find((x) => x.id === v.id) ?? v;
    const proof = c3bEvidence(typed, t, out);
    // V1 (C5): a table-located derived rule is proven by its shipped trigger (C3-D3 evidence).
    const trigger = !proof.ok && !derivedProof(typed, t, out) ? triggerOf(t.id, out) : null;
    return [
      trigger
        ? compiled(v, trigger)
        : proof.ok
          ? compiled(v, proof.artifact)
          : finding(
              4,
              'invariant-unenforced',
              'failed',
              `${why(v)}. Fix the rule before building.`,
              v.id,
            ),
    ];
  });
}

/**
 * C3-D2 (E1, plan §9.2 state 4): a rule C0 counted as enforced must be enforced by the pack Go Ship
 * actually ships: the final contract without its held operations. When the prediction and the
 * shipped pack differ, the evidence is dropped and the rule blocks the contract again.
 */
export function shippedRuleHolds(
  c: BackendContractContent,
  shipped: BackendContractContent,
): BackendContractContent {
  const claimed = c.validation.filter((f) => f.code === COMPILED_RULE && f.status === 'ok');
  if (!claimed.length) return c;
  const out = shippedOutput(shipped);
  const broken = claimed.flatMap((f) => {
    const v = shipped.invariants.find((x) => x.id === f.subject);
    const proof = v ? c3bEvidence(shipped, v, out) : { ok: false as const, reason: 'gone' };
    if (proof.ok || (v && !derivedProof(shipped, v, out))) return [];
    const head = v ? why(v) : `${f.subject} is no longer in the contract`;
    const message = `${head} in the pack Go Ship ships (${proof.reason}). Fix the rule before building.`;
    return [finding(4, 'invariant-unenforced', 'failed', message, f.subject)];
  });
  if (!broken.length) return c;
  const gone = new Set(broken.map((b) => b.subject));
  return {
    ...c,
    validation: [
      ...c.validation.filter((f) => !(f.code === COMPILED_RULE && gone.has(f.subject))),
      ...broken,
    ],
  };
}
