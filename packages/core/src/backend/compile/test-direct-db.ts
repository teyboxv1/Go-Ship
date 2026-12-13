import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { camel } from '../names';
import { ownerColumn } from '../resolve';
import { heldOperations } from '../validate/holds';
import { serverControlledColumns } from './invariants/server-columns';
import { activateGrants } from '../grants/activate';
import { confirming } from '../grants/test-grants';
import { compileSample } from '../test-compile';
import { SAMPLES, type Sample } from '../test-fixtures';
import { workshop } from '../test-fixtures-effects';
import { typedSample } from '../test-fixtures-typed';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { withoutHeld } from '../validate/holds';
import { compileSecurityTap } from './pgtap-security';
import { freshDb, sqlOf } from './test-db';

/* R-D test helpers: the 12 sample applications in both grant states, on a real database. */

type C = BackendContractContent;
export type Db = Awaited<ReturnType<typeof freshDb>>;

/** The security cast (pgtap-security): the holder has every role and is a member of shop 1. */
export const HOLDER = 'c2d00000-0000-4000-8000-000000000001';

export const APPS: Sample[] = [...SAMPLES, ...UNFAMILIAR, workshop];

/** A sample as generated today (grants proposed: containment) and with every grant confirmed. */
export function states(s: Sample): { state: 'proposed' | 'confirmed'; c: C }[] {
  const c = compileSample(typedSample(s));
  return [
    { state: 'proposed', c },
    {
      state: 'confirmed',
      c: activateGrants(
        confirming(
          c,
          c.grants.map((g) => g.id),
        ),
      ),
    },
  ];
}

export const appNamed = (name: string) => APPS.find((s) => s.name === name)!;

/** A database with the shipped migration (held operations left out), plus `extra` SQL. */
export async function migrated(c: C, extra = ''): Promise<Db> {
  const db = await freshDb();
  await db.exec(sqlOf(withoutHeld(c)).migration);
  if (extra) await db.exec(extra);
  return db;
}

/** The security suite's cast and fixture rows for `c` (no assertions), as SQL. */
export function castSql(c: C): string {
  const all = compileSecurityTap(c)
    .sql.replace('create extension if not exists pgtap;', '')
    .split('\n');
  const first = all.findIndex((l) => l.startsWith('select ok('));
  return all
    .slice(0, first)
    .filter((l) => !/^(begin;|rollback;|select plan)/.test(l))
    .join('\n');
}

/** The same, with the security suite's cast and fixture rows (no assertions run). */
export async function seeded(c: C, extra = ''): Promise<Db> {
  const db = await migrated(c, extra);
  await db.exec(castSql(c));
  return db;
}

/** Effective privileges (column, table-level, PUBLIC and inherited roles), per table. */
export async function effectiveRights(db: Db, role: string, privilege: 'INSERT' | 'UPDATE') {
  const r = await db.query<{ t: string; c: string }>(
    `select table_name as t, column_name as c from information_schema.columns
      where table_schema = 'public'
        and has_column_privilege('${role}', format('public.%I', table_name), column_name, '${privilege}')
      order by 1, 2`,
  );
  const out = new Map<string, string[]>();
  for (const { t, c } of r.rows) out.set(t, [...(out.get(t) ?? []), c]);
  return out;
}

/** Any INSERT/UPDATE granted to PUBLIC on a public table or column (should be none). */
export async function publicWrites(db: Db): Promise<string[]> {
  const r = await db.query<{ x: string }>(
    `select c.relname || coalesce('.' || a.attname, '') || ':' || x.privilege_type as x
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and a.attacl is not null
       cross join lateral aclexplode(coalesce(a.attacl, c.relacl)) x
      where n.nspname = 'public' and c.relkind = 'r' and x.grantee = 0
        and x.privilege_type in ('INSERT', 'UPDATE')`,
  );
  return r.rows.map((x) => x.x);
}

/** The holder's (lowest-id) row of a table. */
export async function baseRow(db: Db, table: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    `select id::text from public."${table}" order by id limit 1`,
  );
  return r.rows[0]!.id;
}

/** Run `sql` as `who` through the generated probe (rolled back): `rows:N`, `refused:…`, `error:…`. */
export async function asUser(db: Db, sql: string, who = HOLDER): Promise<string> {
  const lit = sql.replace(/'/g, "''");
  const r = await db.query<{ r: string }>(
    `select gs_test.probe('${who}'::uuid, null, '${lit}', null, null) as r`,
  );
  return r.rows[0]!.r;
}

/** Columns `role` holds `privilege` on, per table (column grants and table grants alike). */
export async function columnRights(db: Db, role: string, privilege: 'INSERT' | 'UPDATE') {
  const r = await db.query<{ t: string; c: string }>(
    `select table_name as t, column_name as c from information_schema.column_privileges
      where table_schema = 'public' and grantee = '${role}' and privilege_type = '${privilege}'
      order by 1, 2`,
  );
  const out = new Map<string, string[]>();
  for (const { t, c } of r.rows) out.set(t, [...(out.get(t) ?? []), c]);
  return out;
}

/** Tables on which `role` holds a table-level `privilege` (which would cover every column). */
export async function tableRights(db: Db, role: string, privilege: 'INSERT' | 'UPDATE') {
  const r = await db.query<{ t: string }>(
    `select table_name as t from information_schema.table_privileges
      where table_schema = 'public' and grantee = '${role}' and privilege_type = '${privilege}'`,
  );
  return r.rows.map((x) => x.t).sort();
}

/*
 * The R-D rule, stated from the contract (not from the compiler under test): the inputs of the
 * non-held operations that write a table directly, within confirmed grant fields, never an id,
 * owner, server-only or server-controlled column, and only where every role a write policy
 * admits has its own such operation for the column (one shared database role: per actor).
 */
type Act = 'create' | 'update';
const PRIV: Record<Act, 'INSERT' | 'UPDATE'> = { create: 'INSERT', update: 'UPDATE' };

function column(e: ContractEntity, key: string) {
  return e.fields.find(
    (f) => f.name === key || camel(f.column) === key || camel(f.column) === `${key}Id`,
  )?.column;
}

/** The columns `authenticated` may write on `e` directly, by the R-D rule. */
export function expectedColumns(c: C, e: ContractEntity, action: Act): string[] {
  const held = heldOperations(c);
  const direct = c.operations
    .filter((o) => o.transport === 'table' && o.effect === action && o.target.entity === e.name)
    .filter((o) => !held.has(o.id));
  const inputs = direct.flatMap((o) => o.input.map((k) => column(e, k)));
  // Per actor: every role a write policy admits needs its own direct operation for the column.
  const writers = c.policies.filter(
    (p) => p.entity === e.name && p.action === action && p.condition !== 'none',
  );
  const everyActor = (col: string) =>
    writers.every((p) =>
      direct.some((o) => o.roles.includes(p.role) && o.input.some((k) => column(e, k) === col)),
    );
  const confirmed = c.policies.filter((p) => p.entity === e.name && p.action === action && p.grant);
  const fields = confirmed.some((p) => p.fields)
    ? new Set(confirmed.flatMap((p) => p.fields ?? []))
    : null;
  const server = serverControlledColumns(c, e.table);
  const never = (col: string) =>
    col === 'id' ||
    server.has(col) ||
    !!e.fields.find((f) => f.column === col)?.serverOnly ||
    (e.owner.via === 'self' && col === ownerColumn(e));
  return [...new Set(inputs)]
    .filter((col): col is string => !!col && !never(col) && (!fields || fields.has(col)))
    .filter(everyActor)
    .sort();
}

export async function surface(db: Db, c: C) {
  const out: { table: string; action: Act; granted: string[]; expected: string[] }[] = [];
  for (const action of ['create', 'update'] as const) {
    const rights = await columnRights(db, 'authenticated', PRIV[action]);
    for (const e of c.entities)
      out.push({
        table: e.table,
        action,
        granted: [...(rights.get(e.table) ?? [])].sort(),
        expected: expectedColumns(c, e, action),
      });
  }
  return out;
}
