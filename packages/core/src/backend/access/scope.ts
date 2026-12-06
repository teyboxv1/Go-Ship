import type { BackendContractContent, ContractEntity, Policy } from '@go-ship/schemas';
import { isAccountTable } from '../ownership';
import { ANON, shownBy, type Need } from './needs';
import { tenantPath } from './tenant-path';

/*
 * The scope of one need, from the table's structure — never from the role (C0 task 5):
 * (a) owned rows the role adds itself (or the user's own account row) → own;
 * (b) rows that reach the tenant through a unique link chain → tenant (an OR with (a));
 * (c) catalog rows (no user owner, no personal data) that a public operation shows to visitors
 *     → read only, with the fixed slice. A missing personal-data flag is never proof that rows
 *     are public: the table must be shown by a public query, or nobody reads every row;
 * (d) anything else is unresolved: closed, and the operation is held.
 */

export type Unresolved =
  | 'others-rows'
  | 'guest-owned'
  | 'shared-write'
  | 'personal'
  | 'shared-read'
  | 'path'
  | 'table-kind'
  | 'no-table';

export type Scope =
  { ok: true; conditions: Array<Policy['condition']> } | { ok: false; reason: Unresolved };

type Entities = Pick<BackendContractContent, 'entities' | 'operations'>;

const userOwned = (e: ContractEntity) => e.owner.via === 'self' || e.owner.via === 'relation';
const personal = (e: ContractEntity) => e.fields.some((f) => f.pii);

/** Catalog rows anyone with a query may read: no user owner and no personal data. */
export const catalog = (e: ContractEntity) =>
  (e.kind === 'core' || e.kind === 'lookup') && !userOwned(e) && !personal(e);

/**
 * Tables a public query shows to signed-out visitors (its own rows and the rows they link to): the
 * only explicit statement in the contract that every row of a table may be seen by anyone (C0
 * release fix, sensitive public reads). Each one is listed in the pack as data anyone can read.
 */
export const publiclyShown = (c: Entities, e: ContractEntity) =>
  c.operations.some(
    (o) =>
      o.kind === 'query' &&
      o.exposure === 'public' &&
      o.entities.some((x) => x === e.name || shownBy(c, x).includes(e.name)),
  );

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
  // (c) Catalog reads, with the fixed slice of the role's queries, only for tables a public query
  // shows: then the app already shows those rows to signed-out visitors. Without one, "every
  // signed-in user reads every row and column" is a decision nobody made (anyone can sign up),
  // so the read is held. Rows on a tenant path are a catalog only for the public query itself.
  const tenantRows = path.kind === 'self' || path.kind === 'path';
  const shared = tenantRows ? n.op.exposure === 'public' : publiclyShown(c, e);
  if (n.action === 'read' && catalog(e) && shared) conditions.push('all');
  if (conditions.length) return { ok: true, conditions };
  if (path.kind === 'ambiguous') return { ok: false, reason: 'path' };
  if (userOwned(e)) return { ok: false, reason: signedIn ? 'others-rows' : 'guest-owned' };
  if (n.action !== 'read') return { ok: false, reason: 'shared-write' };
  return { ok: false, reason: catalog(e) ? 'shared-read' : 'personal' };
}
