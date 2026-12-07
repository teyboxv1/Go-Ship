import type {
  BackendContractContent,
  Condition,
  ContractEntity,
  Grant,
  Policy,
} from '@go-ship/schemas';
import { ANON } from '../access/needs';
import { SIGNED_IN } from '../access/roles';
import { tenantEntity, tenantPath } from '../access/tenant-path';
import { allowedFields } from './fields';
import { crossOwner } from './paths';

/*
 * One confirmed grant as policies (C2-C). Every stack reads the same policies: Supabase RLS and
 * the database functions' guards, and the TypeScript and Laravel runtimes (contract.json). So a
 * grant compiles only to what all three enforce the same way:
 * - principal: an exact app role (always checked in `user_roles`), every signed-in user
 *   (`SIGNED_IN`), or anyone (`anon` and `SIGNED_IN`, since grants combine with OR);
 * - scope: every row, the table's own owner path, or its own tenant path (verified membership in
 *   `tenant_members`). Another path, or a role inside the tenant, is not compiled;
 * - conditions: typed equality slices on every-row grants (`in` and states become one policy per
 *   value, ORed); none on owned or tenant rows, where the runtimes would not apply them;
 * - fields: the grant's columns, when it lists them.
 * Anything else is a gap: the grant is not enforceable and its operations stay held.
 */

type C = Pick<BackendContractContent, 'entities' | 'roles' | 'stateMachines'>;

/** At most this many policies from one grant's `in` and state values (ORed). */
export const MAX_SLICES = 8;

const entityOf = (c: C, g: Grant) => c.entities.find((e) => e.name === g.entity);

/** Does the member path follow the table's own tenant path, link by link? */
function tenantPathOf(c: C, e: ContractEntity, g: Grant): boolean {
  if (g.scope.kind !== 'member') return false;
  const path = tenantPath(c, e);
  if (path.kind === 'self') return !g.scope.path.length;
  if (path.kind !== 'path' || path.hops.length !== g.scope.path.length) return false;
  return path.hops.every((h, i) => {
    const hop = g.scope.kind === 'member' ? g.scope.path[i]! : null;
    const at = c.entities.find((x) => x.name === h.from);
    return (
      hop?.entity === h.from && at?.fields.find((f) => f.name === hop.field)?.column === h.column
    );
  });
}

/** Each condition as the values its column may take (one equality per policy). */
function slices(c: C, e: ContractEntity, where: Condition[]): Policy['where'][] | null {
  let out: Policy['where'][] = [[]];
  for (const cond of where) {
    if (cond.kind === 'unsupported') return null;
    const f = e.fields.find((x) => x.name === cond.field.field);
    if (!f) return null;
    const values =
      cond.kind === 'equals' ? [cond.value] : cond.kind === 'in' ? cond.values : cond.in;
    out = out.flatMap((w) => values.map((v) => [...w, { column: f.column, value: String(v) }]));
    if (out.length > MAX_SLICES) return null;
  }
  return out;
}

/** Why C2-C cannot compile this grant (empty when it can). */
export function compileGaps(c: C, g: Grant): string[] {
  const e = entityOf(c, g);
  if (!e) return [`${g.entity} is not a table of this app.`];
  const out: string[] = [];
  const p = g.principal;
  if (p.kind === 'role' && (p.role === ANON || p.role === SIGNED_IN))
    out.push(`An app role named ${p.role} cannot be told apart from Go Ship's own callers.`);
  if (g.scope.kind === 'own') {
    if (crossOwner(c, g) || (e.owner.via !== 'self' && e.owner.via !== 'relation'))
      out.push(`Go Ship enforces "own" only along ${e.name}'s owner path.`);
  }
  if (g.scope.kind === 'member') {
    if (!tenantEntity(c) || !tenantPathOf(c, e, g))
      out.push(`Go Ship enforces membership only along ${e.name}'s own path to its tenant.`);
  }
  if (g.where.length && g.scope.kind !== 'all')
    out.push('Conditions are enforced only on grants for every row (not on owned or tenant rows).');
  else if (g.where.length && !slices(c, e, g.where))
    out.push(`Its conditions give more than ${MAX_SLICES} combinations of values.`);
  return out;
}

const rolesOf = (g: Grant): string[] =>
  g.principal.kind === 'role'
    ? [g.principal.role]
    : g.principal.kind === 'signed-in'
      ? [SIGNED_IN]
      : [ANON, SIGNED_IN];

/** The policies of one grant C2-C can compile (call `compileGaps` first; [] for `none`). */
export function grantPolicies(c: C, g: Grant): Policy[] {
  const e = entityOf(c, g);
  if (!e || g.scope.kind === 'none' || compileGaps(c, g).length) return [];
  const condition: Policy['condition'] =
    g.scope.kind === 'own' ? 'own' : g.scope.kind === 'member' ? 'tenant' : 'all';
  const fields =
    g.fields.kind === 'list'
      ? e.fields.filter((f) => allowedFields(c, g).has(`${e.name}.${f.name}`)).map((f) => f.column)
      : undefined;
  return rolesOf(g).flatMap((role) =>
    (slices(c, e, g.where) ?? []).map((where): Policy => ({
      entity: e.name,
      action: g.action,
      role,
      condition,
      where,
      grant: g.id,
      ...(fields ? { fields } : {}),
    })),
  );
}
