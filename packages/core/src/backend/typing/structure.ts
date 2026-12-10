import type {
  ColumnCheck,
  ContractEntity,
  Exclusion,
  FieldRef,
  Invariant,
  RuleSpec,
} from '@go-ship/schemas';
import { isMiss, resolveLocation, uniqueColumns } from '../resolve';
import { locationOps } from '../rules/critical';
import { miss, ok, statesOf, type C, type Got } from './refs';

/*
 * Typing without AI (C3-A): for rules of contracts stored before C3 and drafts that did not type
 * a rule. Only Go Ship's own typed structures count: a unique key, a check, a no-overlap rule or a
 * link on exactly the columns the rule names. Anything else needs the draft's typed spec, so it is
 * unresolved; a non-critical service or job rule becomes an implementation contract (pending).
 *
 * Permission rules (`rls`) are never typed from structure: their scope (own rows, a member, a
 * live slice) is meaning only the typed spec carries, and a link by table name is not allowed.
 */

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

const refOf = (e: ContractEntity, column: string): FieldRef | null => {
  const f = e.fields.find((x) => x.column === column);
  return f ? { entity: e.name, field: f.name } : null;
};

/** A structure check as a `check` spec (C3-B reuses the constraint when the specs match). */
export function checkSpec(e: ContractEntity, k: ColumnCheck): RuleSpec | null {
  const field = refOf(e, k.column);
  if (!field) return null;
  if (k.kind === 'range')
    return { kind: 'check', field, test: { op: 'range', min: k.min ?? null, max: k.max ?? null } };
  if (k.kind === 'length' && k.max)
    return { kind: 'check', field, test: { op: 'length', max: k.max } };
  if (k.kind === 'in' && k.values?.length)
    return { kind: 'check', field, test: { op: 'in', values: k.values } };
  const other = k.other ? refOf(e, k.other) : null;
  if (k.kind === 'compare' && other && k.op)
    return { kind: 'check', field, test: { op: 'compare', comparator: k.op, other } };
  return null;
}

/** The structure on exactly these columns of `e`, as a spec. */
function onColumns(c: C, e: ContractEntity, cols: string[]): RuleSpec | null {
  const refs = cols.map((col) => refOf(e, col));
  if (refs.some((r) => !r)) return null;
  const fields = refs as FieldRef[];
  const keyed =
    e.uniques.some((g) => sameSet(uniqueColumns(e, g), cols)) ||
    (cols.length === 1 && e.fields.some((f) => f.unique && f.column === cols[0]));
  if (keyed) return { kind: 'unique', entity: e.name, fields, where: null };
  const k = e.checks.find(
    (x) => x.source !== 'default' && sameSet([x.column, ...(x.other ? [x.other] : [])], cols),
  );
  if (k) return checkSpec(e, k);
  const x = e.exclusions.find(
    (z) =>
      cols.includes(z.resource) && cols.every((col) => [z.resource, z.start, z.end].includes(col)),
  );
  // A link on the column is not evidence: "one active pledge per sapling" sits on a link too.
  return x ? exclusionSpec(c, e, x) : null;
}

/** A structure no-overlap rule as an `exclusion` spec (null when its statuses do not resolve). */
export function exclusionSpec(
  c: Pick<C, 'entities' | 'stateMachines'>,
  e: ContractEntity,
  x: Exclusion,
): RuleSpec | null {
  const [resource, start, end] = [x.resource, x.start, x.end].map((col) => refOf(e, col));
  if (!resource || !start || !end) return null;
  const status = x.statusColumn ? refOf(e, x.statusColumn) : null;
  const states = status ? statesOf(c, status) : null;
  const active = states?.filter((s) => !x.ignoreStatuses.includes(s));
  const activeWhere =
    status && active?.length && x.ignoreStatuses.length ? { field: status, in: active } : null;
  if (x.ignoreStatuses.length && !activeWhere) return null;
  return { kind: 'exclusion', entity: e.name, resource, start, end, activeWhere };
}

export function fromStructure(c: C, v: Invariant, critical: boolean): Got<RuleSpec> {
  if (v.enforcement === 'rls')
    return miss(
      'a permission rule is typed only from the draft (its scope or slice, linked to confirmed permissions)',
    );
  if (v.enforcement === 'constraint') {
    const loc = resolveLocation(c.entities, v.location);
    if (!loc?.entity || !loc.columns.length || loc.columns.some(isMiss))
      return miss(`its location "${v.location || '—'}" is not \`Table(field,…)\` on real columns`);
    const cols = loc.columns.map((x) => (isMiss(x) ? '' : x.column));
    const spec = onColumns(c, loc.entity, cols);
    return spec
      ? ok(spec)
      : miss(
          `no unique key, check, no-overlap rule or link on ${loc.entity.name}(${cols.join(', ')}) carries it`,
        );
  }
  if (v.enforcement === 'transaction')
    return miss(
      'a transaction rule needs its kind (capacity, transition, precondition) typed by the draft',
    );
  if (critical)
    return miss(
      `a critical ${v.enforcement} rule needs its kind typed by the draft (a precondition, a derived value, or an implementation contract)`,
    );
  const op = locationOps(c, v)[0];
  return ok({ kind: v.enforcement, operation: op?.id ?? null, outcome: '' });
}
