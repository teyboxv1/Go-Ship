import type { BackendContractContent, Invariant, RuleSpec } from '@go-ship/schemas';
import { checkArtifact, exclusionArtifact, referenceArtifact, uniqueArtifact } from './plan-kinds';
import { triggerArtifact } from './plan-triggers';
import { DB_KINDS, type C, type InvArtifact, type InvariantPlan } from './types';

/*
 * C3-B: which database artifact enforces each typed database rule (`unique`, `check`,
 * `exclusion`, `reference`, `immutable`, `transition`). A rule Go Ship already compiles as a
 * structure (a unique key, a check, a no-overlap rule, a link) reuses that constraint and only
 * gains its `goship:INV-n` marker; any other gets its own artifact. Rules that share an artifact
 * share it (one trigger per table for immutability, one per state field for transitions).
 *
 * Nothing here releases an operation: holds never read this plan (strict release policy).
 */

export { DB_KINDS, type InvArtifact, type InvariantPlan, type Move, type Where } from './types';

export const dbRules = (c: Pick<C, 'invariants'>) =>
  c.invariants.filter(
    (v): v is Invariant & { spec: RuleSpec } =>
      v.typing?.state === 'typed' && !!v.spec && DB_KINDS.includes(v.spec.kind),
  );

export function planInvariants(c: C): InvariantPlan {
  const artifacts: InvArtifact[] = [];
  const uncompiled: InvariantPlan['uncompiled'] = [];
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
  for (const v of dbRules(c)) {
    const s = v.spec;
    let got: InvArtifact | string = 'not a database kind';
    if (s.kind === 'unique') got = uniqueArtifact(c, v.id, s);
    if (s.kind === 'check') got = checkArtifact(c, v.id, s);
    if (s.kind === 'exclusion') got = exclusionArtifact(c, v.id, s);
    if (s.kind === 'reference') got = referenceArtifact(c, v.id, s);
    if (s.kind === 'immutable' || s.kind === 'transition') got = triggerArtifact(c, v.id, s);
    if (typeof got === 'string') uncompiled.push({ id: v.id, reason: got });
    else add(got);
  }
  return { artifacts, uncompiled };
}

type Partial4 = Pick<BackendContractContent, 'entities'> &
  Partial<Pick<BackendContractContent, 'invariants' | 'stateMachines' | 'operations'>>;

/** The plan of any contract shape (a structure-only one has no typed rule, so no artifact). */
export const invariantPlan = (c: Partial4) =>
  planInvariants({
    entities: c.entities,
    invariants: c.invariants ?? [],
    stateMachines: c.stateMachines ?? [],
    operations: c.operations ?? [],
  });
