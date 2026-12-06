import type {
  Condition,
  ConditionLiteral,
  ContractEntity,
  ContractField,
  Policy,
  StateMachine,
} from '@go-ship/schemas';

type QueryWhere = Policy['where'][number];

/*
 * Typed row conditions for grants (C2 checkpoint A, correction 3): a condition names a field of
 * the entity and compares it with a literal of that field's type. Nothing here produces SQL, and
 * text that does not fit (unknown field, wrong type, a value outside an enum, any operator but
 * `=`) is kept verbatim as `unsupported`, which leaves its grant unresolved.
 */

type Typed = { ok: true; value: ConditionLiteral } | { ok: false };

/** A raw value as a literal of the field's type; never coerced across types. */
export function typedValue(f: ContractField, raw: string): Typed {
  const v = raw.trim().replace(/^'(.*)'$/, '$1');
  switch (f.type) {
    case 'bool':
      return v === 'true' || v === 'false' ? { ok: true, value: v === 'true' } : { ok: false };
    case 'int':
    case 'money':
      return /^-?\d+$/.test(v) ? { ok: true, value: Number(v) } : { ok: false };
    case 'numeric':
      return /^-?\d+(\.\d+)?$/.test(v) ? { ok: true, value: Number(v) } : { ok: false };
    case 'enum':
      return f.enumValues?.includes(v) ? { ok: true, value: v } : { ok: false };
    case 'text':
      return v.length ? { ok: true, value: v } : { ok: false };
    default:
      // uuid, ref, dates, jsonb: no fixed-slice comparison is offered for them.
      return { ok: false };
  }
}

const machineOf = (machines: StateMachine[], e: ContractEntity, f: ContractField) =>
  machines.find((m) => m.entity === e.name && (m.field === f.name || m.field === f.column));

/** `field = value` (or several values) on `e`, typed; `unsupported` with the original text otherwise. */
export function fieldCondition(
  e: ContractEntity,
  f: ContractField | undefined,
  raws: string[],
  text: string,
  machines: StateMachine[] = [],
): Condition {
  if (!f || !raws.length) return { kind: 'unsupported', text };
  const field = { entity: e.name, field: f.name };
  const m = machineOf(machines, e, f);
  if (m) {
    const states = raws.map((r) => r.trim());
    return states.every((s) => m.states.includes(s))
      ? { kind: 'state', field, in: states }
      : { kind: 'unsupported', text };
  }
  const typed = raws.map((r) => typedValue(f, r));
  if (!typed.every((t): t is Extract<Typed, { ok: true }> => t.ok))
    return { kind: 'unsupported', text };
  const values = typed.map((t) => t.value);
  return values.length === 1
    ? { kind: 'equals', field, value: values[0]! }
    : { kind: 'in', field, values };
}

/** A policy's fixed slice (`column = value` pairs, C0/C1) as typed conditions. */
export const conditionsFromWhere = (
  e: ContractEntity,
  where: QueryWhere[],
  machines: StateMachine[] = [],
): Condition[] =>
  where.map((w) =>
    fieldCondition(
      e,
      e.fields.find((f) => f.column === w.column),
      [w.value],
      `${w.column} = ${w.value}`,
      machines,
    ),
  );

/**
 * A draft's `where` text: `field=value` pairs joined by ` and `; `field=a|b` for one of several
 * values. Any other shape is `unsupported`.
 */
export function conditionsFromText(
  e: ContractEntity,
  text: string,
  machines: StateMachine[] = [],
): Condition[] {
  if (!text.trim()) return [];
  return text.split(/\s+and\s+/i).map((part) => {
    const m = /^\s*(\w+)\s*=\s*([^=<>!]+?)\s*$/.exec(part);
    if (!m) return { kind: 'unsupported', text: part.trim() };
    const f = e.fields.find((x) => x.name === m[1] || x.column === m[1]);
    return fieldCondition(e, f, m[2]!.split('|'), part.trim(), machines);
  });
}
