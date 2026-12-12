import { statesOf } from '../../typing/refs';
import { ident } from './names';
import { col, entityOf, where, type C, type InvArtifact, type Spec } from './types';

/*
 * C3-C1: the database artifacts of the two server kinds that depend only on rows (plan §3).
 * `capacity` → one trigger on the counted table; `derived` → one trigger keeping a column equal
 * to its source. Anything Go Ship cannot locate exactly stays uncompiled, with the reason.
 */

const refTarget = (c: C, entity: string, field: string) =>
  entityOf(c, entity)?.fields.find((f) => f.name === field && f.type === 'ref')?.ref;

export function capacityArtifact(c: C, id: string, s: Spec<'capacity'>): InvArtifact | string {
  const e = entityOf(c, s.counted);
  const link = e && s.parent.entity === e.name ? col(e, s.parent) : undefined;
  const parentName = e && refTarget(c, e.name, s.parent.field);
  const parent = parentName ? entityOf(c, parentName) : undefined;
  if (!e || !link || !parent) return 'its parent is not a link of the counted rows';
  let limit: { column: string } | { value: number };
  if (s.limit.source.from === 'const') {
    if (s.limit.model === 'remaining') return 'a remaining limit must be a column of the parent';
    limit = { value: s.limit.source.value };
  } else {
    const counter =
      s.limit.source.field.entity === parent.name ? col(parent, s.limit.source.field) : undefined;
    if (!counter) return 'its limit is not a column of the parent';
    limit = { column: counter };
  }
  const quantity = s.quantity.from === 'field' ? col(e, s.quantity.field) : null;
  if (s.quantity.from === 'field' && !quantity) return 'its quantity is not a column';
  const active = where(e, s.active);
  if (s.active && !e.fields.some((f) => f.column === active?.column))
    return 'its active field is not a column';
  const states = s.active ? (statesOf(c, s.active.field) ?? []) : [];
  if (s.releasedBy.some((m) => !states.includes(m.from) || !states.includes(m.to)))
    return 'a release move names a state the active field does not have';
  return {
    ids: [id],
    table: e.table,
    entity: e.name,
    kind: 'capacity',
    model: s.limit.model,
    link: link as string,
    parentTable: parent.table,
    parentEntity: parent.name,
    limit,
    quantity: quantity ?? null,
    active,
    release: s.releasedBy.map((m) => ({ from: m.from, to: m.to })),
    operations: s.operations,
    name: ident(`goship_capacity_${e.table}_${link}`),
    reused: false,
  };
}

export function derivedArtifact(c: C, id: string, s: Spec<'derived'>): InvArtifact | string {
  const e = entityOf(c, s.field.entity);
  const column = e && col(e, s.field);
  if (!e || !column) return 'its field is not a column';
  const base = { ids: [id], table: e.table, entity: e.name, kind: 'derived' as const, column };
  const name = ident(`goship_derived_${e.table}_${column}`);
  if (s.from.as === 'snapshot') {
    if (s.from.path.length !== 1) return 'a snapshot path longer than one link';
    const step = s.from.path[0]!;
    const link = step.entity === e.name ? col(e, step) : undefined;
    const targetName = refTarget(c, e.name, step.field);
    const target = targetName ? entityOf(c, targetName) : undefined;
    const source = target && s.from.field.entity === target.name ? col(target, s.from.field) : '';
    if (!link || !target || !source) return 'its snapshot source is not reached by one link';
    return {
      ...base,
      source: { as: 'snapshot', link, table: target.table, column: source },
      name,
      reused: false,
    };
  }
  const child = entityOf(c, s.from.child);
  const link = child && s.from.link.entity === child.name ? col(child, s.from.link) : undefined;
  const sum = child && s.from.sum.entity === child.name ? col(child, s.from.sum) : undefined;
  if (!child || !link || !sum || refTarget(c, child.name, s.from.link.field) !== e.name)
    return 'its total is not over lines linked to the row';
  return {
    ...base,
    source: { as: 'total', table: child.table, link, sum },
    name,
    reused: false,
  };
}
