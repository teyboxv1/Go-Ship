import type { BackendContractContent, ContractEntity, Invariant, Policy } from '@go-ship/schemas';
import { isMiss, resolveEntity, resolveLocation } from '../resolve';
import { grantActions } from '../typing/link-kinds';
import { locationOps } from './critical';

/*
 * Row-visibility rules (`rls` invariants, C0 release fix). A policy on the right table is not
 * proof that a rule holds: `using (true)` on Listing does not keep drafts hidden. C0 cannot read a
 * rule's sentence, so it links a rule to access only by structure:
 * - an `all` read with no filter can never enforce a visibility rule (the query is held instead);
 * - a rule that names columns (`Listing(status)`) is established when every read of the table is
 *   own rows, tenant rows, or a fixed filter on one of those columns;
 * - anything else stays unproven: generated, never reported as verified.
 */

type C = Pick<BackendContractContent, 'entities' | 'operations' | 'invariants'>;

export interface VisibilityRule {
  rule: Invariant;
  /** Columns the rule names; empty when it names only the table. */
  columns: string[];
}

/** The tables an `rls` rule names, with its resolved columns. */
function ruleTables(c: C, v: Invariant): Array<{ entity: ContractEntity; columns: string[] }> {
  const loc = resolveLocation(c.entities, v.location);
  if (loc)
    return loc.entity
      ? [{ entity: loc.entity, columns: loc.columns.flatMap((x) => (isMiss(x) ? [] : [x.column])) }]
      : [];
  const ops = locationOps(c, v);
  const names = ops.length
    ? ops.map((o) => o.entities[0]!)
    : v.location.split(',').map((x) => x.trim());
  return names
    .map((n) => resolveEntity(c.entities, n))
    .filter((e): e is ContractEntity => !!e)
    .map((entity) => ({ entity, columns: [] }));
}

/**
 * V1: an `rls` rule its draft writes as a permission on writes only (`Tool create, update own`)
 * does not limit who sees rows. Any other rule (untyped, unparsable, or naming read) still does.
 */
function writeOnly(v: Invariant): boolean {
  if (v.drafted?.kind !== 'grant') return false;
  const actions = grantActions(v.drafted.spec);
  return !!actions && !actions.includes('read');
}

/** Entity name → the `rls` rules that limit who sees its rows. */
export function visibilityRules(c: C): Map<string, VisibilityRule[]> {
  const out = new Map<string, VisibilityRule[]>();
  for (const v of c.invariants.filter((x) => x.enforcement === 'rls' && !writeOnly(x)))
    for (const t of ruleTables(c, v))
      out.set(t.entity.name, [...(out.get(t.entity.name) ?? []), { rule: v, columns: t.columns }]);
  return out;
}

/** May an `all` read with this fixed filter exist on a table with these rules? */
export function sliceAllowed(
  rules: VisibilityRule[],
  where: Policy['where'],
): VisibilityRule | null {
  if (!where.length) return rules[0] ?? null;
  return (
    rules.find((r) => r.columns.length > 0 && !where.some((w) => r.columns.includes(w.column))) ??
    null
  );
}

export type RuleState = 'established' | 'unproven' | 'no-policy';

/** How far Go Ship can show that the compiled policies carry an `rls` rule. */
export function visibilityState(
  c: Pick<BackendContractContent, 'entities' | 'operations' | 'policies'>,
  v: Invariant,
): RuleState {
  const tables = ruleTables({ ...c, invariants: [] }, v);
  const policies = c.policies.filter((p) => tables.some((t) => t.entity.name === p.entity));
  if (!tables.length || !policies.length) return 'no-policy';
  const established = tables.every((t) => {
    const reads = policies.filter((p) => p.entity === t.entity.name && p.action === 'read');
    const tied = (p: Policy) =>
      p.condition === 'own' ||
      p.condition === 'tenant' ||
      (p.condition === 'all' && p.where.some((w) => t.columns.includes(w.column)));
    return t.columns.length > 0 && reads.some((p) => p.condition === 'all') && reads.every(tied);
  });
  return established ? 'established' : 'unproven';
}
