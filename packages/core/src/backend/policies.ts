import type { BackendContractContent, ContractEntity, Operation, Policy } from '@go-ship/schemas';
import { holdSentence } from './access/holds';
import { ANON, createdBy, operationNeeds } from './access/needs';
import { scopeOf } from './access/scope';

/*
 * Access containment (fix plan C0, task 5): deny by default, and every policy comes from an
 * operation that names the role, scoped by the table's structure. Role names and levels never
 * create access. A need that cannot be scoped safely emits nothing and holds its operation.
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'operations' | 'stateMachines' | 'queryPatterns'
>;

export interface Containment {
  policies: Policy[];
  /** Held operations: id → the plain sentences that explain why. */
  holds: Map<string, string[]>;
}

export function containAccess(c: C): Containment {
  const needs = operationNeeds(c);
  const policies: Policy[] = [];
  const seen = new Set<string>();
  const holds = new Map<string, string[]>();
  const creates = new Map<string, Set<string>>();
  for (const n of needs) {
    if (!creates.has(n.role)) creates.set(n.role, createdBy(needs, n.role));
    const s = scopeOf(c, n, creates.get(n.role)!);
    const e = c.entities.find((x) => x.name === n.entity);
    if (!s.ok) {
      if (n.optional) continue;
      const list = holds.get(n.op.id) ?? [];
      const line = holdSentence(n, e, s.reason);
      if (!list.includes(line)) holds.set(n.op.id, [...list, line]);
      continue;
    }
    // Junction rows are readable through their own structural policy (compile/rls.ts).
    if (!e || e.kind === 'junction') continue;
    for (const condition of s.conditions) {
      const where = condition === 'all' ? sharedSlice(c, e, n.role) : [];
      const key = `${e.name}|${n.action}|${n.role}|${condition}|${JSON.stringify(where)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      policies.push({ entity: e.name, action: n.action, role: n.role, condition, where });
    }
  }
  // A row a role adds is a row it may see again (the insert returns it): its own rows only.
  for (const p of [...policies])
    if (p.action === 'create' && p.condition === 'own') {
      const key = `${p.entity}|read|${p.role}|own|[]`;
      if (!seen.has(key)) {
        seen.add(key);
        policies.push({ ...p, action: 'read' });
      }
    }
  return { policies, holds };
}

export const derivePolicies = (c: C): Policy[] => containAccess(c).policies;

/** Queries a caller runs: listed roles, plus the signed-out caller for public queries. */
const runs = (o: Operation, role: string) =>
  o.kind === 'query' &&
  o.exposure !== 'internal' &&
  (role === ANON ? o.exposure === 'public' : o.roles.includes(role));

/** Does a row of `from` show `to` (a link to it, or a junction between them)? */
const shows = (entities: ContractEntity[], from: string, to: string) =>
  !!entities.find((x) => x.name === from)?.fields.some((f) => f.ref === to) ||
  entities.some(
    (j) =>
      j.kind === 'junction' &&
      j.fields.some((f) => f.ref === from) &&
      j.fields.some((f) => f.ref === to),
  );

/**
 * The fixed filter every query a caller runs on this table shares (`is_published = true`): then
 * drafts stay hidden from that caller in the database itself. When the caller also sees the table
 * inside other rows (a product in an order line, a listing's category) → no filter.
 */
function sharedSlice(c: C, e: ContractEntity, role: string): Policy['where'] {
  const queries = c.operations.filter((o) => runs(o, role));
  const own = queries.filter((o) => o.entities[0] === e.name);
  const inside = queries.some(
    (o) =>
      o.entities[0] !== e.name &&
      (o.entities.includes(e.name) || shows(c.entities, o.entities[0]!, e.name)),
  );
  if (!own.length || inside) return [];
  const slices = own.map((o) =>
    c.queryPatterns.filter((p) => p.by === o.id && p.entity === e.name).flatMap((p) => p.where),
  );
  const key = (w: { column: string; value: string }) => `${w.column}=${w.value}`;
  return slices[0]!.filter((w) => slices.every((x) => x.some((y) => key(y) === key(w))));
}

export { ANON };
