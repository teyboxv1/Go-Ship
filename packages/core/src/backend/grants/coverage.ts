import type {
  BackendContractContent,
  Coverage,
  Grant,
  Principal,
  Requirement,
} from '@go-ship/schemas';
import { allowedFields, refKey } from './fields';

/*
 * Which grants cover a requirement (C2 checkpoint B, `op-grant`). Grants combine with OR, as
 * PostgreSQL permissive policies do: a requirement is covered when one grant alone allows the
 * caller, the table, the action and every field it writes. A role is matched by its exact name
 * only. "Anyone" grants apply to every caller, "signed-in" grants to every caller with an account.
 */

type C = Pick<BackendContractContent, 'entities' | 'stateMachines'>;

/** Does a grant for `p` apply to `caller`? */
export function appliesTo(p: Principal, caller: Principal): boolean {
  if (p.kind === 'anonymous') return true;
  if (caller.kind === 'anonymous') return false;
  if (p.kind === 'signed-in') return true;
  return caller.kind === 'role' && caller.role === p.role;
}

export function covers(c: C, g: Grant, r: Requirement): boolean {
  if (g.entity !== r.entity || g.action !== r.action || g.scope.kind === 'none') return false;
  if (!appliesTo(g.principal, r.caller)) return false;
  const allowed = allowedFields(c, g);
  return r.fields.every((f) => allowed.has(refKey(f)));
}

/** How well a requirement is covered, given each grant's status and enforceability. */
export interface GrantAxes {
  status: Grant['status'];
  enforceable: boolean;
}

const RANK: Coverage[] = [
  'confirmed-enforceable',
  'confirmed-unenforceable',
  'proposed',
  'unresolved',
  'missing',
];

export const coverageOf = (a: GrantAxes): Coverage =>
  a.status === 'confirmed'
    ? a.enforceable
      ? 'confirmed-enforceable'
      : 'confirmed-unenforceable'
    : a.status;

/** The covering grants, best first, and the best coverage among them. */
export function coverage(
  c: C,
  grants: Grant[],
  axes: Map<string, GrantAxes>,
  r: Requirement,
): { covering: string[]; coverage: Coverage } {
  const ranked = grants
    .filter((g) => covers(c, g, r))
    .map((g) => ({ id: g.id, rank: RANK.indexOf(coverageOf(axes.get(g.id)!)) }))
    .sort((a, b) => a.rank - b.rank);
  return {
    covering: ranked.map((x) => x.id),
    coverage: ranked.length ? RANK[ranked[0]!.rank]! : 'missing',
  };
}
