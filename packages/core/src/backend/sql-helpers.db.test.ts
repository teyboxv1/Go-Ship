import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, uid } from './compile/test-db';
import { compileSample } from './test-compile';
import { SAMPLES } from './test-fixtures';
import { marketplaceSellers } from './test-fixtures-seller';
import { practice } from './test-fixtures-tenantless';
import { UNFAMILIAR } from './test-fixtures-unfamiliar';

/* T-SEC-4 (fix plan §6): helper and database-function invocation, on every sample and fixture. */

const ALL = [...SAMPLES, ...UNFAMILIAR, marketplaceSellers, practice];

interface Fn {
  name: string;
  oid: number;
  definer: boolean;
  config: string[] | null;
  trigger: boolean;
  args: string;
  anon: boolean;
  authed: boolean;
}

const FUNCTIONS = `
  select p.proname as name, p.oid::int as oid, p.prosecdef as definer, p.proconfig as config,
         p.prorettype = 'trigger'::regtype as trigger,
         pg_get_function_identity_arguments(p.oid) as args,
         has_function_privilege('anon', p.oid, 'execute') as anon,
         has_function_privilege('authenticated', p.oid, 'execute') as authed
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'`;

describe('T-SEC-4: generated functions', () => {
  for (const s of ALL)
    it(`${s.name}: definer functions pin an empty search_path; execute only where needed`, async () => {
      const c = compileSample(s);
      const db = await freshDb();
      // The test shims (auth.uid, pgTAP stand-ins) are not generated code.
      const shim = new Set((await db.query<Fn>(FUNCTIONS)).rows.map((f) => f.oid));
      await db.exec(sqlOf(c).migration);
      const fns = (await db.query<Fn>(FUNCTIONS)).rows.filter((f) => !shim.has(f.oid));
      expect(fns.length).toBeGreaterThan(0);
      const publicRpcs = new Set(
        c.operations.filter((o) => o.exposure === 'public').map((o) => o.id.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)),
      );
      for (const f of fns) {
        if (f.definer) expect({ f: f.name, config: f.config }).toEqual({ f: f.name, config: ['search_path=""'] });
        if (f.trigger) expect({ f: f.name, anon: f.anon, authed: f.authed }).toEqual({ f: f.name, anon: false, authed: false });
        else if (f.definer && !publicRpcs.has(f.name)) expect({ f: f.name, anon: f.anon }).toEqual({ f: f.name, anon: false });
      }
      // Helpers answer only about the caller: no user id parameter.
      const helpers = fns.filter((f) => f.name === 'has_role' || f.name === 'is_member');
      for (const h of helpers) expect(h.args).toMatch(/^(r text|t uuid)$/);
      await db.close();
    }, 60_000);

  it('helpers say no to anon, to a user without the role and to another tenant; shadow tables change nothing', async () => {
    const db = await freshDb();
    await db.exec(sqlOf(compileSample(marketplaceSellers)).migration);
    const [member, other] = [uid(1), uid(2)];
    const [storeA, storeB] = [uid(101), uid(102)];
    await db.exec(`
      insert into auth.users (id) values ('${member}'), ('${other}');
      insert into public.stores (id, name) values ('${storeA}', 'A'), ('${storeB}', 'B');
      insert into public.tenant_members (tenant_id, user_id) values ('${storeA}', '${member}');`);
    const value = async (user: string | null, sql: string) => {
      const r = await asUser(db, user, `select ${sql} as v`);
      return 'error' in r ? 'denied' : r.rows[0]!.v;
    };
    expect(await value(null, `public.has_role('Admin')`)).toBe('denied');
    expect(await value(null, `public.is_member('${storeA}')`)).toBe('denied');
    expect(await value(other, `public.has_role('Admin')`)).toBe(false);
    expect(await value(other, `public.is_member('${storeA}')`)).toBe(false);
    expect(await value(member, `public.is_member('${storeA}')`)).toBe(true);
    expect(await value(member, `public.is_member('${storeB}')`)).toBe(false);
    // An object named like a table the helper reads, created first in pg_temp, is never used.
    await db.exec(`
      create temp table user_roles (user_id uuid, role text);
      insert into pg_temp.user_roles values ('${other}', 'Admin');
      create temp table tenant_members (tenant_id uuid, user_id uuid);
      insert into pg_temp.tenant_members values ('${storeB}', '${other}');`);
    expect(await value(other, `public.has_role('Admin')`)).toBe(false);
    expect(await value(other, `public.is_member('${storeB}')`)).toBe(false);
    // Write functions refuse a signed-out caller and a user outside the store.
    const rpc = `public.create_listing('{"store": "${storeA}", "title": "x", "price": "1"}'::jsonb)`;
    expect(await value(null, rpc)).toBe('denied');
    expect(await value(other, rpc)).toBe('denied');
    await db.close();
  }, 60_000);
});
