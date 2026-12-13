import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from '../compile/test-db';
import { heldOf } from '../decisions/test-decide';
import { compileSample } from '../test-compile';
import { travel } from '../test-fixtures';
import { workshop } from '../test-fixtures-effects';
import { directory } from '../test-fixtures-visibility';
import { unverifiedRules } from './critical';

/*
 * C2 acceptance gate: the three operations that stay live from C0 while a service rule of theirs
 * is not compiled (C3 work). Each is shown on a real database not to be able to break its rule
 * or any security requirement, through its function or the table API, so the C3 deferral is safe:
 * - travel createBooking, INV-2 "Server computes total": the total is never the caller's; until
 *   the rule is written every booking is refused (fail closed).
 * - directory createPost, INV-1 "Own posts only": the function and the table give every post to
 *   its caller; no one else's post can be written, changed or read.
 * - workshop renameTask, INV-3 "Reviewed before done": renaming changes the title only; done is
 *   reachable only from review, and nothing live can put a task in review.
 * INV-2 and INV-1 stay `not_verified` in Build Check until C3 compiles them; INV-3 is not
 * C0-critical (a rename writes no money or owner column), so Build Check does not list it.
 */

type R = Awaited<ReturnType<typeof asUser>>;
const [A, B] = [uid(1), uid(2)];
const ok = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;

async function deployed(migration: string, seed: string): Promise<Db> {
  const db = await freshDb();
  await db.exec(migration);
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}');\n${seed}`);
  return db;
}

/** The operation is live, and its service rule is on it (no compiled check before C3). */
function liveWithOpenRule(
  c: ReturnType<typeof compileSample>,
  op: string,
  rule: string,
  reported: boolean,
) {
  expect(heldOf(c)).not.toContain(op);
  const v = c.invariants.find((x) => x.id === rule)!;
  expect([v.enforcement, v.location]).toEqual(['service', op]);
  // Build Check lists C0-critical ones as not verified (money or owner writes).
  expect(unverifiedRules(c).map((x) => x.id).includes(rule)).toBe(reported);
}

describe(`C2 gate: legacy live operations cannot break their uncompiled rule (${testEngine()})`, () => {
  it('travel createBooking: the caller never sets the total; bookings fail closed', async () => {
    const c = compileSample(travel);
    liveWithOpenRule(c, 'createBooking', 'INV-2', true);
    const F = uid(100);
    const db = await deployed(
      sqlOf(c).migration,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Traveler'), ('${B}', 'Traveler');
       insert into public.flights (id, origin, destination, depart_date, price, seats_left)
         values ('${F}', 'A', 'B', '2031-05-10', 50000, 3);`,
    );
    const book = (extra: string) =>
      `select public.create_booking('{"flight": "${F}", "email": "a@x.test"${extra}}'::jsonb)`;
    for (const extra of ['', ', "total": 1', ', "total": 0'])
      expect(ok(await asUser(db, A, book(extra))), extra).toBe(false);
    for (const sql of [
      `insert into public.bookings (flight_id, email, total) values ('${F}', 'a@x.test', 1)`,
      `insert into public.bookings (flight_id, email) values ('${F}', 'a@x.test')`,
      `update public.flights set seats_left = -1`,
    ])
      expect(ok(await asUser(db, A, sql)), sql).toBe(false);
    expect((await db.query(`select count(*)::int as n from public.bookings`)).rows[0]).toEqual({ n: 0 });
    // Positive control: flights stay readable to travelers and visitors.
    expect(ok(await asUser(db, A, `select * from public.flights`))).toBe(true);
    expect(ok(await asUser(db, null, `select * from public.flights`))).toBe(true);
    await db.close();
  }, 60_000);

  it('directory createPost: every post is its caller’s own', async () => {
    const c = compileSample(directory);
    liveWithOpenRule(c, 'createPost', 'INV-1', true);
    const P = uid(100);
    const db = await deployed(
      sqlOf(c).migration,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Member'), ('${B}', 'Member');
       insert into public.posts (id, body, member_id) values ('${P}', 'B''s post', '${B}');`,
    );
    const made = await asUser(
      db,
      A,
      `select public.create_post('{"body": "hi", "member_id": "${B}", "memberId": "${B}"}'::jsonb) as p`,
    );
    expect(ok(made)).toBe(true);
    expect(JSON.stringify(made)).toContain(`"member_id":"${A}"`);
    for (const sql of [
      `insert into public.posts (body, member_id) values ('forged', '${B}')`,
      `update public.posts set body = 'changed' where id = '${P}'`,
      `update public.posts set body = 'changed'`,
      `delete from public.posts where id = '${P}'`,
      `select * from public.posts where id = '${P}'`,
    ])
      expect(ok(await asUser(db, A, sql)), sql).toBe(false);
    expect(ok(await asUser(db, null, `select public.create_post('{"body": "x"}'::jsonb)`))).toBe(false);
    expect((await db.query(`select body from public.posts where id = '${P}'`)).rows[0]).toEqual({
      body: "B's post",
    });
    // Positive control: create_post above. R-D: createPost is a function, so a plain insert
    // (allowed before R-D) is refused by privilege; a member still reads its own posts.
    expect(await asUser(db, A, `insert into public.posts (body) values ('mine')`)).toEqual({
      error: 'permission denied for table posts',
    });
    expect(ok(await asUser(db, B, `select * from public.posts where id = '${P}'`))).toBe(true);
    await db.close();
  }, 60_000);

  it('workshop renameTask: a rename never moves a task, and done needs review', async () => {
    const c = compileSample(workshop);
    liveWithOpenRule(c, 'renameTask', 'INV-3', false);
    // The only way into review (submitReview) is held.
    expect(heldOf(c)).toContain('submitReview');
    const [Pa, Pb, T, Tb] = [uid(100), uid(101), uid(200), uid(201)];
    const db = await deployed(
      sqlOf(c).migration,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Member'), ('${B}', 'Member');
       insert into public.projects (id, name, member_id) values ('${Pa}', 'A', '${A}'), ('${Pb}', 'B', '${B}');
       insert into public.tasks (id, project_id, title) values ('${T}', '${Pa}', 'T'), ('${Tb}', '${Pb}', 'Tb');`,
    );
    const renamed = await asUser(
      db,
      A,
      `select public.rename_task('{"id": "${T}", "title": "New", "status": "done"}'::jsonb) as t`,
    );
    expect(ok(renamed)).toBe(true);
    expect(JSON.stringify(renamed)).toContain('"status":"todo"');
    for (const sql of [
      `update public.tasks set status = 'done' where id = '${T}'`,
      `update public.tasks set status = 'review'`,
      `select public.complete_task('{"id": "${T}"}'::jsonb)`,
      `select public.rename_task('{"id": "${Tb}", "title": "x"}'::jsonb)`,
      `update public.tasks set title = 'x' where id = '${Tb}'`,
    ])
      expect(ok(await asUser(db, A, sql)), sql).toBe(false);
    expect((await db.query(`select status from public.tasks order by id`)).rows).toEqual([
      { status: 'todo' },
      { status: 'todo' },
    ]);
    await db.close();
  }, 60_000);
});
