import type { BackendContractContent, Policy } from '@go-ship/schemas';
import { ANON } from '../access/needs';
import { grantedRole, SIGNED_IN } from '../access/roles';
import { tenantPath } from '../access/tenant-path';
import { writeColumns } from '../compile/grant-columns';
import { uncheckedRefColumns } from '../compile/linked-rows';

/*
 * C2-D: who may do what to which row, decided from the contract's rules alone (no SQL), for the
 * fixed cast of every generated security test. The tests check the generated backend against it.
 *
 * Callers: the holder (every granted role, member of shop 1), a peer (same roles, same shop), an
 * outsider (same roles, shop 2), a signed-in member of shop 1 with no role, and a guest.
 * Rows: the holder's (shop 1, inside every read slice), the peer's (shop 1), the outsider's
 * (shop 2), and a row outside the read slice (an unpublished product).
 */

type C = BackendContractContent;
export type Caller = 'holder' | 'peer' | 'outsider' | 'norole' | 'guest';
export type RowKind = 'base' | 'peer' | 'outsider' | 'hidden';

const OWNER: Record<RowKind, Caller> = {
  base: 'holder',
  peer: 'peer',
  outsider: 'outsider',
  hidden: 'holder',
};
const SHOP: Record<RowKind, 1 | 2> = { base: 1, peer: 1, outsider: 2, hidden: 1 };
// The role-less user is a member of shop 1: a role check is never masked by a membership check.
const MEMBER: Partial<Record<Caller, 1 | 2>> = { holder: 1, peer: 1, outsider: 2, norole: 1 };

/** Does `p`'s principal include the caller? */
function reaches(c: C, p: Policy, caller: Caller): boolean {
  if (p.role === ANON) return caller === 'guest';
  if (caller === 'guest') return false;
  if (p.role === SIGNED_IN || !grantedRole(c, p.role)) return true;
  return caller !== 'norole';
}

/** Does `p`'s row condition hold for the row? */
function covers(p: Policy, caller: Caller, row: RowKind): boolean {
  if (p.condition === 'all') return row !== 'hidden' || !p.where.length;
  if (p.condition === 'own') return OWNER[row] === caller;
  if (p.condition === 'tenant') return MEMBER[caller] === SHOP[row];
  return false;
}

/**
 * The rows a shop path goes through (an offer's listing) are read under the caller's own
 * row-level security, as the compiled policy does: each must be readable too.
 */
function pathReadable(c: C, entity: string, caller: Caller, row: RowKind, depth: number): boolean {
  const e = c.entities.find((x) => x.name === entity);
  const path = e ? tenantPath(c, e) : { kind: 'none' as const };
  if (path.kind !== 'path' || depth > 3) return true;
  return path.hops.slice(0, -1).every((h) => admitsAt(c, h.to, 'read', caller, row, depth + 1));
}

/** A write must name linked rows the caller may read (the policy's generated link check, C2-D). */
function linksReadable(c: C, p: Policy, caller: Caller, depth: number): boolean {
  const e = c.entities.find((x) => x.name === p.entity);
  if (!e || (p.action !== 'create' && p.action !== 'update') || depth > 3) return true;
  return uncheckedRefColumns(c, e, p, writeColumns(c, e, p.action)).every((f) =>
    admitsAt(c, f.ref!, 'read', caller, 'base', depth + 1),
  );
}

function admitsAt(
  c: C,
  entity: string,
  action: Policy['action'],
  caller: Caller,
  row: RowKind,
  depth: number,
): boolean {
  return c.policies.some(
    (p) =>
      p.entity === entity &&
      p.action === action &&
      reaches(c, p, caller) &&
      covers(p, caller, row) &&
      (p.condition !== 'tenant' || pathReadable(c, entity, caller, row, depth)) &&
      linksReadable(c, p, caller, depth),
  );
}

/** May `caller` do `action` on `row` of `entity` under the contract's policies? */
export const admits = (
  c: C,
  entity: string,
  action: Policy['action'],
  caller: Caller,
  row: RowKind,
) => admitsAt(c, entity, action, caller, row, 0);
