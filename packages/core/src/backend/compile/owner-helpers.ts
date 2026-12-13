import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { snake } from '../names';
import { ownerColumn, ownerParent } from '../resolve';
import { executeGrants } from './helpers-sql';
import { ownExpr } from './own-expr';
import { q } from './sql';

/*
 * R-B: ownership through a table the caller cannot read. A row owned through its parents (a task
 * through its project) is checked by a subquery on the parent, and in a policy that subquery runs
 * under the caller's own row-level security. When the chain's owner table has no read policy at
 * all (workshop: `projects`), the subquery never sees a row, so even the owner is refused.
 *
 * Such policies call one `security definer` helper per parent instead: it resolves the whole
 * chain from that parent to the owner as the table owner, so no intermediate table's RLS decides,
 * and answers one boolean about the caller only (`auth.uid()`, no user parameter; a missing row
 * and another user's row both give false). The helpers live in `goship_private`, a schema the
 * Supabase API does not serve; they have a fixed empty search_path, schema-qualified names, no
 * dynamic SQL, and only `authenticated` may run them. The owner table itself stays unreadable.
 * Database functions (`rpc-guards.ts`) and the TypeScript runtime keep the plain predicate.
 */

type C = BackendContractContent;

export const OWNER_SCHEMA = 'goship_private';

/** The entity a row's ownership ends at (owner column is the user), or null. */
function ownerRoot(c: C, e: ContractEntity, depth = 0): ContractEntity | null {
  if (e.owner.via === 'self') return e;
  if (e.owner.via !== 'relation' || depth > 2) return null;
  const parent = ownerParent(c.entities, e);
  return parent ? ownerRoot(c, parent, depth + 1) : null;
}

/** True when `e` is owned through a parent and the chain's owner table has no read policy. */
export function ownedThroughUnreadable(c: C, e: ContractEntity): boolean {
  if (e.owner.via !== 'relation' || !ownerColumn(e) || !ownerParent(c.entities, e)) return false;
  const root = ownerRoot(c, e);
  return !!root && !c.policies.some((p) => p.entity === root.name && p.action === 'read');
}

/** The helper that answers "does the caller own this `parent` row". */
export const ownerHelper = (parent: ContractEntity) =>
  `${OWNER_SCHEMA}.${q(`owns_${snake(parent.name)}`)}`;

/** The owner condition a policy uses: the helper where the chain is unreadable, else `ownExpr`. */
export function policyOwnExpr(c: C, e: ContractEntity, row = q(e.table)): string {
  if (!ownedThroughUnreadable(c, e)) return ownExpr(c, e, 0, row);
  return `${ownerHelper(ownerParent(c.entities, e)!)}(${row}.${q(ownerColumn(e)!)})`;
}

/** Parents whose helper an emitted own-scope policy calls, in entity order. */
function helperParents(c: C): ContractEntity[] {
  const names = new Set(
    c.policies
      .filter((p) => p.condition === 'own')
      .map((p) => c.entities.find((e) => e.name === p.entity))
      .filter((e): e is ContractEntity => !!e && ownedThroughUnreadable(c, e))
      .map((e) => ownerParent(c.entities, e)!.name),
  );
  return c.entities.filter((e) => names.has(e.name));
}

/** The schema and helpers, or nothing when no policy needs them (every other app unchanged). */
export function ownerHelpersSql(c: C): string[] {
  const parents = helperParents(c);
  if (!parents.length) return [];
  return [
    `-- R-B: ownership through tables the caller cannot read (answers about the caller only).
create schema if not exists ${OWNER_SCHEMA};
revoke all on schema ${OWNER_SCHEMA} from public, anon;
grant usage on schema ${OWNER_SCHEMA} to authenticated;`,
    ...parents.map((p) => {
      const fn = ownerHelper(p);
      return `create or replace function ${fn}(id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.${q(p.table)} x where x.id = $1 and ${ownExpr(c, p, 0, 'x')})
$$;
${executeGrants(`${fn}(uuid)`, ['authenticated'])}`;
    }),
  ];
}
