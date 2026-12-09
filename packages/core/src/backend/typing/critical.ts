import type { BackendContractContent, Invariant, RuleKind } from '@go-ship/schemas';
import { c0Critical } from '../rules/critical';

/*
 * Criticality is monotonic (fix plan §1.4, plan §10.7). A rule is critical when Go Ship's
 * classification says so (C0's structural test, or a kind that guards data), when the draft
 * marked it, or when any trusted stored revision of the project had it critical. The AI can add
 * critical rules; it can never remove or downgrade one. A critical rule a new draft dropped is
 * carried forward, unresolved, until a person decides.
 */

type C = Pick<BackendContractContent, 'entities' | 'operations' | 'stateMachines' | 'invariants'>;

/** Kinds that are critical by themselves (fix plan §1.4). */
export const KIND_CRITICAL: ReadonlySet<RuleKind> = new Set<RuleKind>([
  'unique',
  'exclusion',
  'capacity',
  'transition',
  'immutable',
  'precondition',
]);

export const isCritical = (c: C, v: Invariant): boolean =>
  v.critical === true ||
  v.drafted?.critical === true ||
  c0Critical(c, v) ||
  (v.kind !== undefined && KIND_CRITICAL.has(v.kind));

/** Sources (spec rule ids) of rules critical in any of these revisions. */
export function historyCritical(history: BackendContractContent[]): Set<string> {
  const out = new Set<string>();
  for (const rev of history)
    for (const v of rev.invariants) if (v.source && isCritical(rev, v)) out.add(v.source);
  return out;
}

/** The latest stored version of each critical rule, by source. */
function latestCritical(history: BackendContractContent[]): Map<string, Invariant> {
  const out = new Map<string, Invariant>();
  for (const rev of history)
    for (const v of rev.invariants) if (v.source && isCritical(rev, v)) out.set(v.source, v);
  return out;
}

/**
 * Appends every critical rule of the history whose source the contract no longer has, as a carried,
 * critical rule (typed as unresolved by the typing pass). It keeps its enforcement and location, so
 * every check that holds operations for unenforced rules sees it exactly as before.
 */
export function carryCritical(
  c: BackendContractContent,
  history: BackendContractContent[],
): BackendContractContent {
  const present = new Set(c.invariants.map((v) => v.source));
  const missing = [...latestCritical(history).values()].filter((v) => !present.has(v.source));
  if (!missing.length) return c;
  const top = Math.max(0, ...c.invariants.map((v) => Number(v.id.replace('INV-', '')) || 0));
  const next = (n: number) => top + n + 1;
  const carried: Invariant[] = missing.map((v, i) => ({
    id: `INV-${next(i)}`,
    source: v.source,
    statement: v.statement,
    enforcement: v.enforcement,
    location: v.location,
    verification: v.verification,
    testId: `T-INV-${next(i)}`,
    status: 'planned',
    needsReview: v.needsReview,
    critical: true,
    carried: true,
  }));
  const trace = carried.flatMap((v) => [
    { kind: 'invariant' as const, id: v.id, source: v.source },
    { kind: 'test' as const, id: v.testId, source: v.id },
  ]);
  return { ...c, invariants: [...c.invariants, ...carried], trace: [...c.trace, ...trace] };
}
