import type { BackendContractContent, Invariant, Operation } from '@go-ship/schemas';
import { invariantPlan } from '../compile/invariants';
import { preconditionsPlan } from '../compile/preconditions';
import { isCritical } from '../typing/critical';
import { locationOps } from './critical';

/*
 * V1 (owner decision, option B): business rules only the coding agent can write. Go Ship still
 * builds the operation; it never claims the rule is enforced:
 *   - compiled: Go Ship's own artifact enforces it (a precondition, capacity or derived trigger);
 *   - required: a rule the agent must write (all but side effects and rules marked not critical). On the own-server stacks the operation ships
 *     with a fail-closed stub: the runtime refuses it (501) until its rule file is marked done.
 *     Where no stub can be generated (Supabase) the operation stays held, as before;
 *   - side effect: a notification, email or other background job. It never blocks the operation.
 * Database rules (constraint, rls) are not agent rules: without an artifact they hold, as before.
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'operations' | 'stateMachines' | 'invariants' | 'target'
> &
  Partial<Pick<BackendContractContent, 'validation'>>;

const compiledCache = new WeakMap<object, Set<string>>();

/** Rule ids Go Ship compiles on every stack: preconditions, capacity and derived triggers. */
export function compiledRuleIds(c: C): Set<string> {
  const hit = compiledCache.get(c);
  if (hit) return hit;
  const ids = new Set([
    ...invariantPlan(c as BackendContractContent)
      .artifacts.filter((a) => a.kind === 'capacity' || a.kind === 'derived')
      .flatMap((a) => a.ids),
    ...preconditionsPlan(c).compiled.map((a) => a.id),
  ]);
  compiledCache.set(c, ids);
  return ids;
}

/** A notification, email or other work done later: never a reason to refuse the operation. */
export const sideEffect = (v: Invariant) => v.enforcement === 'job' || v.spec?.kind === 'job';

/** The stack can ship a fail-closed stub for the operation (the own-server runtimes). */
export const stubbable = (c: Pick<C, 'target'>) =>
  c.target === 'typescript' || c.target === 'laravel';

/** Code-only rules located on `op` that Go Ship does not compile (the agent writes them). */
export const agentRules = (c: C, op: Operation): Invariant[] =>
  c.invariants.filter(
    (v) =>
      (v.enforcement === 'service' || v.enforcement === 'job') &&
      locationOps(c, v).some((o) => o.id === op.id) &&
      !compiledRuleIds(c).has(v.id),
  );

/**
 * The draft marked it not critical, and nothing Go Ship classifies makes it critical. A rule with
 * no draft mark stays required (the typed `critical: false` is Go Ship's default): fail closed.
 */
const markedOrdinary = (c: C, v: Invariant) => v.drafted?.critical === false && !isCritical(c, v);

/**
 * The agent rules `op` must not run without: every one but side effects (a job runs after the
 * action, so it can never guard it) and rules marked not critical.
 */
export const requiredRules = (c: C, op: Operation): Invariant[] =>
  agentRules(c, op).filter((v) => !sideEffect(v) && !markedOrdinary(c, v));
