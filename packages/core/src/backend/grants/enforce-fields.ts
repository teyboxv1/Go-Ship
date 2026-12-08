import type { BackendContractContent, Grant, GrantAction } from '@go-ship/schemas';
import { covers } from './coverage';
import { allowedFields, forbiddenWrites } from './fields';
import { operationRequirements } from './requirements';

/*
 * `field-enforceable` (C2 checkpoint B, fix plan C2 "Field-level security"). On Supabase every
 * signed-in user is the same database role, `authenticated`, and signed-out visitors are `anon`:
 * a column grant cannot differ between app roles. So a direct table read or write can enforce a
 * grant's fields only when every grant on that table and action, for the same database role,
 * allows the same fields. Otherwise the operation must go through a function (RPC) that checks
 * the fields itself. The TypeScript and Laravel runtimes check fields per grant on the server.
 */

type C = Pick<BackendContractContent, 'entities' | 'stateMachines' | 'operations' | 'target'>;

const fieldSet = (c: C, g: Grant) => [...allowedFields(c, g)].sort().join(',');

/** Database roles a grant's principal acts as on Supabase. */
const dbRoles = (g: Grant) =>
  g.principal.kind === 'anonymous' ? ['anon', 'authenticated'] : ['authenticated'];

/** Operations whose requirements this grant covers, with the transport each one uses. */
function users(c: C, g: Grant) {
  return c.operations.filter((op) => operationRequirements(c, op).some((r) => covers(c, g, r)));
}

/** Do all grants on (entity, action) that act as one database role allow the same fields? */
function uniform(c: C, grants: Grant[], g: Grant, action: GrantAction): boolean {
  return dbRoles(g).every((role) => {
    const same = grants.filter(
      (x) =>
        x.entity === g.entity &&
        x.action === action &&
        x.scope.kind !== 'none' &&
        dbRoles(x).includes(role),
    );
    return new Set(same.map((x) => fieldSet(c, x))).size <= 1;
  });
}

export function fieldEnforcement(
  c: C,
  grants: Grant[],
  g: Grant,
): { problems: string[]; gaps: string[] } {
  const forbidden = forbiddenWrites(c, g);
  const problems = forbidden.length
    ? [`It lets the caller ${g.action} ${forbidden.join(', ')}, which only the server sets.`]
    : [];
  if (c.target !== 'supabase') return { problems, gaps: [] };
  const direct = users(c, g).filter((op) => op.transport === 'table');
  if (!direct.length || uniform(c, grants, g, g.action)) return { problems, gaps: [] };
  const ops = direct.map((op) => op.id).join(', ');
  return {
    problems: [
      ...problems,
      `${ops} ${g.action === 'read' ? 'reads' : 'writes'} ${g.entity} directly, but grants for the same database role allow different fields; a direct table ${g.action} cannot tell app roles apart. It must go through a database function.`,
    ],
    gaps: [],
  };
}
