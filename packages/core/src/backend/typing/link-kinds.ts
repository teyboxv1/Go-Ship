import type { Condition, Grant, RuleKind, RuleSpec } from '@go-ship/schemas';
import { confirmedMeaning, grantGap } from './grant-evidence';
import {
  csv,
  entityNamed,
  isOk,
  miss,
  ok,
  operationNamed,
  stateWhere,
  type C,
  type Got,
} from './refs';

/*
 * Authorization links and implementation contracts (plan §4, §10.3, §10.4).
 *   grant     `Signal read member` · `Listing read where status in live` · `Booking, Payment read own`
 *             (every table listed needs its own confirmed permission)
 *   service / job / external   `submitOrder: the order total is computed on the server` · `-: …`
 *
 * A grant link counts only through confirmed C2 grants that carry the rule's scope as typed data
 * (an own/member path, or a state condition for a slice). A table name, a policy that exists or a
 * sentence is never enough: without such a grant the rule stays unresolved and its operations
 * stay held. C3-D2: the grant must also be confirmed for its current meaning and enforced, for
 * every operation and role the rule governs (`grant-evidence.ts`).
 */

type Spec<K extends RuleSpec['kind']> = Extract<RuleSpec, { kind: K }>;

const GRANT =
  /^\s*([\w,\s]+?)\s+((?:read|create|update|delete)(?:\s*,\s*(?:read|create|update|delete))*)(?:\s+(own|member|all))?(?:\s+where\s+(\w+)\s+in\s+(.+?))?\s*$/i;

/**
 * V1: the actions a drafted permission rule names (`Tool create, update own` → create, update),
 * or null when it is not a well-formed grant line. A rule naming no `read` limits writes only.
 */
export function grantActions(line: string): string[] | null {
  const m = GRANT.exec(line);
  return m ? csv(m[2]!).map((a) => a.toLowerCase()) : null;
}

/** C3-D2: confirmed for exactly its current meaning (plan §9.3), never a stored flag alone. */
const confirmed = confirmedMeaning;

/** The grant's typed conditions keep rows to these states of the field. */
function slices(g: Grant, field: string, values: string[]) {
  const inSlice = (x: Condition) =>
    x.kind === 'state'
      ? x.field.field === field && x.in.every((v) => values.includes(v))
      : x.kind === 'equals'
        ? x.field.field === field && values.includes(String(x.value))
        : x.kind === 'in'
          ? x.field.field === field && x.values.every((v) => values.includes(String(v)))
          : false;
  return g.where.some(inSlice);
}

/** Confirmed grants on `table` that carry this scope or slice. */
function grantsOn(c: C, table: string, action: string, scope: string | undefined) {
  return (where: { field: { field: string }; in: string[] } | null) =>
    c.grants.filter(
      (g) =>
        g.entity === table &&
        g.action === action &&
        confirmed(g) &&
        (scope ? g.scope.kind === scope : g.scope.kind !== 'none') &&
        (scope === 'all' ? !!where : true) &&
        (!where || slices(g, where.field.field, where.in)),
    );
}

export function grantLink(c: C, line: string): Got<Spec<'grant'>> {
  const m = GRANT.exec(line);
  if (!m)
    return miss(
      `"${line.trim()}" is not \`Table[, Table] action[, action] [own|member|all] [where field in a,b]\``,
    );
  // Several actions (`Tool create, update own`): each needs its own confirmed permission.
  const actions = csv(m[2]!).map((a) => a.toLowerCase());
  const scope = m[3]?.toLowerCase();
  if (!scope && !m[4])
    return miss('a permission rule needs a scope (own, member) or a slice (where …)');
  const entities: string[] = [];
  const ids = new Set<string>();
  for (const name of csv(m[1]!)) {
    const e = entityNamed(c, name);
    if (!isOk(e)) return e;
    const where = m[4] ? stateWhere(c, e.ok, m[4], csv(m[5]!)) : ok(null);
    if (!isOk(where)) return where;
    for (const action of actions) {
      const found = grantsOn(c, e.ok.name, action, scope)(where.ok);
      if (!found.length)
        return miss(
          `no confirmed permission on ${e.ok.name} (${action}${scope ? ` ${scope}` : ''}${where.ok ? ` where ${where.ok.field.field} in ${where.ok.in.join(', ')}` : ''}) enforces it yet`,
        );
      // C3-D2 (plan §2.3): enforced on this stack, for every operation and role the rule governs.
      const gap = grantGap(c, e.ok.name, action, found);
      if (gap) return miss(gap);
      for (const g of found) ids.add(g.id);
    }
    entities.push(e.ok.name);
  }
  return ok({ kind: 'grant', entities, grants: [...ids].sort() });
}

export function implementation(
  c: C,
  kind: Extract<RuleKind, 'service' | 'job' | 'external'>,
  line: string,
): Got<Spec<'service' | 'job' | 'external'>> {
  const m = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(line);
  if (!m) return miss(`"${line.trim()}" is not \`operation: outcome\` (or \`-: outcome\`)`);
  if (m[1] === '-') return ok({ kind, operation: null, outcome: m[2]! });
  const op = operationNamed(c, m[1]!);
  return isOk(op) ? ok({ kind, operation: op.ok.id, outcome: m[2]! }) : op;
}
