import type { Condition, FieldRef, Grant, GrantStatus } from '@go-ship/schemas';
import { fnv } from '../migrate/ledger';

/*
 * The canonical meaning of a grant (C2 checkpoint A): who, which action, which rows, which fields,
 * under which conditions. Provenance, status and confirmation are not part of it. Its hash is the
 * grant's id and what a confirmation is bound to, so any material change needs a new confirmation.
 */

export type GrantMeaning = Pick<
  Grant,
  'principal' | 'entity' | 'action' | 'scope' | 'where' | 'fields' | 'preconditions'
>;

const ref = (r: FieldRef) => `${r.entity}.${r.field}`;
const lit = (v: string | number | boolean) => JSON.stringify(v);

function condition(c: Condition): string {
  switch (c.kind) {
    case 'equals':
      return `${ref(c.field)}=${lit(c.value)}`;
    case 'in':
      return `${ref(c.field)} in [${[...c.values].map(lit).sort().join(',')}]`;
    case 'state':
      return `${ref(c.field)} state [${[...c.in].sort().join(',')}]`;
    case 'unsupported':
      return `unsupported ${lit(c.text)}`;
  }
}

/** One line per part, order-independent where order carries no meaning. */
export function canonicalGrant(g: GrantMeaning): string {
  const p = g.principal;
  const s = g.scope;
  return [
    `principal ${p.kind === 'role' ? `role:${p.role}` : p.kind}`,
    `entity ${g.entity}`,
    `action ${g.action}`,
    s.kind === 'own'
      ? `scope own ${s.path.map(ref).join('>')}`
      : s.kind === 'member'
        ? `scope member ${s.path.map(ref).join('>')} tenant ${s.tenant} role ${s.memberRole ?? '*'}`
        : `scope ${s.kind}`,
    `where ${g.where.map(condition).sort().join(' & ')}`,
    `fields ${g.fields.kind === 'list' ? g.fields.fields.map(ref).sort().join(',') : 'all-allowed'}`,
    `preconditions ${g.preconditions.map(condition).sort().join(' & ')}`,
  ].join('\n');
}

/** 16 hex characters: the value a confirmation records. */
export function grantSemantics(g: GrantMeaning): string {
  const text = canonicalGrant(g);
  return `${fnv(text, 0x811c9dc5)}${fnv(text, 0x9747b28c)}`;
}

export const grantId = (g: GrantMeaning) => `G-${grantSemantics(g).slice(0, 8)}`;

/** A confirmation still holds only for exactly the semantics the person approved. */
export const confirmationHolds = (g: Grant): boolean =>
  g.confirmation !== null && g.confirmation.semantics === grantSemantics(g);

/**
 * The status a grant really has: an unresolved part keeps it unresolved; a stored `confirmed`
 * whose confirmation no longer matches its semantics falls back to `proposed`.
 */
export function effectiveStatus(g: Grant): GrantStatus {
  if (g.unresolvedReasons.length || hasUnsupported(g)) return 'unresolved';
  if (g.status === 'confirmed') return confirmationHolds(g) ? 'confirmed' : 'proposed';
  return g.status;
}

export const hasUnsupported = (g: GrantMeaning) =>
  [...g.where, ...g.preconditions].some((c) => c.kind === 'unsupported');
