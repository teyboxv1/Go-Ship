# C3-D1: prerequisites (runtime isolation, multiple targets, typed security suites)

Status: **complete. Accepted and merged into `main` at `0d8e043` on 2026-12-13** (PR #19, approved head `a6bec63`, merge commit). See §9. Nothing was deployed, no production database or migration was touched, no paid AI call was made, and no historical revision was rewritten.

Plan: `2026-12-c3d-plan.md`, approved with binding amendments (§9). D1 scope is §9.8. D2 and D3 have not started.

**No held operation was released and no contract was unblocked.** Every shipped pack has the same `contract.json`, the same held list and the same Supabase migration as `main` (§6). The work here is capability, tests and CI. Under §9.2, a counterfactual compile or a test-only pack is evidence of capability, never permission to release.

## 1. Multiple-target transitions (plan §3.2, §9.4)

Only review `decideManuscript` (in_review → accepted, in_review → rejected) has more than one target in any fixture, and it stays held in every shipped pack. Every other transition has one target, and its generated code is byte-identical to `main` on all three stacks (§6).

A move with several targets now takes its target from the request field `to`. That target must be one the operation declares. There is never a default, and the first target is never picked silently. The chosen target brings only its own source states, roles, row scope and preconditions:

| Stack          | Missing / unsupported / forged `to`                                                                                                                              | Then, per target                                                                                                                                                                                                  |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase (RPC) | `22023` "Choose what this Manuscript moves to: accepted, rejected", after the role check and before any row is read (a hidden row is not revealed by the answer) | one `if/elsif` branch per target: its own scope check (`42501`), its own preconditions, its own `update … where status in (<its froms>)`, `P0001` "cannot move to X now", and the new-row check for its own roles |
| TypeScript     | `422 invalid_target` "Choose what this moves to: a, b." after sign-in (401) and the any-role check (403)                                                         | that target's roles and update scope (403), `checkPreconditions(…, { to })`, and a write of the state field only                                                                                                  |
| Laravel        | same (`Moves::chosen`)                                                                                                                                           | same (`Access::scope` for that target's roles, `Preconditions::check(…, $to)`)                                                                                                                                    |

The precondition planner also changed. A rule naming a target the operation never makes is not compiled ("X never moves to Y (it moves to a, b)"). On a multi-target operation, a rule naming no move is not compiled either ("X moves to a or b; the rule must name the move it guards"), so it fails closed rather than guarding the wrong target.

**Historical compatibility.** Stored contracts and revisions are not rewritten. If a revision from before the C2 remediation (where `decideManuscript` was live) is regenerated with this compiler, the function now requires `to`. A caller that sends none is refused with `22023` instead of being accepted. This is a deliberate fail-closed change, and only `decideManuscript` is affected. Already deployed backends are not changed by this branch. They change only if a new revision is generated and applied, which is never automatic.

**Tests** (all three stacks; supported, unsupported and forged values):

- Supabase, `compile/preconditions/targets.db.test.ts` (T-TARGET, 5 cases, PGlite and Postgres):
  - missing, `''`, `withdrawn`, the machine's other states, `ACCEPTED`, `1`, `["accepted"]` and `{to: …}` are refused, and nothing moves;
  - INV-2 never runs on rejected, and INV-6 never on accepted;
  - each target's own source state (`P0001`);
  - C2 role, sign-in and row scope come first, and a forged target on a hidden row says nothing about the row;
  - only the state field is written.
- TypeScript, `tests/target-cases.ts` (`[TARGET]`), and Laravel, `tests/Feature/TargetTest.php`:
  - the same refusals (`422 invalid_target`) and 401 when signed out;
  - per target, the other targets' rules false and its own true gives 200, and a blocked source state gives 409;
  - a request naming every column changes only the state field.
- Per-target precondition cases:
  - `[INV-2] decideManuscript → accepted` and `[INV-6] decideManuscript → rejected`, on TS and Laravel;
  - `compile/preconditions/plan.test.ts` covers the planner messages.

The TEST-ONLY `review-preconditions` pack (never shipped) gains **INV-6**, "TEST ONLY: reject only while fewer than two reviews accept" (a parent-locked count on the rejected target). Both targets therefore have a guard to tell apart. It is added by `reviewTargets()`, a separate builder, so the existing C3-C2 lock, concurrency and rollback tests keep their exact fixture.

## 2. Runtime isolation tests (plan §3.1, §9.5, E4 modified)

These cases run through the **real generated routes**, on the **handler's own transaction and connection**. They are not mirrored SQL. The level is set per transaction (`set transaction isolation level …` as the transaction's first statement), never per session, so no pooled connection keeps a changed level:

- **TypeScript** (`tests/isolation-cases.ts`, `[ISOLATION]`): the app is created over the test database with `transaction()` wrapped to run that statement first. The same pool and the same handler code are used.
- **Laravel** (`tests/Isolation/IsolationTest.php`): a `TransactionBeginning` listener, registered for the test only and removed after it, runs the statement on the transaction's own connection. This suite runs outside the rolled-back test transaction (its own `Isolation` testsuite, after `Feature`), so the handler's transaction is the outermost one.

The level is not assumed. A test-only trigger on the operation's table records `current_setting('transaction_isolation')` from inside the handler's write, which is the level the rule evaluator ran at.

For every guarded operation and target, at READ COMMITTED, REPEATABLE READ and SERIALIZABLE:

- **REPEATABLE READ with a parent-locked count** (INV-6 on rejected) is refused with `500 isolation`. Nothing is written, and the trigger records nothing (rolled back).
- **Otherwise** (INV-2 rows-locked count, INV-5 linked row, and all of them at RC and SERIALIZABLE), the operation is allowed when true. The trigger records exactly the requested level. When false, it is refused with `422`.
- **Afterwards**, a plain request through the ordinary app on the same connection writes at `read committed`, and `current_setting('transaction_isolation')` is `read committed`.

TypeScript runs 9 cases (3 guarded moves/targets × 3 levels), and Laravel generates the same 9. Both are mutation-checked (§4).

## 3. Typed security suites in CI (plan §4, §9.8)

`scripts/backend-samples/emit.ts` now writes the generated security suite and manifest for every `<fixture>-typed` pack, and for workshop. Before, the typed packs ran only their own pgTAP, and workshop was left out. The same set runs in the core `pgtap-security.db.test.ts` (PGlite and Postgres 16) and in CI's Supabase job (real pgTAP, with security evidence).

There were 24 suites, and 3 failed before this work. All were allowed-probes that failed closed, with no leak:

- **review-typed, `P-Review.create.Reviewer.own/allowed`.** A test-generator defect: the probe's new review collided with the fixture's own review on the unique key `(manuscript_id, reviewer_id)` (`23505`).
  - **Fixed in the generator** (`compile/pgtap-collisions.ts`). An allowed create probe now first clears the fixture rows it would collide with on a unique key, children first along the contract's references. This runs inside the probe's own undone block (`gs_test.probe`), so it is rolled back after the probe, and no shipped SQL changes.
  - Only `review-typed` and `workshop-typed` suites change, both new in CI. Every previously shipped security suite is byte-identical (§6).
  - This deviates from the plan's mitigation ("only the fixture rows change, and the probes stay as they are"): the fixture row is right, and the probe was wrong.
- **facility-typed and workshop-typed: defects in the shipped Supabase policies, not in fixtures** (§5). These are not fixed in D1, because a fix changes shipped policies and would make operations work on Supabase that do not work today. That needs its own review. They are listed in an **exact ledger**, `packages/core/src/backend/security/known-gaps.ts`, used by the core test, `run.sh` and `security-evidence.ts`. Any other failure still fails CI, a listed gap that starts passing fails CI until it is removed, and the evidence file still records each one as `executed-failed`.

The same workshop defect fails 4 owner-read assertions of workshop-typed's own pgTAP suite (`test.sql`), the reason C3-B left workshop out. The first CI run of this branch (49072468252) showed it. These 4 are in the same ledger (`tests`), with the same exact matching in `run.sh`.

**Consequence (plan §4):** a rule on these Supabase cases does not count as verified on Supabase while its case is in the ledger.

## 4. Mutations and regression

New mutation checks, each of which must fail named cases:

| Check                                         | Where                           | Must fail                                                              |
| --------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------- |
| target check removed from the RPC             | `targets-mutation.db.test.ts`   | the forged-target cases                                                |
| first target chosen silently (RPC)            | same                            | the missing-target case                                                |
| INV-6 dropped                                 | same                            | the rejected guard                                                     |
| rejected source widened                       | same                            | the source-state case                                                  |
| TS: missing target defaults to the first      | CI `typescript`                 | `[TARGET] decideManuscript: a missing, unsupported or forged target…`  |
| TS: REPEATABLE READ refusal removed           | CI `typescript`                 | `[ISOLATION] [INV-6] decideManuscript → rejected at repeatable read`   |
| Laravel: missing target defaults to the first | CI `laravel` (`run-laravel.sh`) | same `[TARGET]` case                                                   |
| Laravel: REPEATABLE READ refusal removed      | CI `laravel`                    | same `[ISOLATION]` case                                                |
| evaluator skipped (C3-C2, now per target)     | CI `typescript`, `laravel`      | `[INV-2] … → accepted`, `[INV-6] … → rejected`, `[INV-5] submitReview` |

Locally, both TS runtime mutants were applied to the generated `review-preconditions` pack, and each failed exactly its one intended case.

Regression fixes (the payloads now name `to`; no behaviour change otherwise): `test-world.ts`, `critical-hold-upgrade.db.test.ts`, `synthetic.db.test.ts`, the pgTAP precondition payloads, and `plan.test.ts`. Also, `reachability.test.ts` gets a 60 s timeout; it took about 6 s under load, over the 5 s default.

## 5. Known Supabase policy gaps (kept as an exact ledger; remediation planned separately, see §9)

| Pack           | Cases                                                                                                                                                                                                                   | Cause                                                                                                                                                                                                                                                     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| facility-typed | `P-SiteAccess.update.SiteManager.tenant/allowed`, `P-Inspection.update.Technician.tenant/allowed`                                                                                                                       | grantAccess and recordInspection write the table directly. `site_accesses` and `inspections` have an update policy but no select policy, and Postgres applies select policies to `UPDATE … WHERE`, so the update matches no row. TS and Laravel allow it. |
| workshop-typed | Task read/create/delete and direct RPC update, Review create/read, Invoice read, InvoiceLine read (8 security cases), and the pack's own pgTAP owner-read assertions for tasks, reviews, invoices and invoice lines (4) | The owner-chain policies read `public.projects`, which has no policy for the caller (deny-all under RLS), so the owner is never found.                                                                                                                    |

Each gap is fail-closed: the named caller is refused and nobody else gains access. Options:

- **(a)** Fix the generator: a security-definer chain helper for owner chains, and a select policy where an update policy exists. This changes shipped Supabase policies and needs its own review.
- **(b)** Hold the affected operations on Supabase.
- **(c)** Keep the ledger as is (current state).

## 6. Generated pack differences (vs `main` at `a76c277`)

Every pack of the three emitters was generated at `a76c277` and on this branch, and diffed (`diff -rq`, 338 entries): Supabase 23 runs at the base and 24 here (workshop-typed is new), and TypeScript and Laravel 16 packs each, including the TEST-ONLY pack.

- **Supabase**:
  - no existing file differs: every migration, pgTAP suite, security suite and manifest is byte-identical;
  - **added:** the security suite and manifest of each of the 12 `-typed` packs (11 before, plus workshop), workshop-typed's migration and pgTAP suite (new to the run), and three ledger files (`facility-typed.security.test.known-gaps.txt`, `workshop-typed.security.test.known-gaps.txt`, `workshop-typed.test.known-gaps.txt`).
- **TypeScript**, the shared runtime, in all 16 packs:
  - changed: `server/runtime/handlers.ts`, `server/runtime/preconditions.ts`, `tests/backend.test.ts`, `tests/helpers.ts`, `tests/precondition-cases.ts` and `tests/precondition-world.ts`;
  - added: `server/runtime/moves.ts`, `tests/target-cases.ts` and `tests/isolation-cases.ts`.
- **Laravel**, the shared runtime, in all 16 packs:
  - changed: `Engine.php`, `Preconditions.php`, `phpunit.xml`, `tests/Pest.php`, `tests/Support/GoShip.php`, `tests/Support/PreWorld.php` and `tests/Feature/PreconditionRulesTest.php`;
  - added: `app/GoShip/Moves.php`, `tests/Feature/TargetTest.php` and `tests/Isolation/IsolationTest.php`.
- **Single-target behaviour in the runtimes** is unchanged: the target is the only one, `to` is ignored, and the role, scope, state and precondition checks are the same. Packs with no multi-target operation and no preconditions register no `[TARGET]` or `[ISOLATION]` cases.
- **`contract.json`, migrations and `goship/adopt/r1.sql`** differ only in the TEST-ONLY `review-preconditions` pack (TS and Laravel). The difference is INV-6 (its rule entry and its parent-lock trigger). No shipped pack's contract, held list or migration changes.
- The compiler version string is unchanged, because no shipped artifact changed.

## 7. Results

Local runs on 2026-12-13 used PGlite and a scratch PostgreSQL **18** cluster. The gate is CI on Postgres **16**.

| Suite                                                       | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`                                            | pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `pnpm lint`                                                 | 0 errors; 7 max-lines warnings, all in files this branch does not touch                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| full `pnpm test` (PGlite)                                   | 1760+ passed, 54 skipped (Postgres-only). The only failure is `apps/mcp-server/test/host-mode.test.ts`, which fails identically on untouched `a76c277` on this machine (it passes in CI).                                                                                                                                                                                                                                                                                                                                                    |
| every `.db.test.ts` on PG 18                                | 43 files, 309 passed, 0 failed. Six files hit the 60 s timeout with all files in parallel against one local cluster; rerun serially, they passed (47/47).                                                                                                                                                                                                                                                                                                                                                                                    |
| core security suites (`pgtap-security.db.test.ts`) on PG 18 | 24/24, with the facility and workshop gaps matching the ledger exactly                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| T-TARGET + target mutants on PG 18 and PGlite               | 5/5 and 4/4 (all mutants killed)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| TS `review-preconditions` pack on PG 18                     | 38/38, including `[TARGET]` (5) and `[ISOLATION]` (9); both runtime mutants detected                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| CI run 49072468252 at `c36fa16`                             | **laravel**, **typescript**: green. **postgres** failed: workshop-typed's own pgTAP suite failed 4 owner reads (the §5 gap, see §3), and the step after it was skipped. Fixed in `d653e2d`.                                                                                                                                                                                                                                                                                                                                                  |
| CI run 49073342195 at `d653e2d` (PG 16)                     | all 4 jobs green. **postgres**: 24 Supabase runs × 2 suites, all PASS, with the 14 ledger entries matched exactly (facility 2, workshop 8 + 4); `.db.test.ts` 43 files, 309 passed, 0 skipped. **typescript**: 16 packs, 262 passed, 3 todo, 0 skipped; `review-preconditions` 38/38; 6 mutation steps passed (the 2 new ones included). **laravel**: 16 packs, 262 passed, 3 todo; `review-preconditions` 38 (6 `[TARGET]`, 9 `[ISOLATION]`); 7 mutation steps passed, and each new mutant failed exactly its named case. **check**: green. |

## 8. Limitations

- **Laravel was not executed locally** (no PHP on this machine). The Laravel target and isolation cases and mutants are proven only by CI.
- Supabase multi-target functions run in pgTAP and T-TARGET only. No PostgREST runs in CI, so the HTTP mapping of `22023` is documented, not executed.
- The typed TS/Laravel packs remain perfume-typed and travel-typed, as before. The plan's typed-suite item covers the Supabase sample run.
- The isolation cases run on single requests. The two-connection race cases are C3-C2's (`count-matrix`, `concurrency`) and are unchanged.
- The §5 gaps keep facility-typed and workshop-typed rules unverified on Supabase.

## 9. Closure

### 9.1 Pre-merge checks

The final checks on 2026-12-13, before the merge:

- The PR head was still the approved `a6bec63`, and the merge was pinned to it with `--match-head-commit`.
- All four jobs were green on both the push run 49074815583 and the pull_request run 49074842537.
- The PR was `MERGEABLE` / `CLEAN`, with no commits or reviews after approval.
- No held operation, contract, policy or grant was released or widened:
  - `validate/holds.ts` and the policy and grant compilers are unchanged;
  - the Supabase pack diff is limited to the TEST-ONLY `review-preconditions` pack (§6).
- The ledger still has exactly 14 entries.
- `ci.yml` is the only workflow, and it has no deploy or production step.

### 9.2 Merge

Merge commit `0d8e043` has parents `a76c277` (main) and `a6bec63`. Its tree, `3dbebb4`, is identical to the approved head's tree.

### 9.3 Post-merge CI

Run 49077459094 on `main` at `0d8e043`: all four jobs green (check, postgres, typescript, laravel). **postgres**: 48 pgTAP suites PASS, 0 FAIL, and exactly the 14 ledger entries reported as `KNOWN GAP` (facility 2, workshop 8 + 4); `.db.test.ts` 43 files passed.

### 9.4 The 14 known-gap entries stay

The 14 entries in `security/known-gaps.ts` remain, unchanged. Each leaves the ledger only in the reviewed PR whose tests make it pass. Root causes and the remediation are in `docs/audits/2026-12-c3-policy-remediation-plan.md` (PR #20). That analysis corrects §5:

- `P-Task.update.Member.own/direct-rpc` is a test-generator defect. The expectation ignores the row scope, and the function correctly refuses a non-owner. It does not share the owner-chain cause.
- The other 13 entries are two separate policy-generator causes.

### 9.5 Next work (separate, not D1)

The approved order is four separate reviewed PRs:

1. The direct-rpc test oracle.
2. Workshop ownership checks without wider `projects` visibility.
3. Facility updates without unconfirmed SELECT access.
4. Column writes outside the grant's fields under containment, including `site_id` (plan §11).

C3-D2 and C3-D3 are not started.
