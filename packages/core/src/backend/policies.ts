import type {
  ContractEntity,
  ContractRole,
  Operation,
  Policy,
  QueryPattern,
} from '@go-ship/schemas';

/**
 * Baseline access, deny by default: staff and admins see everything; signed-in users see their
 * own records and the public rows an operation offers them; anonymous users only rows a public
 * operation lists. A table with no owner and no such operation (or with personal data) stays
 * staff-only — never "everyone reads everything". Junction and internal tables are never public.
 */
export function derivePolicies(
  entities: ContractEntity[],
  roles: ContractRole[],
  operations: Operation[],
  patterns: QueryPattern[] = [],
): Policy[] {
  const out: Policy[] = [];
  const memo = new Map<string, Set<string>>();
  const offered = (r: ContractRole) => {
    if (!memo.has(r.name)) memo.set(r.name, offeredTables(entities, operations, r));
    return memo.get(r.name)!;
  };
  for (const e of entities.filter((x) => x.kind === 'core' || x.kind === 'lookup')) {
    // Tenant rows (a shop's listings) are a public catalog for buyers; only staff of the tenant manage them.
    const owned = e.owner.via === 'self' || e.owner.via === 'relation';
    const shared = !owned && !e.fields.some((f) => f.pii);
    for (const r of roles) {
      if (r.auth === 'admin' || r.auth === 'staff') {
        const cond = r.auth === 'staff' && e.owner.via === 'tenant' ? 'tenant' : 'all';
        for (const action of ['read', 'create', 'update', 'delete'] as const)
          out.push({ entity: e.name, action, role: r.name, condition: cond, where: [] });
      } else if (r.auth === 'user' && owned) {
        for (const action of ['read', 'create', 'update'] as const)
          out.push({ entity: e.name, action, role: r.name, condition: 'own', where: [] });
      } else if (shared && offered(r).has(e.name)) {
        out.push({
          entity: e.name,
          action: 'read',
          role: r.name,
          condition: 'all',
          where: sharedSlice(e, entities, operations, patterns, r),
        });
      }
    }
  }
  return out;
}

/**
 * Tables a role's queries show: the tables each query names, plus what those rows point at
 * (a product's category) or link to through a junction (a perfume's tags).
 */
function offeredTables(entities: ContractEntity[], operations: Operation[], r: ContractRole) {
  const out = new Set(operations.filter((o) => offers(o, r)).flatMap((o) => o.entities));
  for (const name of [...out]) {
    const e = entities.find((x) => x.name === name);
    for (const f of e?.fields ?? []) if (f.type === 'ref' && f.ref) out.add(f.ref);
    for (const j of entities.filter((x) => x.kind === 'junction'))
      if (j.fields.some((f) => f.ref === name)) for (const f of j.fields) if (f.ref) out.add(f.ref);
  }
  return out;
}

const offers = (o: Operation, r: ContractRole) =>
  o.kind === 'query' &&
  (o.exposure === 'public' || (r.auth === 'user' && (!o.roles.length || o.roles.includes(r.name))));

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
 * The fixed filter every query a role can run on this table shares (`is_published = true`):
 * then drafts stay hidden from that role in the database itself. When the role also sees the
 * table inside other rows (a product in an order line, a listing's category) → no filter.
 */
function sharedSlice(
  e: ContractEntity,
  entities: ContractEntity[],
  operations: Operation[],
  patterns: QueryPattern[],
  r: ContractRole,
): QueryPattern['where'] {
  const queries = operations.filter((o) => offers(o, r));
  const own = queries.filter((o) => o.entities[0] === e.name);
  const inside = queries.some(
    (o) =>
      o.entities[0] !== e.name &&
      (o.entities.includes(e.name) || shows(entities, o.entities[0]!, e.name)),
  );
  if (!own.length || inside) return [];
  const slices = own.map((o) =>
    patterns.filter((p) => p.by === o.id && p.entity === e.name).flatMap((p) => p.where),
  );
  const key = (w: { column: string; value: string }) => `${w.column}=${w.value}`;
  return slices[0]!.filter((w) => slices.every((x) => x.some((y) => key(y) === key(w))));
}
