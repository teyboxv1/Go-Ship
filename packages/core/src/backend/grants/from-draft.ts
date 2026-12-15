import type {
  ContractEntity,
  ContractRole,
  DraftPermission,
  FieldRef,
  Grant,
  GrantAction,
  GrantFields,
  GrantScope,
  Principal,
  StateMachine,
} from '@go-ship/schemas';
import { tenantEntity, tenantPath } from '../access/tenant-path';
import { conditionsFromText } from './conditions';
import { grantId, hasUnsupported } from './semantics';

/*
 * Draft permissions → grant proposals (C2 checkpoint A). Every one is `proposed`, whatever the AI
 * says about it; a part that does not resolve (role, table, action, link, field, condition) makes
 * it `unresolved` with the reason, and a line with no usable table is reported as an issue. The
 * principal comes from exact tokens or an exact role name, never from what a name suggests.
 */

interface Ctx {
  entities: ContractEntity[];
  roles: ContractRole[];
  stateMachines: StateMachine[];
}

const ACTIONS: readonly GrantAction[] = ['read', 'create', 'update', 'delete'];

const TOKENS = ['anyone', 'signed-in'];

/** An exact role name, whatever it says; a token that is also a role's name is ambiguous (null). */
function principalOf(x: Ctx, role: string): Principal | null {
  const r = role.trim();
  const isRole = x.roles.some((y) => y.name === r);
  if (TOKENS.includes(r))
    return isRole ? null : r === 'anyone' ? { kind: 'anonymous' } : { kind: 'signed-in' };
  return isRole ? { kind: 'role', role: r } : null;
}

const principalReason = (x: Ctx, role: string) =>
  TOKENS.includes(role.trim()) && x.roles.some((y) => y.name === role.trim())
    ? `"${role.trim()}" is both a role of this app and the word for ${role.trim() === 'anyone' ? 'everyone' : 'every signed-in user'}; Go Ship assumes neither.`
    : `${role} is not a role of this app (use an exact role name, signed-in or anyone).`;

const fieldOf = (e: ContractEntity, name: string) =>
  e.fields.find((f) => f.name === name || f.column === name);

/** `listing.store` from `e`: each hop is a link field of the current table. Null when a hop fails. */
function hops(x: Ctx, e: ContractEntity, via: string): { path: FieldRef[]; end: string } | null {
  const path: FieldRef[] = [];
  let at: ContractEntity | undefined = e;
  for (const name of via
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const f: ContractEntity['fields'][number] | undefined = at && fieldOf(at, name);
    if (!at || !f || f.type !== 'ref' || !f.ref) return null;
    path.push({ entity: at.name, field: f.name });
    at = x.entities.find((y) => y.name === f.ref);
  }
  return path.length && at ? { path, end: at.name } : null;
}

function scopeOf(
  x: Ctx,
  e: ContractEntity,
  p: DraftPermission,
): { scope: GrantScope; reason?: string } {
  if (p.scope === 'all' || p.scope === 'none') return { scope: { kind: p.scope } };
  if (p.scope === 'own') {
    // V1 (C5): `via` naming the table's own owner column (a user id, not a link) is its owner path.
    const own = e.owner.path.length === 1 && e.owner.path[0]!.field === p.via.trim();
    const path = p.via.trim() && !own ? hops(x, e, p.via)?.path : e.owner.path;
    return path?.length
      ? { scope: { kind: 'own', path } }
      : {
          scope: { kind: 'own', path: [] },
          reason: `"${p.via || e.name}" does not lead to the user who owns the row.`,
        };
  }
  if (p.via.trim()) {
    const h = hops(x, e, p.via);
    return h
      ? { scope: { kind: 'member', path: h.path, tenant: h.end } }
      : {
          scope: { kind: 'member', path: [], tenant: '' },
          reason: `"${p.via}" is not a chain of links from ${e.name}.`,
        };
  }
  const tenant = tenantEntity(x);
  const route = tenantPath(x, e);
  if (tenant && route.kind === 'self')
    return { scope: { kind: 'member', path: [], tenant: tenant.name } };
  if (tenant && route.kind === 'path') {
    const path = route.hops.map((h) => {
      const from = x.entities.find((y) => y.name === h.from);
      const f = from?.fields.find((y) => y.column === h.column);
      return { entity: h.from, field: f?.name ?? h.column };
    });
    return { scope: { kind: 'member', path, tenant: tenant.name } };
  }
  return {
    scope: { kind: 'member', path: [], tenant: tenant?.name ?? '' },
    reason: `${e.name} does not reach one tenant table.`,
  };
}

function fieldsOf(e: ContractEntity, text: string): { fields: GrantFields; reason?: string } {
  const names = text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!names.length) return { fields: { kind: 'all-allowed' } };
  const refs = names.map((n) => fieldOf(e, n));
  const missing = names.filter((_, i) => !refs[i]);
  return {
    fields: {
      kind: 'list',
      fields: refs.filter((f) => !!f).map((f) => ({ entity: e.name, field: f!.name })),
    },
    ...(missing.length ? { reason: `${e.name} has no field ${missing.join(', ')}.` } : {}),
  };
}

/** Grants proposed by the draft's permission lines; issues for lines Go Ship could not use at all. */
export function grantsFromDraft(
  x: Ctx,
  permissions: DraftPermission[],
): { grants: Grant[]; issues: string[] } {
  const grants = new Map<string, Grant>();
  const issues: string[] = [];
  permissions.forEach((p, i) => {
    const e = x.entities.find((y) => y.name === p.entity.trim() || y.table === p.entity.trim());
    const line = `Permission "${p.role}: ${p.actions} ${p.entity}"`;
    if (!e) return issues.push(`${line}: ${p.entity} is not a table of this app.`);
    const actions = p.actions.split(',').map((s) => s.trim());
    const bad = actions.filter((a) => !ACTIONS.includes(a as GrantAction));
    if (bad.length) issues.push(`${line}: unknown action ${bad.join(', ')}.`);
    const principal = principalOf(x, p.role);
    const scoped = scopeOf(x, e, p);
    const fields = fieldsOf(e, p.fields);
    // V1 (C5): on an entry that reads and writes, `fields` limits the writes ("read, update
    // status"); the read sees every field the role may see. A different read is a new grant the
    // owner decides — an earlier confirmation of the narrower read is never carried over.
    const writes = actions.some((a) => a === 'create' || a === 'update');
    const fieldsFor = (a: string) =>
      a === 'read' && writes ? ({ kind: 'all-allowed' } as const) : fields.fields;
    const where = conditionsFromText(e, p.where, x.stateMachines);
    for (const action of actions.filter((a): a is GrantAction =>
      ACTIONS.includes(a as GrantAction),
    )) {
      const meaning = {
        principal: principal ?? { kind: 'role' as const, role: p.role.trim() },
        entity: e.name,
        action,
        scope: scoped.scope,
        where,
        fields: fieldsFor(action),
        preconditions: [],
      };
      const reasons = [
        ...(principal ? [] : [principalReason(x, p.role)]),
        ...(scoped.reason ? [scoped.reason] : []),
        ...(fields.reason ? [fields.reason] : []),
        ...(hasUnsupported(meaning) ? [`The condition "${p.where}" could not be typed.`] : []),
      ];
      const g: Grant = {
        id: grantId(meaning),
        ...meaning,
        markedCritical: p.critical,
        source: { kind: 'draft', ref: `permissions[${i}]` },
        status: reasons.length ? 'unresolved' : 'proposed',
        unresolvedReasons: reasons,
        confirmation: null,
      };
      if (!grants.has(g.id)) grants.set(g.id, g);
    }
  });
  return { grants: [...grants.values()], issues };
}
