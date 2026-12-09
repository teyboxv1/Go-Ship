import type {
  BackendContractContent,
  Invariant,
  RuleKind,
  RuleSpec,
  UnresolvedDecision,
} from '@go-ship/schemas';
import { CONTRACT_KINDS } from '@go-ship/schemas';
import { check, exclusion, immutable, reference, unique } from './db-kinds';
import { historyCritical, isCritical, KIND_CRITICAL } from './critical';
import { grantLink, implementation } from './link-kinds';
import { isOk, type C, type Got } from './refs';
import { capacity, derived, precondition, transition } from './server-kinds';
import { fromStructure } from './structure';

/*
 * The typing pass (C3-A). Every rule gets a kind and a resolved spec, or stays unresolved with a
 * decision. Typing is metadata only in C3-A: it compiles nothing and no hold reads it, so no
 * operation changes state. An unresolved rule can never count as enforced (C3-D releases an
 * operation only for typed, compiled and bound rules).
 */

const PARSE: Record<
  Exclude<RuleKind, (typeof CONTRACT_KINDS)[number]>,
  (c: C, line: string) => Got<RuleSpec>
> = {
  unique,
  check,
  exclusion,
  reference,
  immutable,
  transition,
  capacity,
  precondition,
  derived,
  grant: grantLink,
};

const isContractKind = (k: RuleKind): k is (typeof CONTRACT_KINDS)[number] =>
  (CONTRACT_KINDS as readonly string[]).includes(k);

function specOf(
  c: C,
  v: Invariant,
  critical: boolean,
): { spec: Got<RuleSpec>; basis: 'draft' | 'structure' } {
  const d = v.drafted;
  if (!d) return { spec: fromStructure(c, v, critical), basis: 'structure' };
  const spec = isContractKind(d.kind)
    ? implementation(c, d.kind, d.spec)
    : PARSE[d.kind](c, d.spec);
  return { spec, basis: 'draft' };
}

/** One rule, typed against the contract (pure; the same rule and contract give the same result). */
export function typeRule(
  c: C & Pick<BackendContractContent, 'invariants'>,
  v: Invariant,
  fromHistory: boolean,
): Invariant {
  const base: Invariant = { ...v };
  delete base.kind;
  delete base.spec;
  delete base.typing;
  const critical = isCritical(c, v) || fromHistory;
  if (v.carried)
    return {
      ...base,
      critical: true,
      typing: {
        state: 'unresolved',
        basis: 'history',
        reasons: ['A stored revision had this critical rule and the new draft dropped it.'],
      },
    };
  const { spec, basis } = specOf(c, v, critical);
  if (!isOk(spec))
    return {
      ...base,
      critical,
      typing: {
        state: 'unresolved',
        basis: v.drafted ? 'draft' : 'none',
        reasons: [`Go Ship could not type it: ${spec.miss}.`],
      },
    };
  const kind = spec.ok.kind;
  return {
    ...base,
    kind,
    spec: spec.ok,
    critical: critical || KIND_CRITICAL.has(kind),
    typing: { state: isContractKind(kind) ? 'contract' : 'typed', basis, reasons: [] },
  };
}

const DECISION = 'rule-typing-';

const decisionFor = (v: Invariant): UnresolvedDecision => ({
  id: `${DECISION}${v.id}`,
  subject: v.id,
  question: `How is ${v.id} (${v.source}) "${v.statement}" enforced? ${(v.typing?.reasons ?? []).join(' ')} Until it is typed it cannot count as enforced, and operations held for it stay held.`,
  default: 'closed',
});

/**
 * Types every rule of `c`. `history` = the project's trusted stored revisions (server-written,
 * oldest first): a rule critical in any of them stays critical (plan §10.7).
 */
export function typeRules(
  c: BackendContractContent,
  history: BackendContractContent[] = [],
): BackendContractContent {
  const critSources = historyCritical(history);
  const invariants = c.invariants.map((v) => typeRule(c, v, critSources.has(v.source)));
  const unresolved = [
    ...c.unresolved.filter((d) => !d.id.startsWith(DECISION)),
    ...invariants.filter((v) => v.typing?.state === 'unresolved').map(decisionFor),
  ];
  return { ...c, invariants, unresolved };
}

export { carryCritical } from './critical';
export { KIND_CRITICAL };
