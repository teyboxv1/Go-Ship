import type { BackendContractContent, ContractEntity, Invariant } from '@go-ship/schemas';
import { DB_KINDS, invariantPlan, invariantTests, type InvArtifact } from '../compile/invariants';
import { markerSql } from '../compile/invariants/sql';
import { isMiss, resolveEntity, resolveLocation } from '../resolve';
import { locationOps } from './critical';

/*
 * C3-D2 (plan §2.2, §9.2): evidence that a typed C3-B rule on a table is enforced by Go Ship's own
 * database artifact. Every part is required, and each is read from what Go Ship generates (never
 * from a comment, a TODO, a test name or a policy that merely exists):
 *   1. typed: the rule is `typed` as a C3-B database kind (unresolved and contract kinds never count);
 *   2. scoped: it is located on a table (an operation's rule is not released here), the artifact is
 *      on that table and, when the location names columns, on exactly those columns. An `rls`
 *      rule only counts as an `immutable` artifact (no other database kind restricts row access);
 *   3. compiled: the shipped plan (never the test-only `{ all: true }` compile) builds the artifact,
 *      and the rule is neither withheld nor uncompiled;
 *   4. marked: the database object's own comment (`comment on …`) carries `goship:INV-n`;
 *   5. bound: the generated pgTAP suite has an `[INV-n]` refusal case (`throws_ok`), which the C3-B
 *      mutation suites prove fails when the artifact is removed.
 * Anything Go Ship cannot show stays unproven, and the rule keeps blocking (fail closed).
 */

type C = BackendContractContent;
export type RuleEvidence = { ok: true; artifact: InvArtifact } | { ok: false; reason: string };

/** The C3-B kinds a rule hold may count (C3-C server kinds are never released in D2). */
export const RELEASABLE_KINDS: readonly string[] = DB_KINDS;

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** The columns an artifact constrains ([] = the whole row). */
function artifactColumns(a: InvArtifact, id: string): string[] {
  if (a.kind === 'unique') return a.columns;
  if (a.kind === 'check') return [a.column, ...(a.other ? [a.other] : [])];
  if (a.kind === 'exclusion') return [a.resource, a.start, a.end];
  if (a.kind === 'reference' || a.kind === 'transition') return [a.column];
  if (a.kind === 'immutable') return a.rules.find((r) => r.id === id)?.columns ?? [];
  return [];
}

/** The rule's table and named columns, or why its location is not one table. */
function located(c: C, v: Invariant): { entity: ContractEntity; columns: string[] } | string {
  if (locationOps(c, v).length) return `${v.id} is located on an operation`;
  const loc = resolveLocation(c.entities, v.location);
  if (loc) {
    if (!loc.entity || loc.columns.some(isMiss)) return `${v.location} does not resolve`;
    return { entity: loc.entity, columns: loc.columns.map((x) => (isMiss(x) ? '' : x.column)) };
  }
  const e = resolveEntity(c.entities, v.location.trim());
  return e ? { entity: e, columns: [] } : `${v.location || 'no location'} is not one table`;
}

/** The plan and the generated pgTAP lines of one contract (computed once per contract). */
export function shippedOutput(c: C) {
  const plan = invariantPlan(c);
  const ids = new Map(c.entities.map((e) => [e.name, '00000000-0000-4000-8000-000000000000']));
  return { plan, tests: invariantTests(c, c.entities, ids) };
}

export function c3bEvidence(
  c: C,
  v: Invariant,
  out: ReturnType<typeof shippedOutput> = shippedOutput(c),
): RuleEvidence {
  const no = (reason: string): RuleEvidence => ({ ok: false, reason });
  if (v.typing?.state !== 'typed' || !v.spec) return no(`${v.id} is not typed`);
  const kind = v.spec.kind;
  if (!RELEASABLE_KINDS.includes(kind)) return no(`${v.id} is ${kind}, not a C3-B database kind`);
  if (v.enforcement !== 'constraint' && !(v.enforcement === 'rls' && kind === 'immutable'))
    return no(`${v.id} (${v.enforcement}) is not enforced by a ${kind} artifact`);
  const loc = located(c, v);
  if (typeof loc === 'string') return no(loc);
  if (out.plan.uncompiled.some((u) => u.id === v.id)) return no(`${v.id} does not compile`);
  if (out.plan.withheld.some((w) => w.id === v.id)) return no(`${v.id} is withheld from the pack`);
  const a = out.plan.artifacts.find((x) => x.ids.includes(v.id));
  if (!a || a.kind !== kind) return no(`no ${kind} artifact ships for ${v.id}`);
  if (a.entity !== loc.entity.name) return no(`${a.name} is not on ${loc.entity.name}`);
  const cols = artifactColumns(a, v.id);
  if (loc.columns.length && !(kind === 'immutable' && !cols.length) && !sameSet(cols, loc.columns))
    return no(`${a.name} constrains (${cols.join(', ')}), not (${loc.columns.join(', ')})`);
  if (!new RegExp(`goship:${v.id}( |'|$)`, 'm').test(markerSql(a, true)))
    return no(`${a.name} does not carry goship:${v.id}`);
  const tag = `[${v.id}]`;
  if (!out.tests.some((t) => t.includes('throws_ok(') && t.includes(tag)))
    return no(`no bound ${tag} refusal case is generated for ${a.name}`);
  return { ok: true, artifact: a };
}
