import type { BackendContractContent, ContractEntity, FieldRef, Grant } from '@go-ship/schemas';
import { tenantEntity } from '../access/tenant-path';
import { ownerColumn, ownsItself } from '../resolve';
import { refKey } from './fields';

/*
 * `grant-path` (C2 checkpoint B): an `own` path must end at the signed-in user, and a `member`
 * path at the app's tenant table. Every hop is a link field of the table the previous hop
 * reached. A uuid column is a user only when the contract says so (the owner column of its
 * table, or the account table's id): never because of its name.
 *
 * Membership: `member` means the user is listed in `tenant_members` for the row's tenant. That
 * table has no role, so a grant can ask for an app role (its principal) but not for a role
 * inside one tenant: a `memberRole` is kept, checked to be an exact app role, and is not
 * enforceable until membership roles are stored.
 */

type C = Pick<BackendContractContent, 'entities' | 'roles'>;
const MAX_DEPTH = 3;

const entity = (c: C, name: string) => c.entities.find((x) => x.name === name);

/** Walks `path` from `start`: the entity each hop lands on, or a problem. */
function walk(
  c: C,
  start: string,
  path: FieldRef[],
): { end: ContractEntity; last: FieldRef } | { problem: string } {
  let at = entity(c, start);
  for (const [i, hop] of path.entries()) {
    if (!at) return { problem: `${start} is not a table of this app.` };
    if (hop.entity !== at.name)
      return { problem: `Link ${i + 1} (${refKey(hop)}) is not on ${at.name}.` };
    const f = at.fields.find((x) => x.name === hop.field);
    if (!f) return { problem: `${at.name} has no field ${hop.field}.` };
    if (i === path.length - 1) return { end: at, last: hop };
    if (f.type !== 'ref' || !f.ref)
      return { problem: `${refKey(hop)} is not a link to another table.` };
    at = entity(c, f.ref);
  }
  return { problem: 'The path is empty.' };
}

/** Does the user id sit at the end of `path` from `start`? Problems when it does not. */
export function ownPathProblems(c: C, start: string, path: FieldRef[], depth = 0): string[] {
  if (!path.length) return [`No path from ${start} to the user who owns the row.`];
  const w = walk(c, start, path);
  if ('problem' in w) return [w.problem];
  const f = w.end.fields.find((x) => x.name === w.last.field)!;
  if (f.type === 'ref') {
    const to = entity(c, f.ref ?? '');
    return to && ownsItself(to)
      ? []
      : [`${refKey(w.last)} links to ${f.ref}, which is not a user.`];
  }
  if (f.column === 'id') {
    if (ownsItself(w.end)) return [];
    // Owned through the row reached: its own owner path decides (order line → order → customer).
    const via = w.end.owner.via;
    if ((via === 'self' || via === 'relation') && depth < MAX_DEPTH)
      return ownPathProblems(c, w.end.name, w.end.owner.path, depth + 1);
    return [`${w.end.name} has no owner, so its id does not lead to a user.`];
  }
  if (f.type === 'uuid' && w.end.owner.via === 'self' && ownerColumn(w.end) === f.column) return [];
  return [`${refKey(w.last)} is not a column the contract says holds a user's id.`];
}

/** Does `path` from `start` end at the app's tenant table `tenant`? */
export function memberPathProblems(
  c: C,
  start: string,
  path: FieldRef[],
  tenant: string,
): string[] {
  const t = tenantEntity(c);
  if (!t) return ['This app has no single tenant table, so membership cannot be checked.'];
  if (tenant !== t.name)
    return [
      `The grant names ${tenant || 'no table'} as the tenant; the tenant table is ${t.name}.`,
    ];
  if (!path.length)
    return start === t.name ? [] : [`${start} rows need a path of links to their ${t.name}.`];
  const w = walk(c, start, path);
  if ('problem' in w) return [w.problem];
  const f = w.end.fields.find((x) => x.name === w.last.field)!;
  return f.type === 'ref' && f.ref === t.name
    ? []
    : [`${refKey(w.last)} does not link to ${t.name}.`];
}

/** Every path problem of a grant (scope `all` and `none` have no path). */
export function pathProblems(c: C, g: Grant): string[] {
  const s = g.scope;
  if (s.kind === 'all' || s.kind === 'none') return [];
  const signedOut =
    g.principal.kind === 'anonymous'
      ? ['A signed-out visitor owns no rows and belongs to no tenant.']
      : [];
  if (s.kind === 'own') return [...signedOut, ...ownPathProblems(c, g.entity, s.path)];
  const role =
    s.memberRole === undefined || c.roles.some((r) => r.name === s.memberRole)
      ? []
      : [`${s.memberRole} is not a role of this app.`];
  return [...signedOut, ...role, ...memberPathProblems(c, g.entity, s.path, s.tenant)];
}

/** A member grant that asks for a role inside the tenant: not enforceable yet (see above). */
export const membershipRoleGap = (g: Grant) =>
  g.scope.kind === 'member' && g.scope.memberRole !== undefined
    ? [
        `Membership roles are not stored (tenant_members has no role), so "${g.scope.memberRole} of the tenant" cannot be enforced yet.`,
      ]
    : [];

/** The grant reaches users through a path other than the row's own owner: someone else's rows. */
export function crossOwner(c: C, g: Grant): boolean {
  if (g.scope.kind !== 'own') return false;
  const e = entity(c, g.entity);
  return !e || g.scope.path.map(refKey).join('>') !== e.owner.path.map(refKey).join('>');
}
