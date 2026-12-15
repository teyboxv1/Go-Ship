import { backendContent } from '@go-ship/content';
import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from '../compile/test-db';
import { chainOf, decide, heldOf, type Choice } from '../decisions/test-decide';
import { decisionViews } from '../decisions/view';
import { emitterFor } from '../stacks';
import { HELD_ROUTES_PATH } from '../stacks/held-routes';
import type { Sample } from '../test-fixture-helpers';
import { compileSample } from '../test-compile';
import { huddle, review } from '../test-fixtures-unfamiliar';
import { workflow } from '../test-fixtures-workflows';

/*
 * C2 remediation on a real database (PGlite locally, Postgres 16 in CI): an operation whose
 * business rule nothing Go Ship generates enforces stays held even when a person confirms every
 * permission it needs. No database function, route or handler serves it, and the table API
 * (row-level security and column grants) gives no other way to do what it does. Each refusal has
 * a control: the rows exist, and an independent operation stays usable where there is one.
 */

type C = BackendContractContent;
type R = Awaited<ReturnType<typeof asUser>>;
const YES: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
const [A, B, C2, D] = [uid(1), uid(2), uid(3), uid(4)];

/** Every permission the review shows (and Go Ship can enforce), confirmed by the owner. */
function allConfirmed(s: Sample, target: 'supabase' | 'typescript' | 'laravel' = 'supabase'): C {
  const base = compileSample(s, target);
  const ids = decisionViews(base)
    .filter((d) => !d.unsupportedReasons.length)
    .map((d) => [d.grant, YES] as [string, Choice]);
  return decide(chainOf(base), ...ids).latest;
}

const refused = (r: R) =>
  'error' in r
    ? /row-level security|42501|permission denied|does not exist|Not allowed/i.test(r.error)
    : r.count === 0 && r.rows.length === 0;
const allowed = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;

async function db(c: C, seed: string): Promise<Db> {
  const d = await freshDb();
  await d.exec(sqlOf(c).migration);
  await d.exec(
    `insert into auth.users (id) values ('${A}'), ('${B}'), ('${C2}'), ('${D}');\n${seed}`,
  );
  return d;
}

const fnCount = async (d: Db, name: string) =>
  Number(
    (await d.exec(`select count(*)::int as n from pg_proc where proname = '${name}'`))[0]!.rows[0]!
      .n,
  );

/**
 * The own-server stacks never run the operation without its rule. A table rule keeps it held: no
 * route serves it, and it is listed as held. V1 (option B): a rule only the app's code enforces
 * ships it with a fail-closed stub instead: the route refuses it (501) while its rule file is not
 * done, which the generated rule file starts as.
 */
function noRoute(s: Sample, op: string, stub = false) {
  for (const target of ['typescript', 'laravel'] as const) {
    const c = allConfirmed(s, target);
    const files = emitterFor(target)!.files(c, 1, backendContent.runtime);
    const contract = JSON.parse(files.find((f) => f.path.endsWith('contract.json'))!.content) as {
      operations: { id: string; requires?: string[] }[];
    };
    if (stub) {
      expect(heldOf(c), target).not.toContain(op);
      expect(
        contract.operations.find((o) => o.id === op)?.requires?.length,
        target,
      ).toBeGreaterThan(0);
      const rule = files.find((f) => f.content.includes(`REQUIRED before ${op} runs`))!.content;
      expect(rule, target).toMatch(/export const done = false|public const DONE = false/);
      continue;
    }
    expect(heldOf(c), target).toContain(op);
    expect(
      contract.operations.map((o) => o.id),
      target,
    ).not.toContain(op);
    const held = JSON.parse(files.find((f) => f.path === HELD_ROUTES_PATH)!.content) as {
      id: string;
    }[];
    expect(
      held.map((h) => h.id),
      target,
    ).toContain(op);
  }
}

const ruleHeld = (c: C, op: string) =>
  c.validation.some((f) => f.code === 'critical-rule-unenforced' && f.subject === op);

describe(`C2 remediation: unenforced critical rules hold their operations (${testEngine()})`, () => {
  it('review: a manuscript is never accepted without two accept reviews (R2)', async () => {
    const c = allConfirmed(review);
    expect(ruleHeld(c, 'decideManuscript')).toBe(true);
    expect(heldOf(c)).toContain('decideManuscript');
    noRoute(review, 'decideManuscript', true);
    const M = uid(100);
    const d = await db(
      c,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Author'), ('${B}', 'Editor'), ('${C2}', 'Reviewer');
       insert into public.manuscripts (id, title, abstract, status, author_id)
         values ('${M}', 'T', 'A', 'in_review', '${A}');`,
    );
    expect(await fnCount(d, 'decide_manuscript')).toBe(0);
    for (const who of [A, B, C2, D, null]) {
      expect(
        refused(
          await asUser(
            d,
            who,
            `update public.manuscripts set status = 'accepted' where id = '${M}'`,
          ),
        ),
      ).toBe(true);
      expect(
        refused(await asUser(d, who, `select public.decide_manuscript('{"id": "${M}"}'::jsonb)`)),
      ).toBe(true);
    }
    // Control: the row is there (the owner reads it), and submitting a manuscript still works.
    expect(allowed(await asUser(d, A, `select * from public.manuscripts where id = '${M}'`))).toBe(
      true,
    );
    expect(
      allowed(
        await asUser(d, A, `insert into public.manuscripts (title, abstract) values ('New', 'x')`),
      ),
    ).toBe(true);
    await d.close();
  }, 60_000);

  it('workflow: no forbidden move, and versions cannot be changed (R3, R1)', async () => {
    const c = allConfirmed(workflow);
    for (const op of ['moveDocument', 'saveVersion']) {
      expect(ruleHeld(c, op), op).toBe(true);
      noRoute(workflow, op, op === 'moveDocument');
    }
    const [W, Doc, V] = [uid(100), uid(200), uid(300)];
    const d = await db(
      c,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Editor'), ('${B}', 'Approver'), ('${C2}', 'Admin');
       insert into public.workflows (id, name) values ('${W}', 'W');
       insert into public.documents (id, title, workflow_id, state, editor_id) values ('${Doc}', 'D', '${W}', 'draft', '${A}');
       insert into public.document_versions (id, document_id, body, number) values ('${V}', '${Doc}', 'v1', 1);`,
    );
    for (const fn of ['move_document', 'save_version']) expect(await fnCount(d, fn), fn).toBe(0);
    for (const who of [A, B, C2, D, null]) {
      for (const sql of [
        `update public.documents set state = 'published' where id = '${Doc}'`,
        `update public.document_versions set body = 'changed' where id = '${V}'`,
        `delete from public.document_versions where id = '${V}'`,
        `select public.move_document('{"id": "${Doc}", "state": "published"}'::jsonb)`,
      ])
        expect(refused(await asUser(d, who, sql)), `${who} ${sql}`).toBe(true);
    }
    const kept = await d.exec(`select body from public.document_versions where id = '${V}'`);
    expect(kept[0]!.rows[0]).toEqual({ body: 'v1' });
    // Control: the document list (decided by its confirmed permission) still works.
    expect(allowed(await asUser(d, A, `select * from public.documents`))).toBe(true);
    await d.close();
  }, 60_000);

  it("huddle: nobody reads another session's signals (R3)", async () => {
    const c = allConfirmed(huddle);
    for (const op of ['listSignals', 'sendSignal']) {
      expect(ruleHeld(c, op), op).toBe(true);
      noRoute(huddle, op);
    }
    const [Room, S1, S2] = [uid(100), uid(200), uid(201)];
    const d = await db(
      c,
      `insert into public.user_roles (user_id, role) values ('${A}', 'Participant'), ('${B}', 'Participant'), ('${C2}', 'Host');
       insert into public.rooms (id, name) values ('${Room}', 'R');
       insert into public.sessions (id, room_id, status, ends_at, host_id) values ('${S1}', '${Room}', 'open', now() + interval '1 hour', '${C2}'), ('${S2}', '${Room}', 'open', now() + interval '1 hour', '${C2}');
       insert into public.presences (session_id, joined_at, participant_id) values ('${S1}', now(), '${A}'), ('${S2}', now(), '${B}');
       insert into public.signals (session_id, kind, payload, participant_id) values ('${S2}', 'offer', 'secret', '${B}');`,
    );
    for (const who of [A, B, C2, D, null]) {
      expect(refused(await asUser(d, who, `select * from public.signals`)), `${who}`).toBe(true);
      expect(
        refused(
          await asUser(
            d,
            who,
            `insert into public.signals (session_id, kind, payload) values ('${S2}', 'x', 'y')`,
          ),
        ),
      ).toBe(true);
    }
    // Held operations (openSession, joinSession: their references cannot be checked) give no
    // direct table write either.
    expect(heldOf(c)).toEqual(expect.arrayContaining(['openSession', 'joinSession']));
    for (const who of [A, B, C2, D])
      for (const sql of [
        `update public.sessions set ends_at = now() + interval '9 hours' where id = '${S1}'`,
        `update public.presences set session_id = '${S2}' where participant_id = '${A}'`,
      ])
        expect(refused(await asUser(d, who, sql)), `${who} ${sql}`).toBe(true);
    // Control: the signal exists; only the table owner (no API role) sees it.
    expect((await d.exec(`select count(*)::int as n from public.signals`))[0]!.rows[0]).toEqual({
      n: 1,
    });
    await d.close();
  }, 60_000);
});
