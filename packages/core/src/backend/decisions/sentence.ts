import type { Condition, Grant, PermissionDecisionView } from '@go-ship/schemas';

/*
 * C2-E: a permission in plain English, from its typed parts only (the web app words the same
 * parts in each of its languages). It describes what a person allows; it never says the rule is
 * enforced or tested.
 */

const VERB = { read: 'see', create: 'add', update: 'change', delete: 'delete' } as const;

export const whoText = (p: Grant['principal']) =>
  p.kind === 'role'
    ? `People with the ${p.role} role`
    : p.kind === 'signed-in'
      ? 'Every signed-in user'
      : 'Anyone, even signed-out visitors';

export function conditionText(c: Condition): string {
  switch (c.kind) {
    case 'equals':
      return `${c.field.field} is ${JSON.stringify(c.value)}`;
    case 'in':
      return `${c.field.field} is one of ${c.values.map((v) => JSON.stringify(v)).join(', ')}`;
    case 'state':
      return `${c.field.field} is ${c.in.join(' or ')}`;
    case 'unsupported':
      return c.text;
  }
}

export function rowsOf(g: Grant): PermissionDecisionView['rows'] {
  const s = g.scope;
  if (s.kind === 'own') return { kind: 'own', path: s.path.map((r) => `${r.entity}.${r.field}`) };
  if (s.kind === 'member')
    return { kind: 'member', path: s.path.map((r) => `${r.entity}.${r.field}`), tenant: s.tenant };
  return { kind: s.kind, path: [] };
}

/**
 * V1: the person a one-link `own` path names (`Booking.borrowerId` → "borrower"), so a person can
 * tell a booking's borrower from its tool's owner. Null for longer paths and for the user's own row.
 */
export function personOf(path: string[]): string | null {
  const field = path.length === 1 ? path[0]!.split('.')[1] : undefined;
  if (!field || field === 'id') return null;
  return field
    .replace(/Id$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
}

function rowsText(g: Grant): string {
  const s = g.scope;
  if (s.kind === 'all') return `every ${g.entity} row`;
  const person = s.kind === 'own' ? personOf(s.path.map((r) => `${r.entity}.${r.field}`)) : null;
  if (person) return `${g.entity} rows where they are the ${person}`;
  if (s.kind === 'own') return `${g.entity} rows that belong to them`;
  if (s.kind === 'member') return `${g.entity} rows of a ${s.tenant} they belong to`;
  return `no ${g.entity} row`;
}

export function sentenceOf(g: Grant, fields: string[] | 'all'): string {
  const which =
    fields === 'all'
      ? ''
      : fields.length
        ? ` (fields: ${fields.join(', ')})`
        : ' (no field directly: the server fills them)';
  const when = g.where.length ? ` when ${g.where.map(conditionText).join(' and ')}` : '';
  return `${whoText(g.principal)} can ${VERB[g.action]} ${rowsText(g)}${which}${when}.`;
}

export function ifDeniedOf(operations: string[]): string {
  return operations.length
    ? `If you answer "nobody": ${operations.join(', ')} will not be generated (held) until you allow a permission that covers ${operations.length > 1 ? 'them' : 'it'}.`
    : 'If you answer "nobody": no operation uses it today, so nothing else changes.';
}
