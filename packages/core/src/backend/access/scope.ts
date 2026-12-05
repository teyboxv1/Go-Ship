import type { ContractEntity, Policy } from '@go-ship/schemas';
import { isAccountTable } from '../ownership';
import { ANON, type Need } from './needs';
import { tenantPath } from './tenant-path';

/*
 * The scope of one need, from the table's structure — never from the role (C0 task 5):
 * (a) owned rows the role adds itself (or the user's own account row) → own;
 * (b) rows that reach the tenant through a unique link chain → tenant (an OR with (a));
 * (c) catalog rows (no user owner, no personal data; on a tenant path only for public queries)
 *     → read only, with the fixed slice;
 * (d) anything else is unresolved: closed, and the operation is held.
 */

export type Unresolved =
  | 'others-rows'
  | 'guest-owned'
  | 'shared-write'
  | 'personal'
  | 'path'
  | 'table-kind'
  | 'no-table';

export type Scope =
  | { ok: true; conditions: Array<Policy['condition']> }
  | { ok: false; reason: Unresolved };

type Entities = { entities: ContractEntity[] };

const userOwned = (e: ContractEntity) => e.owner.via === 'self' || e.owner.via === 'relation';
const personal = (e: ContractEntity) => e.fields.some((f) => f.pii);

/** Catalog rows anyone with a query may read: no user owner and no personal data. */
export const catalog = (e: ContractEntity) =>
  (e.kind === 'core' || e.kind === 'lookup') && !userOwned(e) && !personal(e);

/** Junction rows are readable when every table they link is a catalog; never written in C0. */
function junctionScope(c: Entities, e: ContractEntity, n: Need): Scope {
  const parents = e.fields
    .filter((f) => f.type === 'ref')
    .map((f) => c.entities.find((x) => x.name === f.ref));
  if (n.action === 'read' && parents.every((p) => p && p.owner.via === 'none'))
    return { ok: true, conditions: ['all'] };
  return { ok: false, reason: n.action === 'read' ? 'others-rows' : 'shared-write' };
}

export function scopeOf(c: Entities, n: Need, creates: Set<string>): Scope {
  const e = c.entities.find((x) => x.name === n.entity);
  if (!e) return { ok: false, reason: 'no-table' };
  if (e.kind === 'junction') return junctionScope(c, e, n);
  if (e.kind !== 'core' && e.kind !== 'lookup') return { ok: false, reason: 'table-kind' };
  const conditions: Array<Policy['condition']> = [];
  const signedIn = n.role !== ANON;
  // (a) Owned rows: the role adds such rows itself, or it is the user's own account row.
  if (signedIn && userOwned(e) && (creates.has(e.name) || isAccountTable(e)))
    conditions.push('own');
  // (b) Tenant rows, through the tenant table, a tenant column or a unique link chain.
  const path = tenantPath(c, e);
  // A new tenant row (a new store) has no members yet: who may add one is a question (C2).
  const newTenant = path.kind === 'self' && n.action === 'create';
  if (signedIn && !newTenant && (path.kind === 'self' || path.kind === 'path'))
    conditions.push('tenant');
  // (c) Catalog reads, with the fixed slice of the role's queries. Rows on a tenant path (a
  // store's listings, a site's equipment) are a catalog only for a public query: the app shows
  // them to signed-out visitors anyway. A signed-in-only query reads its own tenant's rows.
  const tenantRows = path.kind === 'self' || path.kind === 'path';
  if (n.action === 'read' && catalog(e) && (!tenantRows || n.op.exposure === 'public'))
    conditions.push('all');
  if (conditions.length) return { ok: true, conditions };
  if (path.kind === 'ambiguous') return { ok: false, reason: 'path' };
  if (userOwned(e)) return { ok: false, reason: signedIn ? 'others-rows' : 'guest-owned' };
  if (n.action !== 'read') return { ok: false, reason: 'shared-write' };
  return { ok: false, reason: 'personal' };
}
