import type { BackendContractContent, ContractEntity, Operation, Policy } from '@go-ship/schemas';
import { SIGNED_IN } from '../access/roles';
import { tenantPath } from '../access/tenant-path';
import { ownerColumn, ownerRef } from '../resolve';
import { writeColumns } from './grant-columns';
import { inputColumns } from './rpc-parts';
import { q } from './sql';

/*
 * C2-D linked-row authorization. A write that sets a reference (`offers.listing_id`,
 * `reservations.equipment_id`) must not point at a row the caller may not see: another tenant's
 * equipment, an unpublished product, another user's private record. A reference the write's own
 * policy already checks (the first hop of its scope path: a review's visit for "own visit", a
 * listing's store for "member of the store") needs nothing more. Any other reference must be to a
 * row the caller may read; when no read rule reaches it, the operation is held (validate/links).
 */

type C = BackendContractContent;
type Action = 'create' | 'update';

/** A reference an operation writes: `column` of `entity` (main row or a line) → `target`. */
export interface LinkedRow {
  entity: string;
  column: string;
  key: string;
  target: string;
  /** The JSON key of the list the line comes from (`items`), for nested rows. */
  list: string | null;
}

/** Policies a caller with one of `roles` acts under ("every signed-in user" applies to all). */
export const actsUnder = (p: Policy, roles: string[], signedIn = true) =>
  roles.includes(p.role) || (signedIn && roles.length > 0 && p.role === SIGNED_IN);

/** The column a policy's row condition goes through first, or null (`all`, owner is the user). */
export function scopeHop(c: C, e: ContractEntity, p: Policy): string | null {
  if (p.condition === 'own') {
    // V1: a party policy checks its own column against the user (the borrower is the caller).
    if (p.party) return p.party;
    const r = ownerRef(e);
    return r?.parent ? r.column : null;
  }
  if (p.condition !== 'tenant') return null;
  if (e.owner.via === 'tenant') return ownerColumn(e) || null;
  const path = tenantPath(c, e);
  return path.kind === 'path' ? (path.hops[0]?.column ?? null) : null;
}

/** Does every policy the roles write `e` under check the row `column` points at? */
export function checkedByScope(
  c: C,
  e: ContractEntity,
  column: string,
  roles: string[],
  action: Action,
): boolean {
  const ps = c.policies.filter(
    (p) => p.entity === e.name && p.action === action && actsUnder(p, roles),
  );
  return ps.length > 0 && ps.every((p) => scopeHop(c, e, p) === column);
}

const refsOf = (c: C, e: ContractEntity, input: string[], list: string | null) =>
  inputColumns(e, { input })
    .filter((i) => i.field.type === 'ref' && c.entities.some((x) => x.name === i.field.ref))
    .map((i) => ({
      entity: e.name,
      column: i.field.column,
      key: i.key,
      target: i.field.ref!,
      list,
    }));

/** References an operation writes (main row and lines) that its write policies do not check. */
export function linkedRows(c: C, op: Operation): LinkedRow[] {
  if (op.effect !== 'create' && op.effect !== 'update') return [];
  const e = c.entities.find((x) => x.name === op.entities[0]);
  if (!e) return [];
  const main = refsOf(c, e, op.input, null).filter(
    (l) => !checkedByScope(c, e, l.column, op.roles, op.effect as Action),
  );
  const lines = op.nested.flatMap((n) => {
    const ne = c.entities.find((x) => x.name === n.entity);
    if (!ne) return [];
    return refsOf(c, ne, n.input, n.link === 'parent' ? null : n.key).filter(
      (l) => !checkedByScope(c, ne, l.column, op.roles, 'create'),
    );
  });
  return [...main, ...lines];
}

/** Reference columns a table write may set and that `p` does not check (table policies). */
export function uncheckedRefColumns(c: C, e: ContractEntity, p: Policy, writable: string[]) {
  const hop = scopeHop(c, e, p);
  return e.fields.filter(
    (f) =>
      f.type === 'ref' &&
      writable.includes(f.column) &&
      f.column !== hop &&
      c.entities.some((x) => x.name === f.ref),
  );
}

/**
 * The `WITH CHECK` part for `p`: each reference it does not check is null or names a row the
 * caller can read (the referenced table's RLS applies inside the subquery). '' when none.
 */
export function linkCheckSql(c: C, e: ContractEntity, p: Policy): string {
  if (p.action !== 'create' && p.action !== 'update') return '';
  const t = q(e.table);
  return uncheckedRefColumns(c, e, p, writeColumns(c, e, p.action))
    .map((f) => {
      const target = c.entities.find((x) => x.name === f.ref)!;
      const col = `${t}.${q(f.column)}`;
      return `(${col} is null or exists (select 1 from public.${q(target.table)} r where r.id = ${col}))`;
    })
    .join(' and ');
}

/** A policy expression with its reference checks (for `WITH CHECK`). */
export const withLinkCheck = (expr: string, links: string) =>
  !links ? expr : expr === 'true' ? `(${links})` : `(${expr} and ${links})`;
