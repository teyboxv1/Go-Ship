import type { BackendContractContent, ContractEntity, Invariant } from '@go-ship/schemas';
import { isMiss, resolveEntity, resolveLocation } from '../resolve';
import { locationOps } from './critical';

/*
 * Whether a database rule (constraint / rls) maps to something Go Ship compiled (C0 task 10):
 * a unique group, check or no-overlap rule on the resolved `Table(cols)`, or a policy on the
 * table. A rule with no artifact would read as done while nothing enforces it.
 */

type C = Pick<BackendContractContent, 'entities' | 'operations' | 'policies'>;

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** A constraint on exactly these columns (Go Ship's default text limits do not count). */
function constrains(e: ContractEntity, cols: string[]): boolean {
  if (e.uniques.some((g) => sameSet(g, cols))) return true;
  if (e.fields.some((f) => f.unique && sameSet([f.column], cols))) return true;
  if (e.checks.some((k) => k.source !== 'default' && sameSet([k.column, ...(k.other ? [k.other] : [])], cols)))
    return true;
  return e.exclusions.some(
    (x) => cols.includes(x.resource) && cols.every((col) => [x.resource, x.start, x.end].includes(col)),
  );
}

const anyConstraint = (e: ContractEntity) =>
  e.uniques.length > 0 ||
  e.fields.some((f) => f.unique) ||
  e.checks.some((k) => k.source !== 'default') ||
  e.exclusions.length > 0;

const policed = (c: C, e: ContractEntity) => c.policies.some((p) => p.entity === e.name);

const covered = (c: C, v: Invariant, e: ContractEntity) =>
  v.enforcement === 'rls' ? policed(c, e) : anyConstraint(e);

/** True when the rule has a compiled artifact (or names nothing to check it against). */
export function hasArtifact(c: C, v: Invariant): boolean {
  const loc = resolveLocation(c.entities, v.location);
  if (loc) {
    if (!loc.entity || loc.columns.some(isMiss)) return false;
    const cols = loc.columns.map((x) => (isMiss(x) ? '' : x.column));
    return v.enforcement === 'rls' ? policed(c, loc.entity) : constrains(loc.entity, cols);
  }
  const ops = locationOps(c, v);
  if (ops.length)
    return ops.every((o) => {
      const e = c.entities.find((x) => x.name === o.entities[0]);
      return !!e && (covered(c, v, e) || !!o.transaction?.unique.length);
    });
  const tables = v.location
    .split(',')
    .map((x) => resolveEntity(c.entities, x))
    .filter((e): e is ContractEntity => !!e);
  return tables.length > 0 && tables.every((e) => covered(c, v, e));
}
