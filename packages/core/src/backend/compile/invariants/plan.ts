import type { BackendContractContent, Invariant, RuleSpec } from '@go-ship/schemas';
import { checkArtifact, exclusionArtifact, referenceArtifact, uniqueArtifact } from './plan-kinds';
import { capacityArtifact, derivedArtifact } from './plan-server';
import { triggerArtifact } from './plan-triggers';
import { ARTIFACT_KINDS, type C, type InvArtifact, type InvariantPlan } from './types';
import { shippedFills, withheldReason } from './withheld';

/*
 * C3-B: which database artifact enforces each typed database rule (`unique`, `check`,
 * `exclusion`, `reference`, `immutable`, `transition`). A rule Go Ship already compiles as a
 * structure (a unique key, a check, a no-overlap rule, a link) reuses that constraint and only
 * gains its `goship:INV-n` marker; any other gets its own artifact. Rules that share an artifact
 * share it (one trigger per table for immutability, one per state field for transitions).
 * C3-C1 adds `capacity` and `derived` (triggers too); an artifact that would change an operation
 * failing closed today is withheld from the shipped pack (plan §9.5).
 *
 * Nothing here releases an operation: holds never read this plan (strict release policy).
 */

export {
  ARTIFACT_KINDS,
  DB_KINDS,
  TRIGGER_SERVER_KINDS,
  type InvArtifact,
  type InvariantPlan,
  type Move,
  type Where,
} from './types';

export const dbRules = (c: Pick<C, 'invariants'>) =>
  c.invariants.filter(
    (v): v is Invariant & { spec: RuleSpec } =>
      v.typing?.state === 'typed' && !!v.spec && ARTIFACT_KINDS.includes(v.spec.kind),
  );

function artifactOf(c: C, v: Invariant & { spec: RuleSpec }): InvArtifact | string {
  const s = v.spec;
  if (s.kind === 'unique') return uniqueArtifact(c, v.id, s);
  if (s.kind === 'check') return checkArtifact(c, v.id, s);
  if (s.kind === 'exclusion') return exclusionArtifact(c, v.id, s);
  if (s.kind === 'reference') return referenceArtifact(c, v.id, s);
  if (s.kind === 'immutable' || s.kind === 'transition') return triggerArtifact(c, v.id, s);
  if (s.kind === 'capacity') return capacityArtifact(c, v.id, s);
  if (s.kind === 'derived') return derivedArtifact(c, v.id, s);
  return 'not a database kind';
}

/**
 * `all`: include the artifacts withheld from the shipped pack (plan §9.5) — the test-only compile
 * that proves them. The shipped pack never passes it.
 */
export function planInvariants(c: C, opts: { all?: boolean } = {}): InvariantPlan {
  const artifacts: InvArtifact[] = [];
  const uncompiled: InvariantPlan['uncompiled'] = [];
  const withheld: InvariantPlan['withheld'] = [];
  const add = (a: InvArtifact) => {
    const same = artifacts.find(
      (x) => x.kind === a.kind && x.name === a.name && x.table === a.table,
    );
    if (!same) return artifacts.push(a);
    same.ids.push(...a.ids.filter((i) => !same.ids.includes(i)));
    if (same.kind === 'immutable' && a.kind === 'immutable') same.rules.push(...a.rules);
    if (same.kind === 'transition' && a.kind === 'transition') {
      same.direct ||= a.direct;
      same.rules.push(...a.rules);
      for (const m of a.legal)
        if (!same.legal.some((x) => x.from === m.from && x.to === m.to)) same.legal.push(m);
    }
  };
  const compiled: [Invariant, InvArtifact][] = [];
  for (const v of dbRules(c)) {
    const got = artifactOf(c, v);
    if (typeof got === 'string') uncompiled.push({ id: v.id, reason: got });
    else compiled.push([v, got]);
  }
  const fills = shippedFills(
    c,
    compiled.map(([, a]) => a),
  );
  for (const [v, got] of compiled) {
    const why = withheldReason(c, got, fills);
    if (why) withheld.push({ id: v.id, name: got.name, reason: why });
    if (!why || opts.all) add(got);
  }
  return { artifacts, uncompiled, withheld };
}

type Partial4 = Pick<BackendContractContent, 'entities'> &
  Partial<Pick<BackendContractContent, 'invariants' | 'stateMachines' | 'operations' | 'target'>>;

/** The plan of any contract shape (a structure-only one has no typed rule, so no artifact). */
export const invariantPlan = (c: Partial4, opts: { all?: boolean } = {}) =>
  planInvariants(
    {
      entities: c.entities,
      invariants: c.invariants ?? [],
      stateMachines: c.stateMachines ?? [],
      operations: c.operations ?? [],
      ...(c.target ? { target: c.target } : {}),
    },
    opts,
  );
