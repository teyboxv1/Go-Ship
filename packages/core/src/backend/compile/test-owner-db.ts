import { asUser, uid, type Db } from './test-db';

/*
 * R-B test bench (workshop): two owners, a signed-in user with no role who owns nothing, and the
 * guest. Every check runs as the API role with the caller's JWT, and `failures` returns the label
 * of each check whose outcome differs from the approved access matrix (empty = matrix holds).
 * Mutation tests break the migration and expect specific labels here.
 */

export const [A, B, N] = [uid(1), uid(2), uid(3)];
const ID = {
  PA: uid(101),
  PB: uid(102),
  TA: uid(201),
  TA2: uid(202),
  TB: uid(203),
  RA: uid(301),
  RB: uid(302),
  IA: uid(401),
  IB: uid(402),
  LA: uid(501),
  LB: uid(502),
};
const MISSING = uid(999);

/** Users, roles and one chain of rows per owner (inserted as the table owner, not via the API). */
export const SEED = `
insert into auth.users (id) values ('${A}'), ('${B}'), ('${N}');
insert into public.user_roles (user_id, role) values ('${A}', 'Member'), ('${B}', 'Member');
insert into public.projects (id, name, member_id) values ('${ID.PA}', 'pa', '${A}'), ('${ID.PB}', 'pb', '${B}');
insert into public.tasks (id, project_id, title) values
  ('${ID.TA}', '${ID.PA}', 'ta'), ('${ID.TA2}', '${ID.PA}', 'ta2'), ('${ID.TB}', '${ID.PB}', 'tb');
insert into public.reviews (id, task_id, verdict) values ('${ID.RA}', '${ID.TA}', 'ok'), ('${ID.RB}', '${ID.TB}', 'ok');
insert into public.invoices (id, project_id, total) values ('${ID.IA}', '${ID.PA}', 1), ('${ID.IB}', '${ID.PB}', 1);
insert into public.invoice_lines (id, invoice_id, amount) values ('${ID.LA}', '${ID.IA}', 1), ('${ID.LB}', '${ID.IB}', 1);`;

type Who = string | null;
const WHO: Record<string, Who> = { owner: A, other: B, norole: N, guest: null };
const OWN: Record<string, Record<string, string[]>> = {
  tasks: { owner: [ID.TA, ID.TA2], other: [ID.TB] },
  reviews: { owner: [ID.RA], other: [ID.RB] },
  invoices: { owner: [ID.IA], other: [ID.IB] },
  invoice_lines: { owner: [ID.LA], other: [ID.LB] },
  projects: {},
};

type Out = Awaited<ReturnType<typeof asUser>>;
const count = (r: Out) => ('error' in r ? `error` : `rows:${r.count}`);
const refused = (r: Out) => 'error' in r;
const value = (r: Out) => ('error' in r ? 'error' : String(Object.values(r.rows[0] ?? {})[0]));

/** Reads: each caller sees exactly its own rows; projects stays empty for everybody. */
async function reads(db: Db, bad: (l: string) => void) {
  for (const [table, own] of Object.entries(OWN))
    for (const [name, who] of Object.entries(WHO)) {
      const r = await asUser(db, who, `select id::text as id from public.${table} order by id`);
      const got = 'error' in r ? ['error'] : r.rows.map((x) => String(x.id)).sort();
      if (got.join() !== (own[name] ?? []).sort().join()) bad(`read:${table}:${name}`);
    }
}

/** Writes: the owner's declared writes work; everything else is refused or matches no row. */
async function writes(db: Db, bad: (l: string) => void) {
  const t = (who: Who, sql: string) => asUser(db, who, sql);
  const ins = (p: string) => `insert into public.tasks (project_id, title) values ('${p}', 'n')`;
  const expectRows = async (l: string, who: Who, sql: string, n: number) =>
    count(await t(who, sql)) !== `rows:${n}` && bad(l);
  const expectRefused = async (l: string, who: Who, sql: string) =>
    !refused(await t(who, sql)) && bad(l);
  await expectRows('write:owner-create', A, ins(ID.PA), 1);
  await expectRows(
    'write:owner-frob',
    A,
    `update public.tasks set title = 'x' where id = '${ID.TA}'`,
    1,
  );
  await expectRows('write:owner-delete', A, `delete from public.tasks where id = '${ID.TA2}'`, 1);
  await expectRefused('write:owner-create-other', A, ins(ID.PB));
  await expectRows(
    'write:other-frob',
    B,
    `update public.tasks set title = 'x' where id = '${ID.TA}'`,
    0,
  );
  await expectRows('write:other-delete', B, `delete from public.tasks where id = '${ID.TA2}'`, 0);
  await expectRefused('write:norole-create', N, ins(ID.PA));
  await expectRefused('write:guest-create', null, ins(ID.PA));
  await expectRefused(
    'write:status',
    A,
    `update public.tasks set status = 'done' where id = '${ID.TA}'`,
  );
  await expectRefused(
    'write:project_id',
    A,
    `update public.tasks set project_id = '${ID.PB}' where id = '${ID.TA}'`,
  );
  await expectRefused(
    'write:review',
    A,
    `insert into public.reviews (task_id, verdict) values ('${ID.TA}', 'x')`,
  );
  await expectRefused(
    'write:invoice',
    A,
    `insert into public.invoices (project_id, total) values ('${ID.PA}', 1)`,
  );
  await expectRefused(
    'write:line-other',
    A,
    `insert into public.invoice_lines (invoice_id, amount) values ('${ID.IB}', 1)`,
  );
  await expectRefused('write:projects', A, `update public.projects set name = 'x'`);
}

/** Direct calls: a boolean about the caller only; the guest cannot reach the schema. */
async function helperCalls(db: Db, bad: (l: string) => void) {
  const call = async (who: Who, fn: string, id: string) =>
    value(await asUser(db, who, `select goship_private.${fn}('${id}') as v`));
  const cases: Array<[string, Who, string, string, string]> = [
    ['call:owner-project', A, 'owns_project', ID.PA, 'true'],
    ['call:other-project', B, 'owns_project', ID.PA, 'false'],
    ['call:missing-project', A, 'owns_project', MISSING, 'false'],
    ['call:owner-task', A, 'owns_task', ID.TA, 'true'],
    ['call:other-task', B, 'owns_task', ID.TA, 'false'],
    ['call:owner-invoice', A, 'owns_invoice', ID.IA, 'true'],
    ['call:other-invoice', B, 'owns_invoice', ID.IA, 'false'],
    ['call:guest', null, 'owns_project', ID.PA, 'error'],
  ];
  for (const [l, who, fn, id, want] of cases) if ((await call(who, fn, id)) !== want) bad(l);
}

/** Catalog: definer, empty search_path, stable, one `id uuid`, executable by authenticated only. */
async function catalog(db: Db, bad: (l: string) => void) {
  const fns = await db.query<{ f: string; ok: boolean }>(
    `select p.proname || '(' || pg_get_function_arguments(p.oid) || ')' as f,
            p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']
            and pg_get_function_arguments(p.oid) = 'id uuid'
            and not has_function_privilege('anon', p.oid, 'execute')
            and has_function_privilege('authenticated', p.oid, 'execute')
            and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0) as ok
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'goship_private' order by 1`,
  );
  const names = fns.rows.map((r) => r.f).join(' ');
  if (names !== 'owns_invoice(id uuid) owns_project(id uuid) owns_task(id uuid)')
    bad('catalog:helpers');
  if (fns.rows.some((r) => !r.ok)) bad('catalog:definer');
  const exposed = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname <> 'goship_private' and p.proname like 'owns\\_%'`,
  );
  if (Number(exposed.rows[0]!.n) !== 0) bad('catalog:exposed');
  const present = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_namespace where nspname = 'goship_private'`,
  );
  if (!Number(present.rows[0]!.n)) return; // no helpers at all: already `catalog:helpers`
  const schema = await db.query<{ ok: boolean }>(
    `select not has_schema_privilege('anon', 'goship_private', 'usage')
        and not has_schema_privilege('authenticated', 'goship_private', 'create')
        and not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                         where n.nspname = 'goship_private') as ok`,
  );
  if (!schema.rows[0]!.ok) bad('catalog:schema');
}

/** Every check that disagrees with the approved R-B access matrix. */
export async function failures(db: Db): Promise<string[]> {
  const out: string[] = [];
  const bad = (l: string) => out.push(l);
  await reads(db, bad);
  await writes(db, bad);
  await helperCalls(db, bad);
  await catalog(db, bad);
  return out;
}
