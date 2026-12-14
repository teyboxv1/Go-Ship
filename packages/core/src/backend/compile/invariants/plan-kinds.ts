import { uniqueColumns } from '../../resolve';
import { dateRange, inclusiveRange } from '../range';
import { checkSpec, exclusionSpec } from '../../typing/structure';
import { uniqueName } from '../sql';
import { ident } from './names';
import { col, entityOf, sameJson, where, type C, type InvArtifact, type Spec } from './types';

/* Constraint kinds (C3-B): a structure constraint on the same spec is reused, else a new one. */

export function uniqueArtifact(c: C, id: string, s: Spec<'unique'>): InvArtifact | string {
  const e = entityOf(c, s.entity);
  const cols = e ? s.fields.map((f) => col(e, f)) : [];
  if (!e || cols.some((x) => !x)) return 'its fields are not columns';
  const columns = cols as string[];
  const sameCols = (g: string[]) =>
    g.length === columns.length && g.every((x) => columns.includes(x));
  const group = [
    ...e.uniques.map((g) => uniqueColumns(e, g)),
    ...e.fields.filter((f) => f.unique && f.column !== 'id').map((f) => [f.column]),
  ].find(sameCols);
  const w = where(e, s.where);
  const base = { ids: [id], table: e.table, entity: e.name, kind: 'unique' as const, where: w };
  if (group && !w) return { ...base, columns: group, name: uniqueName(e, group), reused: true };
  const suffix = w ? `when_${w.column}_key` : 'rule_key';
  return {
    ...base,
    columns,
    name: ident(`${e.table}_${columns.join('_')}_${suffix}`),
    reused: false,
  };
}

export function checkArtifact(c: C, id: string, s: Spec<'check'>): InvArtifact | string {
  const e = entityOf(c, s.field.entity);
  const column = e && col(e, s.field);
  if (!e || !column) return 'its field is not a column';
  const other = s.test.op === 'compare' ? (col(e, s.test.other) ?? null) : null;
  if (s.test.op === 'compare' && !other) return 'its compared field is not a column';
  const base = { ids: [id], table: e.table, entity: e.name, kind: 'check' as const, column, other };
  const k = e.checks.find((x) => x.source !== 'default' && sameJson(checkSpec(e, x), s));
  if (k)
    return {
      ...base,
      test: s.test,
      name: `${e.table}_${k.column}_${k.kind}${k.other ? `_${k.other}` : ''}`,
      reused: true,
    };
  return {
    ...base,
    test: s.test,
    name: ident(`${e.table}_${column}_${s.test.op}_rule`),
    reused: false,
  };
}

export function exclusionArtifact(c: C, id: string, s: Spec<'exclusion'>): InvArtifact | string {
  const e = entityOf(c, s.entity);
  const [resource, start, end] = e ? [s.resource, s.start, s.end].map((r) => col(e, r)) : [];
  if (!e || !resource || !start || !end) return 'its fields are not columns';
  const x = e.exclusions.find((z) => sameJson(exclusionSpec(c, e, z), s));
  const name = x
    ? `${e.table}_${x.resource}_${x.start}_no_overlap`
    : ident(`${e.table}_${resource}_${start}_no_overlap_rule`);
  const active = where(e, s.activeWhere);
  return {
    ids: [id],
    table: e.table,
    entity: e.name,
    kind: 'exclusion',
    resource,
    start,
    end,
    active,
    dates: dateRange(e, start),
    inclusive: inclusiveRange(e, start, end),
    name,
    reused: !!x,
  };
}

export function referenceArtifact(c: C, id: string, s: Spec<'reference'>): InvArtifact | string {
  const e = entityOf(c, s.from.entity);
  const f = e?.fields.find((x) => x.name === s.from.field);
  const to = entityOf(c, s.to);
  if (!e || !f || !to) return 'its link does not resolve';
  // The link is a foreign key only when the column is a ref to that table (sql.ts emits it).
  if (f.type !== 'ref' || f.ref !== to.name)
    return `${e.name}.${f.name} is not a link to ${to.name}`;
  const name = ident(`${e.table}_${f.column}_fkey`);
  return {
    ids: [id],
    table: e.table,
    entity: e.name,
    kind: 'reference',
    column: f.column,
    to: to.table,
    name,
    reused: true,
  };
}

/** The state machine's own moves are legal too: a rule adds proof, never a second machine. */
