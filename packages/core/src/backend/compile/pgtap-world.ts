import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { tenantEntity, tenantPath } from '../access/tenant-path';
import { isAccountTable } from '../ownership';
import { ownerColumn, ownerParent, ownerRef, ownsItself, uniqueColumns } from '../resolve';
import type { RowKind } from '../security/oracle';
import { capacityCounters } from './invariants/server-columns';
import { copyRow, insert, rowId, upsert } from './pgtap-fixtures';
import { inSlice, outside } from './pgtap-slices';
import { lit, orderTables, q } from './sql';

/*
 * C2-D: the fixed cast of the generated security tests (security/oracle.ts says who may do what).
 * The holder owns one row of every table in shop 1, inside every read slice; the peer (shop 1),
 * the outsider (shop 2) and a row outside the slice are copies of it along its owner and shop
 * path. Copies are guarded: a copy that cannot be made fails its own "fixture exists" assertion,
 * so a refusal is never asserted on a row that is not there.
 */

type C = BackendContractContent;
export type CastMember = 'holder' | 'peer' | 'outsider' | 'norole';
export const CAST: Record<CastMember, string> = {
  holder: 'c2d00000-0000-4000-8000-000000000001',
  peer: 'c2d00000-0000-4000-8000-000000000002',
  outsider: 'c2d00000-0000-4000-8000-000000000003',
  norole: 'c2d00000-0000-4000-8000-000000000004',
};
const SLOT: Record<Exclude<RowKind, 'base'>, number> = { peer: 6, outsider: 7, hidden: 8 };
const DAYS: Record<Exclude<RowKind, 'base'>, number> = { peer: 30, outsider: 60, hidden: 90 };

export interface World {
  setup: string[];
  /** The id of a row of `entity` of that kind, or null when it cannot be built. */
  row(entity: string, kind: RowKind): string | null;
  /** SQL that copies the row of that kind to `id` (a row nothing links to, e.g. to delete). */
  fresh(entity: string, kind: RowKind, id: string): string | null;
  /** SQL that is true when every fixture row named in `sql` exists (null when it names none). */
  needs(sql: string): string | null;
}

const guarded = (sql: string) =>
  `do $gs$ begin ${sql}; exception when others then raise notice 'fixture not made: %', sqlerrm; end $gs$;`;

/** Base values: the state a status move starts from, then the read slice. */
function baseFixed(c: C, e: ContractEntity): Record<string, string> {
  const fixed: Record<string, string> = {};
  for (const m of c.stateMachines.filter((x) => x.entity === e.name)) {
    const col = e.fields.find((f) => f.name === m.field || f.column === m.field)?.column;
    const from = m.transitions[0]?.from;
    if (col && from) fixed[col] = lit(from);
  }
  if (e.owner.via === 'self' && !ownsItself(e) && ownerColumn(e))
    fixed[ownerColumn(e)] = lit(CAST.holder);
  // C3-C1: a shipped stock trigger takes from its counter for every fixture line (the seed runs as
  // the owner, a trusted path): room for every fixture row and probe, never a refusal by stock.
  for (const col of capacityCounters(c, e.table)) fixed[col] = '1000';
  return { ...fixed, ...inSlice(c, e) };
}

/** Changes that keep a copy apart from its source: unique text, a later time slot. */
function keepApart(e: ContractEntity, change: Record<string, string>, tag: string, days: number) {
  for (const cols of e.uniques.map((g) => uniqueColumns(e, g))) {
    if (cols.some((col) => col in change)) continue;
    const text = e.fields.find((f) => cols.includes(f.column) && f.type === 'text');
    if (text) change[text.column] = `${q(text.column)} || '-${tag}'`;
  }
  for (const x of e.exclusions)
    for (const col of [x.start, x.end]) change[col] = `${q(col)} + interval '${days} days'`;
  return change;
}

export function securityWorld(c: C): World {
  const ordered = orderTables(c.entities);
  const index = new Map(ordered.map((e, i) => [e.name, i]));
  const base = new Map(ordered.map((e, i) => [e.name, ownsItself(e) ? CAST.holder : rowId(i, 5)]));
  const tenant = tenantEntity(c);
  const variants: string[] = [];
  const memo = new Map<string, string | null>();

  const variant = (e: ContractEntity, kind: Exclude<RowKind, 'base'>): string | null => {
    const key = `${e.name}|${kind}`;
    if (memo.has(key)) return memo.get(key)!;
    memo.set(key, null);
    const id = build(e, kind);
    memo.set(key, id);
    return id;
  };

  const build = (e: ContractEntity, kind: Exclude<RowKind, 'base'>): string | null => {
    const from = base.get(e.name)!;
    const id =
      ownsItself(e) && kind !== 'hidden' ? CAST[kind] : rowId(index.get(e.name)!, SLOT[kind]);
    const change: Record<string, string> = {};
    if (kind === 'hidden') {
      const slice = Object.entries(inSlice(c, e))[0];
      const flipped = slice && outside(e, slice[0], slice[1].replace(/^'|'$/g, ''));
      if (!slice || !flipped) return null;
      change[slice[0]] = flipped;
    } else if (tenant && e.name === tenant.name) {
      if (kind === 'peer') return from;
    } else {
      const who = kind === 'peer' ? CAST.peer : CAST.outsider;
      if (e.owner.via === 'self' && ownerColumn(e) && !ownsItself(e))
        change[ownerColumn(e)] = lit(who);
      const parent = e.owner.via === 'relation' ? ownerParent(c.entities, e) : undefined;
      if (parent) {
        const pv = variant(parent, kind);
        if (!pv) return null;
        change[ownerRef(e)!.column] = lit(pv);
      }
      const path = tenantPath(c, e);
      const hop = path.kind === 'path' ? path.hops[0] : undefined;
      if (kind === 'outsider' && hop && !(hop.column in change)) {
        const to = c.entities.find((x) => x.name === hop.to);
        const hv = to && variant(to, 'outsider');
        if (!hv) return null;
        change[hop.column] = lit(hv);
      }
    }
    keepApart(e, change, kind, DAYS[kind]);
    const copy = copyRow(e, from, id, change);
    variants.push(guarded(isAccountTable(e) ? `${copy}${upsert(e)}` : copy));
    return id;
  };

  const baseRows = ordered.map((e) => {
    const row = insert(e, base.get(e.name)!, base, baseFixed(c, e));
    return `${row}${isAccountTable(e) ? upsert(e) : ''};`;
  });
  for (const e of ordered) for (const k of ['peer', 'outsider', 'hidden'] as const) variant(e, k);
  const t2 = tenant ? memo.get(`${tenant.name}|outsider`) : null;
  const roles = [...new Set(c.roles.map((r) => r.name))];
  const setup = [
    `insert into auth.users (id, email) values ${Object.entries(CAST)
      .map(([k, id]) => `(${lit(id)}, '${k}@security.test')`)
      .join(', ')} on conflict (id) do nothing;`,
    ...baseRows,
    ...variants,
    ...(roles.length
      ? [
          `insert into public.user_roles (user_id, role) values ${['holder', 'peer', 'outsider']
            .flatMap((who) => roles.map((r) => `(${lit(CAST[who as CastMember])}, ${lit(r)})`))
            .join(', ')} on conflict do nothing;`,
        ]
      : []),
    ...(tenant
      ? [
          `insert into public.tenant_members (tenant_id, user_id) values (${lit(base.get(tenant.name)!)}, ${lit(CAST.holder)}), (${lit(base.get(tenant.name)!)}, ${lit(CAST.peer)}), (${lit(base.get(tenant.name)!)}, ${lit(CAST.norole)})${t2 ? `, (${lit(t2)}, ${lit(CAST.outsider)})` : ''} on conflict do nothing;`,
        ]
      : []),
  ];
  const row = (entity: string, kind: RowKind) =>
    kind === 'base' ? (base.get(entity) ?? null) : (memo.get(`${entity}|${kind}`) ?? null);
  const fresh = (entity: string, kind: RowKind, id: string) => {
    const e = c.entities.find((x) => x.name === entity);
    const from = row(entity, kind);
    if (!e || !from || isAccountTable(e)) return null;
    return copyRow(e, from, id, keepApart(e, {}, 'fresh', 400));
  };
  const rows = ordered.flatMap((e) =>
    (['base', 'peer', 'outsider', 'hidden'] as const).flatMap((k) => {
      const id = row(e.name, k);
      return id ? [{ table: e.table, id }] : [];
    }),
  );
  const needs = (sql: string) => {
    const named = rows.filter((r) => sql.includes(r.id));
    return named.length
      ? named
          .map((r) => `exists (select 1 from public.${q(r.table)} where id = ${lit(r.id)})`)
          .join(' and ')
      : null;
  };
  return { setup, row, fresh, needs };
}
