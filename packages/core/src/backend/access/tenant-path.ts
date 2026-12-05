import type { ContractEntity } from '@go-ship/schemas';
import { ownerColumn } from '../resolve';

/*
 * How a row reaches its tenant (a store, a clinic group): by structure only — the tenant table is
 * the one tenant-owned rows point at, and a row reaches it through link columns. Used by the
 * policy containment (C0 task 5), the RLS path SQL and the own-server runtime contract.
 */

type Entities = Pick<{ entities: ContractEntity[] }, 'entities'>;

/** The tenant table, when tenant-owned rows all point at the same one (else undefined). */
export function tenantEntity(c: Entities): ContractEntity | undefined {
  const refs = new Set(
    c.entities
      .filter((e) => e.owner.via === 'tenant')
      .map((e) => e.fields.find((f) => f.column === ownerColumn(e))?.ref)
      .filter((r): r is string => !!r),
  );
  if (refs.size !== 1) return undefined;
  return c.entities.find((e) => e.name === [...refs][0]);
}

/** One hop: the link column on `from` that points at `to`. */
export interface Hop {
  from: string;
  column: string;
  to: string;
}

export type TenantPath =
  { kind: 'self' } | { kind: 'path'; hops: Hop[] } | { kind: 'none' | 'ambiguous' };

const MAX_HOPS = 3;

/**
 * The way a row of `e` reaches the tenant: the tenant table itself (`self`), a tenant-owned row
 * (its tenant column), or the unique shortest chain of links (Offer → Listing → Store). Two
 * shortest chains are `ambiguous`; no chain within 3 links is `none`. Never a guess.
 */
export function tenantPath(c: Entities, e: ContractEntity): TenantPath {
  const t = tenantEntity(c);
  if (!t) return { kind: 'none' };
  if (e.name === t.name) return { kind: 'self' };
  if (e.owner.via === 'tenant') {
    const col = ownerColumn(e);
    return col
      ? { kind: 'path', hops: [{ from: e.name, column: col, to: t.name }] }
      : { kind: 'none' };
  }
  let frontier: Hop[][] = [[]];
  for (let depth = 0; depth < MAX_HOPS; depth++) {
    const next: Hop[][] = [];
    for (const path of frontier) {
      const at = path.length ? path[path.length - 1]!.to : e.name;
      const row = c.entities.find((x) => x.name === at);
      for (const f of row?.fields ?? []) {
        if (f.type !== 'ref' || !f.ref || f.ref === at) continue;
        if (path.some((h) => h.from === f.ref) || f.ref === e.name) continue;
        next.push([...path, { from: at, column: f.column, to: f.ref }]);
      }
    }
    const hits = next.filter((p) => p[p.length - 1]!.to === t.name);
    if (hits.length === 1) return { kind: 'path', hops: hits[0]! };
    if (hits.length > 1) return { kind: 'ambiguous' };
    frontier = next;
  }
  return { kind: 'none' };
}
