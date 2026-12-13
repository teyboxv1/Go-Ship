import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it, vi } from 'vitest';

// The compiler before the C2 remediation: no operation was held for an unenforced business rule.
const compiler = vi.hoisted(() => ({ beforeRemediation: false }));
vi.mock('./unenforced', async (load) => {
  const real = await load<typeof import('./unenforced')>();
  return {
    ...real,
    unenforcedFor: (...a: Parameters<typeof real.unenforcedFor>) =>
      compiler.beforeRemediation ? [] : real.unenforcedFor(...a),
    widerThanVisibility: (...a: Parameters<typeof real.widerThanVisibility>) =>
      compiler.beforeRemediation ? [] : real.widerThanVisibility(...a),
  };
});

import { compileBackendFiles } from '../compile';
import { asUser, freshDb, uid, type Db } from '../compile/test-db';
import { chainOf, decide, heldOf, type Choice } from '../decisions/test-decide';
import { decisionViews } from '../decisions/view';
import type { Sample } from '../test-fixture-helpers';
import { compileSample } from '../test-compile';
import { huddle, review } from '../test-fixtures-unfamiliar';
import { workflow } from '../test-fixtures-workflows';
import { securityUpdateOf, upgradeContract } from '../upgrade';

/*
 * C2 remediation, existing apps (vulnerable before, protected after, on a real database: PGlite
 * locally, Postgres 16 in CI). An app whose permissions were all confirmed before the remediation
 * was generated with its unenforced-rule operations live (decideManuscript, moveDocument,
 * saveVersion, listSignals). Upgrading its stored contract (no AI call) makes a new revision with a
 * flagged security update that holds them; that revision's migrations, applied to the same
 * database, remove every path to them and keep every row. Nothing is applied automatically.
 */

type C = BackendContractContent;
type R = Awaited<ReturnType<typeof asUser>>;
const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
const [A, B, C2, D] = [uid(1), uid(2), uid(3), uid(4)];

const ok = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;
const migrations = (files: { path: string; content: string }[]) =>
  files
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));

/** Revision 1 as the earlier compiler stored it (every permission confirmed), and its upgrade. */
function revisions(s: Sample) {
  compiler.beforeRemediation = true;
  try {
    const base = compileSample(s);
    const ids = decisionViews(base)
      .filter((d) => !d.unsupportedReasons.length)
      .map((d) => [d.grant, YES] as [string, Choice]);
    const chain = decide(chainOf(base), ...ids);
    const r1: C = chain.latest;
    compiler.beforeRemediation = false;
    const { content: r2, securityUpdate } = upgradeContract(r1, 1, undefined, chain.stored);
    return { r1, r2, securityUpdate };
  } finally {
    compiler.beforeRemediation = false;
  }
}

async function deployed(r1: C, seed: string): Promise<Db> {
  const db = await freshDb();
  for (const f of migrations(compileBackendFiles(r1, 1))) await db.exec(f.content);
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}'), ('${C2}'), ('${D}');\n${seed}`);
  return db;
}

const upgrade = async (db: Db, r1: C, r2: C) => {
  for (const f of migrations(compileBackendFiles(r2, 2, [{ revision: 1, contract: r1, held: [] }])))
    await db.exec(f.content);
};

/** The upgrade is a new revision with a flagged security update naming each held operation. */
function flagged(r1: C, r2: C, update: ReturnType<typeof revisions>['securityUpdate'], ops: string[]) {
  for (const op of ops) {
    expect(heldOf(r1), `before: ${op}`).not.toContain(op);
    expect(heldOf(r2), `after: ${op}`).toContain(op);
    expect(
      r2.validation.some((f) => f.code === 'critical-rule-unenforced' && f.subject === op),
      op,
    ).toBe(true);
  }
  expect(update?.fromRevision).toBe(1);
  const lines = securityUpdateOf(r2)!.changes.join('\n');
  for (const op of ops) expect(lines, op).toContain(op);
}

const count = async (db: Db, table: string) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0]!.n);

describe(`C2 remediation: existing apps get a security revision that removes unsafe paths`, () => {
  it('review: decideManuscript (two accepting reviews, R2)', async () => {
    const { r1, r2, securityUpdate } = revisions(review);
    flagged(r1, r2, securityUpdate, ['decideManuscript']);
    const [M, M2] = [uid(100), uid(101)];
    const db = await deployed(
      r1,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Author'), ('${B}', 'Editor'), ('${C2}', 'Reviewer');
       insert into public.manuscripts (id, title, abstract, status, author_id)
         values ('${M}', 'T', 'A', 'in_review', '${A}'), ('${M2}', 'T2', 'A2', 'in_review', '${A}');`,
    );
    // Vulnerable before: an editor accepts a manuscript with no review at all (the rule is a
    // comment in decide_manuscript, not a check).
    expect((await db.query(`select 1 from pg_proc where proname = 'decide_manuscript'`)).rows).toHaveLength(1);
    // (Each attempt runs in a transaction that is rolled back: the answer shows what it did.)
    const accepted = await asUser(db, B, `select public.decide_manuscript('{"id": "${M}", "to": "accepted"}'::jsonb) as m`);
    expect(ok(accepted)).toBe(true);
    expect(JSON.stringify(accepted)).toContain('"status":"accepted"');

    await upgrade(db, r1, r2);
    expect((await db.query(`select 1 from pg_proc where proname = 'decide_manuscript'`)).rows).toHaveLength(0);
    for (const who of [A, B, C2, D, null]) {
      expect(
        ok(await asUser(db, who, `update public.manuscripts set status = 'accepted' where id = '${M2}'`)),
      ).toBe(false);
      expect(
        ok(await asUser(db, who, `select public.decide_manuscript('{"id": "${M2}", "to": "accepted"}'::jsonb)`)),
      ).toBe(false);
    }
    // Every row is kept (the earlier acceptance is history, not undone by a migration).
    expect(await count(db, 'manuscripts')).toBe(2);
    expect(
      (await db.query(`select status from public.manuscripts where id = '${M2}'`)).rows[0],
    ).toEqual({ status: 'in_review' });
    // Positive control: the author still reads and submits manuscripts.
    expect(ok(await asUser(db, A, `select * from public.manuscripts where id = '${M2}'`))).toBe(true);
    expect(
      ok(await asUser(db, A, `insert into public.manuscripts (title, abstract) values ('N', 'x')`)),
    ).toBe(true);
    await db.close();
  }, 120_000);

  it('workflow: moveDocument (approved transition, R3) and saveVersion (immutable, R1)', async () => {
    const { r1, r2, securityUpdate } = revisions(workflow);
    flagged(r1, r2, securityUpdate, ['moveDocument', 'saveVersion']);
    const [W, Doc, V] = [uid(100), uid(200), uid(300)];
    const db = await deployed(
      r1,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Editor'), ('${B}', 'Approver'), ('${C2}', 'Admin');
       insert into public.workflows (id, name) values ('${W}', 'W');
       insert into public.documents (id, title, workflow_id, state, editor_id) values ('${Doc}', 'D', '${W}', 'draft', '${A}');
       insert into public.document_versions (id, document_id, body, number) values ('${V}', '${Doc}', 'v1', 1);`,
    );
    // Vulnerable before: a saved version is rewritten (an update with no filter needs no read
    // policy), and a document jumps to any state without its approval.
    const rewrite = `update public.document_versions set body = 'changed'`;
    const jump = `update public.documents set state = 'published' where id = '${Doc}'`;
    let rewritten = false;
    let jumped = false;
    for (const w of [A, B, C2]) {
      rewritten ||= ok(await asUser(db, w, rewrite));
      jumped ||= ok(await asUser(db, w, jump));
    }
    // R-D: r1 no longer grants documents.state directly (moveDocument is a function), so the jump
    // is already refused by privilege; the rewrite (a table operation's own column) is not.
    expect({ rewritten, jumped }).toEqual({ rewritten: true, jumped: false });

    await upgrade(db, r1, r2);
    for (const fn of ['move_document', 'save_version'])
      expect((await db.query(`select 1 from pg_proc where proname = '${fn}'`)).rows, fn).toHaveLength(0);
    for (const who of [A, B, C2, D, null])
      for (const sql of [
        rewrite,
        jump,
        `delete from public.document_versions where id = '${V}'`,
        `select public.move_document('{"id": "${Doc}", "state": "published"}'::jsonb)`,
      ])
        expect(ok(await asUser(db, who, sql)), `${who} ${sql}`).toBe(false);
    expect((await db.query(`select body from public.document_versions where id = '${V}'`)).rows[0]).toEqual({
      body: 'v1',
    });
    expect(await count(db, 'documents')).toBe(1);
    // Positive control: the editor still lists documents (its own confirmed permission).
    expect(ok(await asUser(db, A, `select * from public.documents`))).toBe(true);
    await db.close();
  }, 120_000);

  it("huddle: listSignals (participants only, R3)", async () => {
    const { r1, r2, securityUpdate } = revisions(huddle);
    flagged(r1, r2, securityUpdate, ['listSignals']);
    const [Room, S1, S2] = [uid(100), uid(200), uid(201)];
    const db = await deployed(
      r1,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Participant'), ('${B}', 'Participant'), ('${C2}', 'Host');
       insert into public.rooms (id, name) values ('${Room}', 'R');
       insert into public.sessions (id, room_id, status, ends_at, host_id) values ('${S1}', '${Room}', 'open', now() + interval '1 hour', '${C2}'), ('${S2}', '${Room}', 'open', now() + interval '1 hour', '${C2}');
       insert into public.presences (session_id, joined_at, participant_id) values ('${S1}', now(), '${A}'), ('${S2}', now(), '${B}');
       insert into public.signals (session_id, kind, payload, participant_id) values ('${S2}', 'offer', 'secret', '${B}');`,
    );
    // Vulnerable before: A (only in session 1) reads session 2's signal.
    expect(ok(await asUser(db, A, `select * from public.signals where session_id = '${S2}'`))).toBe(true);

    await upgrade(db, r1, r2);
    for (const who of [A, B, C2, D, null])
      expect(ok(await asUser(db, who, `select * from public.signals`)), `${who}`).toBe(false);
    // The signal is kept; only the table owner (no API role) sees it until the rule is enforced.
    expect(await count(db, 'signals')).toBe(1);
    await db.close();
  }, 120_000);
});
