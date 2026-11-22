import type { ContractEntity, ContractRole, Operation, Policy } from '@go-ship/schemas';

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
          out.push({ entity: e.name, action, role: r.name, condition: cond });
      } else if (r.auth === 'user' && owned) {
        for (const action of ['read', 'create', 'update'] as const)
          out.push({ entity: e.name, action, role: r.name, condition: 'own' });
      } else if (shared && offered(r).has(e.name)) {
        out.push({ entity: e.name, action: 'read', role: r.name, condition: 'all' });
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
  const out = new Set(
    operations
      .filter(
        (o) =>
          o.kind === 'query' &&
          (o.exposure === 'public' ||
            (r.auth === 'user' && (!o.roles.length || o.roles.includes(r.name)))),
      )
      .flatMap((o) => o.entities),
  );
  for (const name of [...out]) {
    const e = entities.find((x) => x.name === name);
    for (const f of e?.fields ?? []) if (f.type === 'ref' && f.ref) out.add(f.ref);
    for (const j of entities.filter((x) => x.kind === 'junction'))
      if (j.fields.some((f) => f.ref === name)) for (const f of j.fields) if (f.ref) out.add(f.ref);
  }
  return out;
}
