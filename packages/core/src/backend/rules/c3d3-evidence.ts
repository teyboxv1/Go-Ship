import type {
  BackendContractContent,
  Invariant,
  Operation,
  ValidationFinding,
} from '@go-ship/schemas';
import { invariantPlan, TRIGGER_SERVER_KINDS } from '../compile/invariants/plan';
import { markerSql } from '../compile/invariants/sql';
import { fillOf, unfilledColumns } from '../compile/invariants/withheld';
import { shippedOutput } from './c3b-evidence';
import { c0Critical, locationOps } from './critical';
import { ruleHoldFinding } from './unenforced';

/*
 * C3-D3 release evidence (plan §2.4, §9.2 states 3–4, §9.7). An operation that failed closed
 * because a required column was never filled (travel createBooking: `total`) runs once a shipped
 * derived trigger fills that column. Compiling the trigger is not evidence that the operation is
 * safe to run, so the release is checked on the pack Go Ship actually ships. Every rule it depends
 * on must have:
 *   1. a typed server kind (`capacity` / `derived`) whose trigger is the enforcement;
 *   2. its artifact in the shipped plan (not withheld, not uncompiled), governing this operation;
 *   3. the `goship:INV-n` marker on that artifact;
 *   4. a bound `[INV-n]` refusal case (`throws_ok`) in the generated suite.
 * The rules it depends on are every C0-critical rule located on it and every rule whose trigger
 * fills one of its columns. Any part missing holds the operation (`critical-rule-unenforced`),
 * so it stays held instead of running unproven. Nothing here releases anything: it only holds.
 */

type C = BackendContractContent;
type Out = ReturnType<typeof shippedOutput>;

/** Operations a shipped derived trigger makes runnable (they fail closed without its fill). */
export function filledOperations(c: C, out: Out = shippedOutput(c)): Operation[] {
  const fills = new Set(out.plan.artifacts.flatMap(fillOf));
  if (!fills.size) return [];
  return c.operations.filter(
    (o) => unfilledColumns(c, o).length > 0 && unfilledColumns(c, o, fills).length === 0,
  );
}

/** The rules a filled operation depends on: critical ones located on it, and its fills. */
export function dependedRules(c: C, op: Operation, out: Out = shippedOutput(c)): Invariant[] {
  const used = new Set(unfilledColumns(c, op).map((u) => `${u.entity}.${u.column}`));
  const fillIds = new Set(
    out.plan.artifacts.filter((a) => fillOf(a).some((k) => used.has(k))).flatMap((a) => a.ids),
  );
  return c.invariants.filter(
    (v) => fillIds.has(v.id) || (c0Critical(c, v) && locationOps(c, v).some((o) => o.id === op.id)),
  );
}

/** Why `v` is not proven enforced for `op` in the shipped pack, or null when it is. */
export function ruleGap(c: C, op: Operation | null, v: Invariant, out: Out): string | null {
  if (v.typing?.state !== 'typed' || !v.spec) return `${v.id} is not typed`;
  const kind = v.spec.kind;
  if (!TRIGGER_SERVER_KINDS.includes(kind)) return `${v.id} is ${kind}, not enforced by a trigger`;
  if (out.plan.uncompiled.some((u) => u.id === v.id)) return `${v.id} does not compile`;
  if (out.plan.withheld.some((w) => w.id === v.id)) return `${v.id} is withheld from the pack`;
  const a = out.plan.artifacts.find((x) => x.ids.includes(v.id));
  if (!a || a.kind !== kind) return `no ${kind} artifact ships for ${v.id}`;
  if (a.kind === 'capacity' && (!op || !a.operations.includes(op.id)))
    return `${a.name} does not govern ${op?.id ?? 'this write'}`;
  if (!new RegExp(`goship:${v.id}( |'|$)`, 'm').test(markerSql(a, true)))
    return `${a.name} does not carry goship:${v.id}`;
  const tag = `[${v.id}]`;
  if (!out.tests.some((t) => t.includes('throws_ok(') && t.includes(tag)))
    return `no bound ${tag} refusal case is generated for ${a.name}`;
  return null;
}

/**
 * V1 (C5): a `derived` rule located on its table (as the draft prompt asks) is enforced by its
 * shipped trigger for every write, with the same proof as a release (parts 1–4 above).
 */
export const derivedProof = (c: C, v: Invariant, out: Out = shippedOutput(c)) =>
  v.spec?.kind === 'derived' ? ruleGap(c, null, v, out) : `${v.id} is not a derived rule`;

const holdOf = (op: Operation, open: { v: Invariant; why: string }[]): ValidationFinding => {
  const hold = ruleHoldFinding(
    op.id,
    open.map((x) => x.v),
  );
  const reasons = open.map((x) => x.why).join('; ');
  return { ...hold, message: `${hold.message} In the pack Go Ship ships: ${reasons}.` };
};

/**
 * Holds every filled operation of the shipped pack whose rules are not all proven. `c` is the
 * final contract; `shipped` is it without its held operations (the pack's contract).
 */
export function filledReleaseHolds(c: C, shipped: C): C {
  if (!invariantPlan(shipped).artifacts.some((a) => fillOf(a).length)) return c;
  const out = shippedOutput(shipped);
  const holds = filledOperations(shipped, out).flatMap((op) => {
    const rules = dependedRules(shipped, op, out);
    const open = rules.flatMap((v) => {
      const why = ruleGap(shipped, op, v, out);
      return why ? [{ v, why }] : [];
    });
    return open.length ? [holdOf(op, open)] : [];
  });
  return holds.length ? { ...c, validation: [...c.validation, ...holds] } : c;
}
