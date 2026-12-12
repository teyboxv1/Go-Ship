# C3-C2: count, linked and actor preconditions

Status: implemented on branch `c3-c2-preconditions` from `main` at `8246acd` (C3-C1 merged; post-merge CI run 48970465898 green on all four jobs). Not merged. C3-D, C3-E and C3-F have not started. Nothing was deployed, no production database was touched, and no paid AI call was made.

Plan: `2026-12-c3c2-plan.md` (approved, D1–D4 = A, binding corrections §8.1–8.7).

**No operation was released.** Every precondition Go Ship compiles belongs to an operation that stays held for an independent reason (§7). The evaluators run only in an isolated, test-only compile (§6), which proves them on all three stacks.

## 1. Implemented forms and artifact examples

The planner is `compile/preconditions/plan.ts`. It compiles a typed `precondition` rule only on a `create` or `transition` operation with `rpc` or `http` transport, and **only for operations Go Ship generates**: a held operation gets nothing, whether the contract passed is the full one or the one the stacks see.

Anything it cannot place exactly stays uncompiled, with its reason, and its operation stays held. The C0 `critical-rule-unenforced` hold is unchanged. Each uncompiled reason has a unit test (`plan.test.ts`):

| Uncompiled reason                                                   | Example                                                                                 |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| table transport                                                     | `X writes its table directly; a precondition needs its function`                        |
| update or delete effect                                             | `C3-C2 compiles preconditions on creates and state moves, …`                            |
| count on a create                                                   | `it counts the rows of a row that does not exist yet`                                   |
| a create path read from the body (chain length 1)                   | `its value would come from the request body`                                            |
| a path that does not start at the operation entity or does not link | `its path does not start at Review` / `… does not link to Manuscript`                   |
| `move.to` is not the operation's target (multiple targets)          | `decideManuscript only ever moves to accepted (multiple targets are not generated yet)` |
| another operation writes the same thing through the table API       | `X makes the same write through the table API, which no check guards`                   |

### Forms

**Count** (`{child, link, where, comparator, n}`) is compiled on transitions only.

- **`>` / `>=` (lock `rows`)**: the function counts the child rows it has locked `for share`, inside a subquery.
- **`<`, `<=`, `=`, `<>` (lock `parent`)**: the function counts without locking the rows. A child-side trigger `<name>_lock` takes `for share` on the old and new parent of every insert, delete, or update of the link or state column. The guarded move already holds the parent `for update`, so the two always conflict on the parent row.

Example from the test-only review compile, INV-2 on `decide_manuscript`:

```sql
perform 1 from public."manuscripts" where id = (payload->>'id')::uuid for update;
-- INV-2 (precondition): Two accept reviews before accepting
if exists (select 1 from public."manuscripts" where id = (payload->>'id')::uuid and "status" = 'in_review') then
  select count(*) into goship_n from (select 1 from public."reviews" c
    where c."manuscript_id" = (payload->>'id')::uuid and c."verdict" in ('accept') for share of c) s;
  if not (goship_n >= 2) then
    raise exception 'goship:INV-2: Two accept reviews before accepting' using errcode = '23514';
  end if;
end if;
```

**Actor** (`{path, test is|is-not}`) and **linked** (`{path, field, test in|not-in, values}`): one joined `select … for share` reads the value at the end of the path from **stored rows only**.

- On a create, the body supplies only the validated ID of the row the path starts at (D1). That ID is checked against the caller's visibility scope first (`hiddenCheck`, the same check C2 applies to linked rows). A row the caller may not see answers `Not found: a <Entity> you may not see`.
- The new row's own columns are never read. A path whose value would come from the body is refused at compile time.
- A null value or a null caller fails closed (§8.1).

Example, INV-5 on `submit_review`:

```sql
-- INV-5 (precondition): No self-review
select s0."author_id"::text into goship_pre from public."manuscripts" s0
  where s0.id = (payload->>'manuscript')::uuid for share;
if goship_pre is null or auth.uid() is null or goship_pre = auth.uid()::text then
  raise exception 'goship:INV-5: No self-review' using errcode = '23514';
end if;
```

The check sits **after** scope and authorization (deny `Only Editor can do this` / `Not found or not yours` first) and **before** the write. Tests confirm this order:

- a caller outside scope gets the C2 answer, never the rule;
- a refused call writes nothing (`review.db.test.ts`, generated pgTAP `a refused call writes nothing`).

**Direct-write guard** (Supabase, `<name>_api`, `security invoker`, gate `current_user in ('anon','authenticated')`, `42501`):

- create: `goship:INV-5: reviews rows are created only through their operation`;
- transition: `goship:INV-2: manuscripts.status moves to accepted only through its operation`. It applies to `old = from and new = to`, or to any change to `to` when there is no `from`.

**Runtime evaluators**: TypeScript `server/runtime/preconditions.ts` and Laravel `app/GoShip/Preconditions.php`. Both run the same statements inside the write transaction:

1. lock the row `for update` within the caller's scope (otherwise the C2 denial);
2. apply the from-state filter;
3. run the count or path read with the same locks;
4. on failure, throw `422 rule_broken`.

The runtime contract gains `rules.preconditions`, **only** when it is non-empty, so other packs stay byte-identical. A compiled precondition is no longer listed as a TODO in `op.rules`.

## 2. Concurrency evidence (§8.4)

The tests are `compile/preconditions/concurrency.db.test.ts` and `mutation.db.test.ts`. They use two real connections plus a watcher on a fresh database at read committed, which the test asserts. Waits are observed in `pg_stat_activity` (`wait_event_type = 'Lock'`), not inferred from timing. Local runs used PG 18.4; CI runs PG 16 (the gate).

| Comparator        | Change racing the move                                              | Result                                                               |
| ----------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `>=` 2            | B moves a counted review out (verdict → reject), left open          | A waits, B commits, A refused `23514 goship:INV-2`, status unchanged |
| `>=` 2            | B deletes a counted review, left open                               | A waits, then refused                                                |
| `>=` 2            | A's move open; B updates a counted review or deletes the manuscript | B waits (`55P03` under `lock_timeout`)                               |
| `<=` 0 reject     | B inserts a reject review, left open                                | A waits, then refused                                                |
| `<=` 0 reject     | B moves an accept to reject (a state change only, no FK lock)       | A waits on the child-side trigger, then refused                      |
| `=` 2             | B deletes one of two accepts                                        | A waits, then refused                                                |
| `=` 2             | B inserts a third accept                                            | A waits, then refused                                                |
| `<>` 0            | B deletes the only counted review                                   | A waits, then refused                                                |
| cascade           | the manuscript delete cascades to reviews while A's move is open    | the delete waits on A's `for update`                                 |
| all 4 comparators | moves and review changes interleaved, 8 iterations each             | no deadlock (`40P01` never raised)                                   |

**Lock order.** The guarded move locks only the parent (`for update`), plus counted children `for share` for `>`/`>=`. A child change locks its child row, then (through the trigger) the parent `for share`. The move never waits on a child row while holding one, so no cycle can form.

**Deviation, recorded:** for `=` and `<>` the plan allowed child row locks as well. Taking them alongside the parent-side trigger creates a deadlock cycle (child → parent against parent → child). Only the parent-side trigger is used, and the interleaving test proves it free of deadlocks.

The generated TypeScript `[INV-2]` suite runs its own two-connection case: an open delete on a second Postgres connection makes the call wait, then it returns 422.

## 3. Cross-stack authorization and error parity (§8.2, §8.7)

| Stack                | Refused precondition                                                                                       | Outside scope                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| PostgreSQL function  | `23514`, message `goship:INV-n: <statement>` only                                                          | `42501` `Only Editor can do this` / `Not found or not yours` (C2, unchanged) |
| PostgREST (Supabase) | HTTP **400** (PostgREST's default for `23514`), body `{code:"23514", message:"goship:INV-n: <statement>"}` | 401/403 as before                                                            |
| TypeScript runtime   | **422** `{code:"rule_broken", message:"A value is outside what is allowed."}`                              | 403/404 as before                                                            |
| Laravel              | **422** `{code:"rule_broken", message:"A value is outside what is allowed."}`                              | 403/404 as before                                                            |

The HTTP status differs by transport (D4: documented, not normalized). The code is the same everywhere (`23514`/`rule_broken`), and the runtime message is the existing 23514 mapping in `errors.ts`/`Errors.php`.

**No leak:** every refusal is checked to contain no count, no UUID, no other row's value and no other verdict:

- `review.db.test.ts` strips the `goship:INV-2` marker and then forbids digits, UUIDs, `revise` and `reject`;
- TS `precondition-cases.ts` and Laravel `PreconditionRulesTest.php` forbid `goship:`, UUIDs and digits in the body.

**Trusted identity / forged values:**

- the caller comes from `auth.uid()` or the verified session only;
- forged `authorId`, `author_id`, `ownerId`, `userId` or similar fields in the body never change the decision (all three stacks);
- a null stored author and a missing manuscript both fail closed;
- an anonymous caller is refused before the check (`permission denied` / 401).

## 4. Direct-table bypass results (§8.5)

| Path                                                                          | Result                                                                                     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `authenticated` inserts into `reviews` directly (column grant exists)         | refused `42501 goship:INV-5: reviews rows are created only through their operation`        |
| `authenticated` updates `manuscripts.status` (with a grant added in the test) | refused `42501 goship:INV-2: … moves to accepted only through its operation`               |
| generated pgTAP, user B direct insert / direct move                           | nothing written / status unchanged                                                         |
| another operation doing the same write by the table API                       | not compiled (`directWriter`): the rule stays uncompiled and its operation stays held      |
| TS / Laravel                                                                  | no table API exists; every write goes through the evaluator (proven by the mutation in §5) |

## 5. Mutations

Every mutant was detected; there were no unexplained survivors. Each check holds on the real output and fails on the mutant.

| Mutant                                               | Detected by                                               | Where                                                                           |
| ---------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------- |
| INV-2 check dropped                                  | editor's move allowed with 0 reviews                      | `mutation.db.test.ts` (PGlite + PG)                                             |
| `>= 2` → `> 2`                                       | two accepts no longer enough                              | same                                                                            |
| state filter `verdict in ('accept')` removed         | two rejects counted                                       | same                                                                            |
| every move guarded (from-state filter removed, §8.6) | synthetic `submitted → accepted` refused                  | same                                                                            |
| author read from the request body                    | the author's own review accepted with a forged `authorId` | same                                                                            |
| `_api` insert guard dropped                          | direct insert no longer refused                           | same                                                                            |
| `_api` move guard dropped                            | direct move no longer refused                             | same                                                                            |
| `for share of c` removed (`>=`)                      | the move no longer waits on a counted row change          | same, PG two connections                                                        |
| child-side `_lock` trigger dropped (`<=`)            | the move no longer waits on a verdict change              | same, PG two connections                                                        |
| TS evaluator skipped                                 | `[INV-2]`/`[INV-5] … refused (422 rule_broken)` fail      | CI step `Mutation check (review-preconditions, …)` (also run locally: 3 failed) |
| Laravel evaluator skipped                            | the same Pest cases fail                                  | CI `run-laravel.sh` mutation group                                              |

**Equivalent survivor (explained):** removing `auth.uid() is null or` from the is-not test changes nothing. Every Go Ship function refuses an anonymous caller first (`if auth.uid() is null then raise`), so the clause is defence in depth, kept on purpose.

## 6. Test-only compilation isolation (§8.3)

- `compile/test-only/release.ts` (`testOnlyRelease`) and `test-fixtures-preconditions.ts` exist only for tests. Every policy they add is tagged `grant: 'TEST-ONLY'`.
- **Import boundary**, automated in `compile/test-only/isolation.test.ts`. A scan of `packages/`, `apps/` and `scripts/` allows imports of either module only from `*.test.ts`, `test-fixtures*.ts`, the two precondition test worlds and `scripts/backend-samples/`. The package entry points export neither. The test was mutation-checked: a planted importer fails it.
- **Shipped packs:** for every sample plus review (typed and untyped) on all three stacks, the shipped files contain no `TEST-ONLY`, no `goship_pre_`, no `decideManuscript`/`submitReview` function, route or rule file, and no `"preconditions"`. The test-only compile contains them.
- **Generated-artifact comparison** against `8246acd`: see §8.
- The test-only packs (`review-preconditions`) are written only by `scripts/backend-samples/emit-ts.ts` / `emit-laravel.ts` into `.tmp-*` CI folders, labelled `(test only)`. The Supabase test-only compile runs only inside `generated.db.test.ts`; it is not added to the shipped-sample `run.sh`. Its pgTAP has one expected failure, `a user cannot see another user's manuscripts`, because the TEST-ONLY "Reviewer reads every Manuscript" permission contradicts that containment check by design. The test pins that exact line, so any other failure fails it.

## 7. Held-operation before/after matrix

The review fixture (`typedSample(review)`) gives the same result at `8246acd` and at this branch:

| Operation        | Held at `8246acd`                               | Held now (shipped) | In the test-only compile |
| ---------------- | ----------------------------------------------- | ------------------ | ------------------------ |
| decideManuscript | unresolved-permission, critical-rule-unenforced | same               | released (TEST ONLY)     |
| submitReview     | linked-row-unreadable, critical-rule-unenforced | same               | released (TEST ONLY)     |
| assignReviewer   | unresolved-permission, effect-unsupported       | same               | held                     |
| listAssigned     | unresolved-permission                           | same               | held                     |

`listAssigned` was already held at `8246acd` (unresolved-permission); the test-only release does not touch it. No other fixture has a typed precondition, so no other hold changed. `unenforcedFor` is unchanged: a `service` rule still holds its operation whether or not a precondition compiles. Releasing an operation is a later, separately approved step.

**Multiple targets (§8.6, D3):** only the move the operation makes (`in_review → accepted`) is compiled and tested. The synthetic second move (`submitted → accepted`, `withSecondMove`) proves the check guards only its declared `from` (`synthetic.db.test.ts`, plus the "every move guarded" mutant). A rule naming another target (`→ rejected`) stays uncompiled with the multiple-targets reason, and its operation stays held. That path is **not implemented**. **C3-D prerequisite:** support operations with multiple targets before any affected operation can be released.

## 8. Generated artifact differences (vs `main` at `8246acd`)

All 16 shipped packs (6 samples, review, marketplace-sellers, facility, and the 7 typed variants) were generated on all 3 stacks, at the base and at this branch, and diffed:

- **Supabase**: 48 files differ, each only by the compiler version (`c3.c1` → `c3.c2`) in the ledger rows. There are no other changes, no new triggers and no grant changes. The snapshot hashes are unchanged.
- **TypeScript** (shared runtime, approved): `server/runtime/handlers.ts`, `server/runtime/types.ts` and `tests/backend.test.ts` change, and `server/runtime/preconditions.ts`, `tests/precondition-world.ts` and `tests/precondition-cases.ts` are added. With no `rules.preconditions`, `checkPreconditions` returns immediately and the generated cases register nothing. The generic "creates a row" and "staff make the move" tests call `arrange`, which does nothing when there are no preconditions.
- **Laravel** (shared runtime, approved): `Engine.php` and `BackendContractTest.php` change, and `Preconditions.php`, `tests/Feature/PreconditionRulesTest.php` and `tests/Support/PreWorld.php` are added, with the same no-op behaviour.
- `contract.json`, `security-manifest.json` and migrations: version string only.

## 9. Migration and rollback safety

- Every artifact is re-runnable: `create or replace function` and `drop trigger if exists` + `create trigger`. The generated suite applies the migration twice.
- A precondition trigger is added only for an operation Go Ship generates. No grant, policy or role changes, and no data is touched, so there is no backfill and no lock on existing rows beyond the trigger DDL.
- **Rollback** (`migrate/side-files.ts`, `preconditionsKept`) keeps the precondition guards a revision added, and its header names them. A rollback never re-creates or drops a function, so the guarded functions stay, and the guards stay with them (fail closed). Removing only the guards would open a direct write that skips the check.

## 10. Results and verdict

Local runs on 2026-12-12 used PGlite plus a scratch PostgreSQL **18.4** cluster (trust auth, port 54329). CI runs Postgres **16**, which is the gate.

| Suite                                                    | Result                                                                                                                                                                                                                       |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck` (all packages)                          | pass                                                                                                                                                                                                                         |
| `pnpm lint`                                              | 0 errors, 7 max-lines warnings, all in files this branch does not touch. `compile/rpc.ts` moved its idempotency lines to `rpc-idempotency.ts`, which keeps it under the limit with no output change; the snapshots prove it. |
| `packages/core` + `packages/content` (PGlite)            | 115 files, 1538 passed, 14 skipped (Postgres-only), 0 failed                                                                                                                                                                 |
| full `pnpm test` (before the final refactor)             | 1726 passed, 1 failed: `apps/mcp-server/test/host-mode.test.ts`, the known failure that also fails on an untouched `main` checkout on this machine. Not related to C3-C2.                                                    |
| every `.db.test.ts` on PG 18 (as the CI `postgres` job)  | 38 files, 243 passed, 0 failed. This covers the precondition review, synthetic, concurrency, mutation and generated-pgTAP suites.                                                                                            |
| generated TS `review-preconditions` (TEST ONLY) on PG 18 | 23/23, including `[INV-2]`/`[INV-5]` refused/allowed, forged values, and the two-connection wait                                                                                                                             |
| generated TS `perfume-typed`, `clinic` on PG 18          | 20/20, 19/19 (shipped packs, preconditions absent)                                                                                                                                                                           |
| TS evaluator-skipped mutant (local dry run)              | 3 `[INV-n]` cases fail, as required                                                                                                                                                                                          |
| Laravel (Pest), Supabase `run.sh`, all 4 CI jobs         | CI only (no PHP on this machine): see the PR checks                                                                                                                                                                          |

**Verdict:** GO for review as a contained C3-C2. The operation-level release stays NO-GO: no held operation is released, and releasing one needs separate approval, plus the C3-D multiple-target support for decideManuscript.
