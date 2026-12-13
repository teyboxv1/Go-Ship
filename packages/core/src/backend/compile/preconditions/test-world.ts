import type { BackendContractContent } from '@go-ship/schemas';
import { SUPABASE_DEFAULTS } from '../../test-fixtures-bypass';
import { asUser, freshDb, sqlOf, uid, type Db } from '../test-db';

/*
 * The review world of the C3-C2 database tests (tests only): an author (who is also a reviewer),
 * two other reviewers and an editor; one manuscript in review by the author.
 */

export const AUTHOR = uid(1);
export const R1 = uid(2);
export const R2 = uid(3);
export const EDITOR = uid(4);
export const M = uid(100);

export type R = Awaited<ReturnType<typeof asUser>>;
export const ok = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;
export const err = (r: R) => ('error' in r ? r.error : '');

/** decideManuscript moves to accepted or rejected (C3-D1): the target is always named. */
export const decide = (id = M, to = 'accepted') =>
  `select public.decide_manuscript('{"id": "${id}", "to": "${to}"}'::jsonb)`;
export const submit = (body: Record<string, unknown>) =>
  `select public.submit_review('${JSON.stringify({ verdict: 'accept', score: 4, comments: 'ok', ...body })}'::jsonb)`;

/** A review written by the owner (the seeding path), `verdict` by `reviewer`. */
export const review = (n: number, verdict: string, reviewer: string, ms = M) =>
  `insert into public.reviews (id, manuscript_id, reviewer_id, verdict, score) values ('${uid(200 + n)}', '${ms}', '${reviewer}', '${verdict}', 4)`;

export const WORLD = `insert into auth.users (id) values ('${AUTHOR}'), ('${R1}'), ('${R2}'), ('${EDITOR}');
  insert into public.user_roles values ('${AUTHOR}', 'Author'), ('${AUTHOR}', 'Reviewer'),
    ('${R1}', 'Reviewer'), ('${R2}', 'Reviewer'), ('${EDITOR}', 'Editor');
  insert into public.manuscripts (id, title, abstract, status, author_id)
    values ('${M}', 'T', 'A', 'in_review', '${AUTHOR}');`;

/** The migration of `c` (`mutate`: mutation tests) on a fresh database (PGlite, or Postgres). */
export async function deployed(
  c: BackendContractContent,
  extra = '',
  mutate: (sql: string) => string = (x) => x,
): Promise<Db> {
  const db = await freshDb();
  await db.exec(SUPABASE_DEFAULTS);
  await db.exec(mutate(sqlOf(c).migration));
  await db.exec(WORLD);
  if (extra) await db.exec(extra);
  return db;
}

export const statusOf = async (db: Db, id = M) =>
  (await db.query<{ status: string }>(`select status from public.manuscripts where id = '${id}'`))
    .rows[0]?.status;
