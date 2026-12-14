import type { BackendContractContent } from '@go-ship/schemas';
import { asUser, insert, rowId, upsert, USER_A, USER_B } from './pgtap-fixtures';
import { integrityTests } from './pgtap-integrity';
import { invariantTests } from './invariants';
import { preconditionTests } from './preconditions/pgtap';
import { compileRpcs } from './rpc';
import { hiddenRows, hiddenTests, inSlice } from './pgtap-slices';
import { ANON } from '../access/needs';
import { policyChecksRole } from '../access/roles';
import { isAccountTable } from '../ownership';
import { lit, orderTables, q } from './sql';
import { ownsItself, uniqueColumns } from '../resolve';

export { USER_A, USER_B };

type C = BackendContractContent;

/** Granted roles of the owner-read policies (only confirmed grants make an own-row role granted). */
const ownRoles = (c: C) => [
  ...new Set(
    c.policies
      .filter((p) => p.action === 'read' && p.condition === 'own' && policyChecksRole(c, p))
      .map((p) => p.role),
  ),
];

/** The fixture rows every suite starts from (user B owns every personal row). Tests reuse it. */
export function fixtureRows(c: C) {
  const ordered = orderTables(c.entities);
  // A profile row's id is the user's id (user B owns every personal row).
  const ids = new Map(ordered.map((e, i) => [e.name, ownsItself(e) ? USER_B : rowId(i)]));
  const setup = [
    `insert into auth.users (id, email) values (${lit(USER_A)}, 'a@test.local'), (${lit(USER_B)}, 'b@test.local') on conflict (id) do nothing;`,
    // A profile row already exists (created by the sign-up trigger): the fixture fills it in.
    ...ordered.map(
      (e) =>
        `${insert(e, ids.get(e.name)!, ids, inSlice(c, e))}${isAccountTable(e) ? upsert(e) : ''};`,
    ),
    ...hiddenRows(c, ordered, ids),
    // C2-C: roles a confirmed grant names on own rows are checked in user_roles; A and B hold them.
    ...ownRoles(c).map(
      (r) =>
        `insert into public.user_roles (user_id, role) values (${lit(USER_A)}, ${lit(r)}), (${lit(USER_B)}, ${lit(r)}) on conflict do nothing;`,
    ),
  ];
  return { ordered, ids, setup };
}

/**
 * pgTAP tests compiled from the contract (run with `supabase test db`). Every assertion maps to
 * a contract fact: tables and keys exist, RLS is on, unique groups refuse duplicates, money cannot
 * go negative, a user never sees another user's rows, guests see no personal rows, functions exist.
 */
export function compilePgTap(c: C, revision = 1): { sql: string; assertions: number } {
  const { ordered, ids, setup } = fixtureRows(c);
  // C3-E: the run reports its revision ([goship rN]) and the database ledger must be at it, so
  // pasted output is bound to the contract revision it came from.
  const t: string[] = [
    `select is((select max(revision) from public.goship_revisions), ${revision}, ${lit(`[goship r${revision}] the database is at contract revision ${revision}`)});`,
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
    for (const u of e.uniques.map((g) => uniqueColumns(e, g))) {
      const copy = new Map(ids);
      // A second profile row must belong to a real user (A), or its foreign key fails first.
      const dupId = ownsItself(e) ? USER_A : rowId(ordered.indexOf(e), 2);
      const dup = insert(e, dupId, copy);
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
    // User B owns every fixture row; A's own profile row (made at sign-up) is not B's.
    const count = `(select count(*) from public.${q(e.table)}${isAccountTable(e) ? ` where id <> ${lit(USER_A)}` : ''})`;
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
  for (const e of ordered.filter((x) =>
    c.policies.some(
      (p) => p.entity === x.name && p.action === 'read' && p.condition === 'all' && p.role === ANON,
    ),
  ))
    t.push(
      asUser(
        null,
        `select is((select count(*) from public.${q(e.table)}), 1::bigint, ${lit(`guests can browse ${e.table}`)});`,
      ),
    );

  t.push(...hiddenTests(c, ordered));

  // Mass assignment: the owner cannot change server-only columns (status, totals) directly.
  for (const e of ordered.filter((x) => x.owner.via === 'self')) {
    const f = e.fields.find((x) => x.serverOnly && x.column !== 'id' && !x.derived);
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

  t.push(...integrityTests(c, ordered, ids));
  // C3-B: the [INV-n] cases of typed database rules (last: they add rows of their own).
  t.push(...invariantTests(c, ordered, ids));
  // C3-C2: the [INV-n] cases of compiled preconditions (through their functions, as user A).
  t.push(...preconditionTests(c, ordered, ids));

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
