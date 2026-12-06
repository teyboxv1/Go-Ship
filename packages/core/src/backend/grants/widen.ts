import type {
  BackendContractContent,
  Grant,
  GrantFinding,
  GrantStatus,
  Principal,
} from '@go-ship/schemas';
import { appliesTo } from './coverage';
import { allowedFields } from './fields';
import { grantFromPolicy } from './from-policies';

/*
 * `grant-widen` and `grant-overlap` (C2 checkpoint B). Grants combine with OR, so what a caller
 * may do is the union of every grant that applies to it: its role's, the signed-in users' and
 * everyone's. A wider grant makes a narrower one moot, a `none` grant denies nothing next to
 * another grant, and two grants on the same rows add up their fields. Every critical grant that
 * a person has not confirmed is flagged, and so is every widening of a critical table.
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'roles' | 'stateMachines' | 'policies' | 'compilerVersion' | 'operations'
>;

const who = (p: Principal) =>
  p.kind === 'role' ? p.role : p.kind === 'anonymous' ? 'anyone' : 'every signed-in user';
const unsliced = (g: Grant) => g.scope.kind === 'all' && !g.where.length;
const f = (
  check: GrantFinding['check'],
  status: GrantFinding['status'],
  message: string,
  subject: string,
  grants: string[],
): GrantFinding => ({ check, status, message, subject, grants });

/** Critical grants nobody confirmed, and critical widening (every row of an owned or tenant table). */
export function widenFindings(
  grants: Grant[],
  status: Map<string, GrantStatus>,
  critical: Map<string, string[]>,
): GrantFinding[] {
  const out: GrantFinding[] = [];
  for (const g of grants) {
    const why = critical.get(g.id) ?? [];
    if (!why.length || g.scope.kind === 'none') continue;
    const s = status.get(g.id)!;
    if (s === 'confirmed') continue;
    out.push(
      f(
        'grant-widen',
        s === 'unresolved' ? 'failed' : 'judgment',
        `${g.id}: ${who(g.principal)} may ${g.action} ${g.scope.kind === 'all' ? 'every' : 'some'} ${g.entity} row. Critical: ${why.join(' ')} A person must confirm it${s === 'unresolved' ? ' once it resolves' : ''}.`,
        g.id,
        [g.id],
      ),
    );
  }
  return out;
}

/** Callers to evaluate: every app role, any signed-in user, and signed-out visitors. */
const callers = (c: C): Principal[] => [
  ...c.roles.map((r): Principal => ({ kind: 'role', role: r.name })),
  { kind: 'signed-in' },
  { kind: 'anonymous' },
];

/** Overlaps per caller, table and action: moot grants, `none` that denies nothing, added fields. */
export function overlapFindings(
  c: C,
  grants: Grant[],
  critical: Map<string, string[]>,
): GrantFinding[] {
  const out = new Map<string, GrantFinding>();
  const add = (x: GrantFinding) => out.set(`${x.message}`, x);
  for (const caller of callers(c))
    for (const key of new Set(grants.map((g) => `${g.entity}|${g.action}`))) {
      const [entity, action] = key.split('|');
      const set = grants.filter(
        (g) =>
          g.entity === entity &&
          g.action === action &&
          (caller.kind === 'signed-in'
            ? g.principal.kind !== 'role'
            : appliesTo(g.principal, caller)),
      );
      if (set.length < 2) continue;
      const live = set.filter((g) => g.scope.kind !== 'none');
      for (const n of set.filter((g) => g.scope.kind === 'none' && live.length))
        add(
          f(
            'grant-overlap',
            'failed',
            `${n.id} says ${who(caller)} may not ${action} ${entity} rows, but grants combine with OR: ${live.map((g) => g.id).join(', ')} still allow it.`,
            n.id,
            [n.id, ...live.map((g) => g.id)],
          ),
        );
      const wide = live.filter(unsliced);
      for (const w of wide)
        for (const narrow of live.filter((g) => g.id !== w.id && !unsliced(g))) {
          const crit = (critical.get(w.id)?.length ?? 0) > 0;
          add(
            f(
              'grant-overlap',
              crit ? 'judgment' : 'ok',
              `For ${who(caller)}, ${w.id} (${who(w.principal)}, every ${entity} row) makes ${narrow.id} (${narrow.scope.kind}) moot: they combine with OR, so ${who(caller)} may ${action} every ${entity} row.${crit ? ' This widens a critical table.' : ''}`,
              narrow.id,
              [w.id, narrow.id],
            ),
          );
        }
      const sameRows = new Map<string, Grant[]>();
      for (const g of live) {
        const rows = JSON.stringify([g.scope, g.where]);
        sameRows.set(rows, [...(sameRows.get(rows) ?? []), g]);
      }
      for (const group of sameRows.values()) {
        const sets = new Set(group.map((g) => [...allowedFields(c, g)].sort().join(',')));
        if (sets.size < 2) continue;
        const union = [...new Set(group.flatMap((g) => [...allowedFields(c, g)]))].sort();
        add(
          f(
            'grant-overlap',
            'judgment',
            `For ${who(caller)}, ${group.map((g) => g.id).join(' and ')} cover the same ${entity} rows with different fields; together they allow ${union.join(', ') || 'no field'}.`,
            group[0]!.id,
            group.map((g) => g.id),
          ),
        );
      }
    }
  return [...out.values()];
}

/** The same meaning proposed twice (draft and containment): kept once, reported here. */
export function duplicateFindings(c: C, grants: Grant[]): GrantFinding[] {
  const kept = new Map(grants.map((g) => [g.id, g]));
  return c.policies
    .map((p) => grantFromPolicy(c, p))
    .filter((p) => kept.get(p.id) && kept.get(p.id)!.source.kind !== 'policy')
    .map((p) =>
      f(
        'grant-overlap',
        'ok',
        `${p.id} is proposed by both the ${kept.get(p.id)!.source.kind} and the containment policy ${p.source.ref}; it is kept once.`,
        p.id,
        [p.id],
      ),
    );
}
