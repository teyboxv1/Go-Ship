import type {
  BackendContractContent,
  ContractEntity,
  FieldRef,
  Operation,
  StateWhere,
} from '@go-ship/schemas';
import { findName } from '../names';
import { isMiss, resolveColumn, resolveEntity } from '../resolve';

/*
 * Name resolution for typed rules (C3-A). Every name a rule spec uses goes through the shared
 * resolver (fixed rules, never fuzzy): a table, a field, a link path, a state, an operation, a
 * role. Anything that does not resolve is a plain-sentence reason, and the rule stays unresolved.
 */

export type C = Pick<
  BackendContractContent,
  'entities' | 'operations' | 'stateMachines' | 'roles' | 'grants' | 'policies' | 'validation'
>;
export type Got<T> = { ok: T } | { miss: string };

export const ok = <T>(value: T): Got<T> => ({ ok: value });
export const miss = <T>(reason: string): Got<T> => ({ miss: reason });
export const isOk = <T>(g: Got<T>): g is { ok: T } => 'ok' in g;

export function entityNamed(c: C, name: string): Got<ContractEntity> {
  const e = resolveEntity(c.entities, name);
  return e ? ok(e) : miss(`no table "${name.trim()}"`);
}

/** A real field of `e` (audit columns have no field and cannot carry a rule). */
export function fieldNamed(e: ContractEntity, name: string): Got<FieldRef> {
  const r = resolveColumn(e, name);
  if (isMiss(r) || !r.field) return miss(`no field "${name.trim()}" on ${e.name}`);
  return ok({ entity: e.name, field: r.field.name });
}

export const fieldOf = (c: Pick<C, 'entities'>, r: FieldRef) =>
  c.entities.find((e) => e.name === r.entity)?.fields.find((f) => f.name === r.field);

/**
 * `a.b.c` from `from`: every hop but the last is a link field to the next table; the last is a
 * field of the table reached. Returns the link hops and the final field.
 */
export function pathFrom(
  c: C,
  from: ContractEntity,
  dotted: string,
): Got<{ hops: FieldRef[]; field: FieldRef; end: ContractEntity }> {
  const parts = dotted
    .split('.')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return miss('an empty path');
  const hops: FieldRef[] = [];
  let at = from;
  for (const part of parts.slice(0, -1)) {
    const f = fieldNamed(at, part);
    if (!isOk(f)) return f;
    const next = fieldOf(c, f.ok);
    const target =
      next?.type === 'ref' && next.ref ? c.entities.find((e) => e.name === next.ref) : undefined;
    if (!target) return miss(`${at.name}.${f.ok.field} is not a link to another table`);
    hops.push(f.ok);
    at = target;
  }
  const last = fieldNamed(at, parts[parts.length - 1]!);
  return isOk(last) ? ok({ hops, field: last.ok, end: at }) : last;
}

/** The states a field can take: its state machine, else its enum values; null when neither. */
export function statesOf(c: Pick<C, 'entities' | 'stateMachines'>, r: FieldRef): string[] | null {
  const f = fieldOf(c, r);
  const m = c.stateMachines.find(
    (s) => s.entity === r.entity && (s.field === r.field || s.field === f?.column),
  );
  return m?.states ?? f?.enumValues ?? null;
}

/** `field in a,b` on `e`: the field resolves and every value is one of its states. */
export function stateWhere(
  c: C,
  e: ContractEntity,
  field: string,
  values: string[],
): Got<StateWhere> {
  const f = fieldNamed(e, field);
  if (!isOk(f)) return f;
  const states = statesOf(c, f.ok);
  if (!states) return miss(`${e.name}.${f.ok.field} has no fixed states`);
  const bad = values.filter((v) => !states.includes(v));
  if (bad.length || !values.length)
    return miss(
      `${e.name}.${f.ok.field} has no state ${bad.join(', ') || '(none given)'} (states: ${states.join(', ')})`,
    );
  return ok({ field: f.ok, in: values });
}

export function operationNamed(c: C, name: string): Got<Operation> {
  const id = findName(
    c.operations.map((o) => o.id),
    name.trim(),
  );
  const o = c.operations.find((x) => x.id === id);
  return o ? ok(o) : miss(`no operation "${name.trim()}"`);
}

export function roleNamed(c: C, name: string): Got<string> {
  const r = findName(
    c.roles.map((x) => x.name),
    name.trim(),
  );
  return r ? ok(r) : miss(`no role "${name.trim()}"`);
}

/** `a,b , c` → `['a','b','c']`. */
export const csv = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
