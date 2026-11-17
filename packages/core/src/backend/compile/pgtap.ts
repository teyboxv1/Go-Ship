import type { BackendContractContent, ContractEntity, ContractField } from '@go-ship/schemas';
import { compileRpcs } from './rpc';
import { enumType, lit, orderTables, q } from './sql';

type C = BackendContractContent;

export const USER_A = '00000000-0000-4000-8000-00000000000a';
export const USER_B = '00000000-0000-4000-8000-00000000000b';
const rowId = (i: number, n = 1) =>
  `00000000-0000-4000-${(8000 + n).toString(16)}-${(i + 1).toString(16).padStart(12, '0')}`;

/** A valid value for a column; links point at the parent's fixture row. */
function value(c: C, e: ContractEntity, f: ContractField, ids: Map<string, string>): string {
  switch (f.type) {
    case 'ref':
      return lit(ids.get(f.ref ?? '') ?? USER_B);
    case 'uuid':
      return lit(USER_B);
    case 'int':
    case 'numeric':
      return '1';
    case 'money':
      return '1000';
    case 'bool':
      return 'false';
    case 'date':
      return `'2026-06-01'`;
    case 'timestamptz':
      return `'2026-06-01T10:00:00Z'`;
    case 'enum':
      return `${lit(f.enumValues?.[0] ?? '')}::public.${enumType(e, f)}`;
    case 'jsonb':
      return `'[]'::jsonb`;
    default:
      return lit(`${e.name} ${f.name}`);
  }
}

function insert(c: C, e: ContractEntity, id: string, ids: Map<string, string>) {
  const fields = e.fields.filter((f) => f.column !== 'id');
  const cols = ['id', ...fields.map((f) => f.column)].map(q).join(', ');
  const vals = [lit(id), ...fields.map((f) => value(c, e, f, ids))].join(', ');
  return `insert into public.${q(e.table)} (${cols}) values (${vals})`;
}

const asUser = (user: string | null, sql: string) =>
  user
    ? `set local role authenticated;\nselect set_config('request.jwt.claim.sub', ${lit(user)}, true);\n${sql}\nreset role;`
    : `set local role anon;\nselect set_config('request.jwt.claim.sub', '', true);\n${sql}\nreset role;`;

/**
 * pgTAP tests compiled from the contract (run with `supabase test db`). Every assertion maps to
 * a contract fact: tables and keys exist, RLS is on, unique groups refuse duplicates, money cannot
 * go negative, a user never sees another user's rows, guests see no personal rows, functions exist.
 */
export function compilePgTap(c: C): { sql: string; assertions: number } {
  const ordered = orderTables(c.entities);
  // A profile row's id is the user's id (user B owns every personal row).
  const ids = new Map(
    ordered.map((e, i) => [e.name, e.owner.path === `${e.table}.id` ? USER_B : rowId(i)]),
  );
  const t: string[] = [];
  const setup = [
    `insert into auth.users (id, email) values (${lit(USER_A)}, 'a@test.local'), (${lit(USER_B)}, 'b@test.local') on conflict (id) do nothing;`,
    ...ordered.map((e) => `${insert(c, e, ids.get(e.name)!, ids)};`),
  ];

  for (const e of ordered) {
    t.push(`select has_table('public', ${lit(e.table)}, ${lit(`table ${e.table} exists`)});`);
    t.push(
      `select col_is_pk('public', ${lit(e.table)}, 'id', ${lit(`${e.table}.id is the primary key`)});`,
    );
    t.push(
      `select ok((select relrowsecurity from pg_class where oid = 'public.${e.table}'::regclass), ${lit(`row-level security is on for ${e.table}`)});`,
    );
  }

  for (const e of ordered)
    for (const u of e.uniques) {
      const copy = new Map(ids);
      // A second profile row must belong to a real user (A), or its foreign key fails first.
      const dupId = e.owner.path === `${e.table}.id` ? USER_A : rowId(ordered.indexOf(e), 2);
      const dup = insert(c, e, dupId, copy);
      t.push(
        `select throws_ok(${lit(dup)}, '23505', null, ${lit(`${e.table}: (${u.join(', ')}) cannot be taken twice`)});`,
      );
    }

  for (const e of ordered)
    for (const f of e.fields.filter((x) => x.type === 'money'))
      t.push(
        `select throws_ok(${lit(`update public.${q(e.table)} set ${q(f.column)} = -1 where id = '${ids.get(e.name)}'`)}, '23514', null, ${lit(`${e.table}.${f.column} cannot be negative`)});`,
      );

  for (const e of ordered.filter((x) => x.owner.via === 'self' || x.owner.via === 'relation')) {
    const count = `(select count(*) from public.${q(e.table)})`;
    const ownRead = c.policies.some(
      (p) => p.entity === e.name && p.action === 'read' && p.condition === 'own',
    );
    t.push(
      asUser(
        USER_A,
        `select is(${count}, 0::bigint, ${lit(`a user cannot see another user's ${e.table}`)});`,
      ),
    );
    if (ownRead)
      t.push(
        asUser(
          USER_B,
          `select is(${count}, 1::bigint, ${lit(`the owner sees their own ${e.table}`)});`,
        ),
      );
    t.push(
      asUser(null, `select is(${count}, 0::bigint, ${lit(`guests cannot read ${e.table}`)});`),
    );
  }

  // The public catalog (what browse/search operations show) is readable when signed out.
  const anon = new Set(c.roles.filter((r) => r.auth === 'anonymous').map((r) => r.name));
  for (const e of ordered.filter((x) =>
    c.policies.some(
      (p) =>
        p.entity === x.name && p.action === 'read' && p.condition === 'all' && anon.has(p.role),
    ),
  ))
    t.push(
      asUser(
        null,
        `select is((select count(*) from public.${q(e.table)}), 1::bigint, ${lit(`guests can browse ${e.table}`)});`,
      ),
    );

  // Mass assignment: the owner cannot change server-only columns (status, totals) directly.
  for (const e of ordered.filter((x) => x.owner.via === 'self')) {
    const f = e.fields.find((x) => x.serverOnly && x.column !== 'id');
    if (!f) continue;
    const upd = `update public.${q(e.table)} set ${q(f.column)} = ${q(f.column)} where id = '${ids.get(e.name)}'`;
    t.push(
      asUser(
        USER_B,
        `select throws_ok(${lit(upd)}, '42501', null, ${lit(`${e.table}.${f.column} can only change through a database function`)});`,
      ),
    );
  }

  for (const r of compileRpcs(c))
    t.push(
      `select has_function('public', ${lit(r.name)}, array['jsonb', 'text'], ${lit(`function ${r.name} exists`)});`,
    );

  const assertions = t.length;
  const sql = [
    '-- Backend Contract tests (compiled by Go Ship). Run: supabase test db',
    'begin;',
    'create extension if not exists pgtap;',
    `select plan(${assertions});`,
    '',
    '-- Fixture rows: user B owns every personal row.',
    ...setup,
    '',
    ...t,
    '',
    'select * from finish();',
    'rollback;',
  ].join('\n');
  return { sql, assertions };
}
