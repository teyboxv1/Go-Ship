import type {
  BackendContractContent,
  Condition,
  ConditionLiteral,
  ContractField,
  Grant,
} from '@go-ship/schemas';
import { refKey } from './fields';

/*
 * `grant-condition` (C2 checkpoint B): every fixed slice and precondition is a typed comparison
 * on a field of the grant's own table, with literals of that field's type. An `unsupported`
 * condition is never satisfied. Preconditions are compiled in C3, so until then a grant that
 * has one is not enforceable (it cannot count as satisfied for a critical operation).
 */

type C = Pick<BackendContractContent, 'entities' | 'stateMachines'>;

/** Longest text literal a condition may hold (a slice value, not a document). */
export const MAX_TEXT = 200;
// Control characters (NUL and friends) cannot be stored or compared reliably.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

function literalProblem(f: ContractField, v: ConditionLiteral): string | null {
  switch (f.type) {
    case 'bool':
      return typeof v === 'boolean' ? null : 'expects true or false';
    case 'int':
    case 'money':
      return typeof v === 'number' && Number.isSafeInteger(v) ? null : 'expects a whole number';
    case 'numeric':
      return typeof v === 'number' && Number.isFinite(v) ? null : 'expects a number';
    case 'enum':
      return typeof v === 'string' && (f.enumValues ?? []).includes(v)
        ? null
        : `expects one of ${(f.enumValues ?? []).join(', ')}`;
    case 'text':
      if (typeof v !== 'string') return 'expects text';
      if (!v.length || v.length > MAX_TEXT) return `expects text of 1 to ${MAX_TEXT} characters`;
      return CONTROL.test(v) ? 'holds control characters' : null;
    default:
      return `is ${f.type}, which a fixed slice cannot compare`;
  }
}

/** Problems with one condition on `entity` (empty when it is typed and valid). */
export function conditionProblems(c: C, entity: string, cond: Condition): string[] {
  if (cond.kind === 'unsupported') return [`"${cond.text}" is not a condition Go Ship can check.`];
  const at = refKey(cond.field);
  if (cond.field.entity !== entity) return [`${at} is not a field of ${entity}.`];
  const e = c.entities.find((x) => x.name === entity);
  const f = e?.fields.find((x) => x.name === cond.field.field);
  if (!f) return [`${entity} has no field ${cond.field.field}.`];
  if (cond.kind === 'state') {
    const m = c.stateMachines.find(
      (x) => x.entity === entity && (x.field === f.name || x.field === f.column),
    );
    if (!m) return [`${at} has no state machine.`];
    const bad = cond.in.filter((s) => !m.states.includes(s));
    return bad.length ? [`${at} has no state ${bad.join(', ')}.`] : [];
  }
  const values = cond.kind === 'equals' ? [cond.value] : cond.values;
  return values
    .map((v) => literalProblem(f, v))
    .filter((p): p is string => !!p)
    .map((p) => `${at} ${p}.`);
}

/** `grant-condition` problems of a grant, and whether its conditions can be enforced. */
export function grantConditionCheck(c: C, g: Grant): { problems: string[]; gaps: string[] } {
  const problems = [...g.where, ...g.preconditions].flatMap((x) =>
    conditionProblems(c, g.entity, x),
  );
  const gaps = g.preconditions.length
    ? ['Its preconditions are compiled from C3, so it cannot be enforced yet.']
    : [];
  return { problems, gaps };
}
