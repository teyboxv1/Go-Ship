# C3 — Supabase policy remediation plan (facility-typed, workshop-typed)

Status: **plan only, documentation only.** Nothing here changes a generated policy, grant,
hold, contract or test. No merge, deploy, production database, migration or paid AI call is
involved. C3-D2/D3 are not started.

Inputs:

- C3-D1 (PR #19, head `a6bec63`, merged into `main` at `0d8e043` on 2026-12-13). It added the typed Supabase security suites to CI
  and records 14 failing assertions in an exact known-gap ledger
  (`packages/core/src/backend/security/known-gaps.ts`).
- The ledger stays exactly as it is in D1. Each entry below is retired only by its own
  remediation PR, with the tests named in §8.

Evidence base (2026-12-13):

- Generated packs `facility-typed` and `workshop-typed`, emitted from D1's head.
- Each failing probe was re-run individually on PGlite, with its result recorded (§1). The full
  suites were re-run on PGlite and on PostgreSQL 18, with identical results. These are the same
  14 failures that CI run 49073342195 recorded on Postgres 16.
- Cause-isolation experiments. A throwaway policy was added on top of the generated migration in
  a scratch database, only to show which entries flip; none of these policies is proposed as the
  fix. Results are in §2.
- The baseline is `main` at `a76c277`. D1 changed no existing Supabase file (pack diff recorded
  in the D1 checkpoint), so every policy below is already on `main`. D1 only began executing
  these two suites.

## 1. Inventory of the 14 ledger entries

| #   | Pack           | Ledger entry                                     | Observed        | Category                            |
| --- | -------------- | ------------------------------------------------ | --------------- | ----------------------------------- |
| F1  | facility-typed | `P-SiteAccess.update.SiteManager.tenant/allowed` | `rows:0`        | **Policy defect** (cause A)         |
| F2  | facility-typed | `P-Inspection.update.Technician.tenant/allowed`  | `rows:0`        | **Policy defect** (cause A)         |
| W1  | workshop-typed | `P-Task.read.Member.own/allowed`                 | `rows:0`        | **Policy defect** (cause B)         |
| W2  | workshop-typed | `P-Task.create.Member.own/allowed`               | `refused:42501` | **Policy defect** (cause B)         |
| W3  | workshop-typed | `P-Task.update.Member.own/direct-rpc`            | `refused:42501` | **Test-generator defect** (cause C) |
| W4  | workshop-typed | `P-Task.delete.Member.own/allowed`               | `rows:0`        | **Policy defect** (cause B)         |
| W5  | workshop-typed | `P-Review.create.Member.own/allowed`             | `refused:42501` | **Policy defect** (cause B)         |
| W6  | workshop-typed | `P-Review.read.Member.own/allowed`               | `rows:0`        | **Policy defect** (cause B)         |
| W7  | workshop-typed | `P-Invoice.read.Member.own/allowed`              | `rows:0`        | **Policy defect** (cause B)         |
| W8  | workshop-typed | `P-InvoiceLine.read.Member.own/allowed`          | `rows:0`        | **Policy defect** (cause B)         |
| W9  | workshop-typed | pgTAP "the owner sees their own tasks"           | have 0, want 1  | **Policy defect** (cause B)         |
| W10 | workshop-typed | pgTAP "the owner sees their own reviews"         | have 0, want 1  | **Policy defect** (cause B)         |
| W11 | workshop-typed | pgTAP "the owner sees their own invoices"        | have 0, want 1  | **Policy defect** (cause B)         |
| W12 | workshop-typed | pgTAP "the owner sees their own invoice_lines"   | have 0, want 1  | **Policy defect** (cause B)         |

So there are three distinct causes: A (2 entries), B (11 entries) and C (1 entry). Every
policy-defect entry fails closed: an authorized caller is refused. None of the 14 is a
leak. The negative cases on the same rules (signed-out, no-role, other-owner, other-tenant,
direct-table) all pass today.

## 2. Root-cause analysis

### Cause A — update policy with no SELECT policy (F1, F2)

Generated policies (identical in untyped and typed facility, so not a typing effect):

```sql
-- site_accesses: the ONLY policy on the table
create policy "site_accesses_update_authenticated" on public."site_accesses"
  for update to authenticated
  using      ((public.has_role('SiteManager') and public.is_member("site_accesses"."site_id")))
  with check ((public.has_role('SiteManager') and public.is_member("site_accesses"."site_id")));
-- inspections: the ONLY policy on the table
create policy "inspections_update_authenticated" on public."inspections"
  for update to authenticated
  using ((public.is_member("inspections"."site_id"))) with check ((public.is_member("inspections"."site_id")));
```

- **Grants behind them:** G-39cbfda0 (SiteManager, SiteAccess, update, fields `note`, member scope
  via `siteId`) and G-003d824d (Technician, Inspection, update, fields `result`/`notes`, member
  scope). Both have status **proposed** in the fixture, and so does every grant in every fixture.
  The contract has **no read grant** for SiteAccess or Inspection.
- **Operations:** `grantAccess` and `recordInspection`, both `transport: table`, `effect: update`.
- **Mechanism:** PostgreSQL row-level security applies SELECT policies to the existing rows an
  `UPDATE … WHERE` reads. With no SELECT policy, `update … where id = $1` finds no row. The probe
  sees `rows:0` and the operation can never succeed for anyone.
- **Isolation experiment:** a SELECT policy mirroring each update scope flips F1 and F2 to pass.
  The suite then shows 56/56, with no negative case regressing.
- **Stack divergence:** the TypeScript and Laravel packs enforce this in application code. Their
  test "another shop's user never sees or changes its rows" includes a positive step (the
  in-shop SiteManager/Technician gets 200), and it passes in CI. Only Supabase refuses.
- **Observation (not one of the 14):** the Inspection policy checks membership only, with no
  `has_role('Technician')`. The plan generates no `no-role` case for it, which means the compiler
  treats Technician as not role-checked here, as it does for `sites_read`. The remediation PR
  must state this explicitly and keep it unchanged.

### Cause B — ownership chain read through a deny-all parent (W1, W2, W4–W12)

- **Contract:** Project is owned via `memberId`. Task, Invoice, Review and InvoiceLine are owned
  through relations (Task→Project, Invoice→Project, Review→Task→Project,
  InvoiceLine→Invoice→Project). The grants are all Member/own and all proposed:
  - G-243cf5dc Task read, G-2bbe0a2f Task create, G-d1d6130d Task update, G-21a62783 Task delete;
  - G-853e440a Review create, G-a6c2de29 Review read;
  - G-5ac49fb7 Invoice create, G-845897da Invoice read;
  - G-343aae11 InvoiceLine create, G-eb8e8f59 InvoiceLine read.
- **There is no grant and no policy for Project at all.**
- **Generated SQL:** `projects` has `enable row level security`, `grant select … to anon, authenticated`
  and **no policy**, so it is deny-all. Every owner predicate is a subquery through it, for
  example:

  ```sql
  create policy "tasks_read_authenticated" on public."tasks" for select to authenticated
    using ((exists (select 1 from public."projects" p1
                    where p1.id = "tasks"."project_id" and p1."member_id" = auth.uid())));
  create policy "invoice_lines_read_authenticated" on public."invoice_lines" for select to authenticated
    using ((exists (select 1 from public."invoices" p1 where p1.id = "invoice_lines"."invoice_id"
            and exists (select 1 from public."projects" p2
                        where p2.id = p1."project_id" and p2."member_id" = auth.uid()))));
  ```

  The same predicate is used by `tasks_create/update/delete`, `reviews_create/read`,
  `invoices_create/read` and `invoice_lines_create`.

- **Mechanism:** a subquery inside a policy runs under the caller's own row-level security. The
  `projects` subquery sees no row, so every owner check is false, even for the owner.
- **Isolation experiment:** an owner-only SELECT policy on `projects` flips 11 of the 12 workshop
  entries. Security goes from 46/54 to 53/54 and pgTAP from 64/68 to 68/68. Only W3 still fails,
  which is the proof that W3 has another cause.
- **Classification:** this is a **policy-generator defect, not a contract defect.** "Own Task via
  Project" is a deliberate contract construct. Requiring a person to grant Project read just so
  that "own Task" works would couple an unrelated permission to it.

### Cause C — direct-rpc expectation ignores the row scope (W3)

- **Probe:** the no-role user (`c2d…04`, a different signed-in user) calls
  `public.rename_task(...)` on the **holder's** task. `rename_task` is `security definer`,
  re-checks ownership in its `UPDATE … WHERE`, and raises `42501 Not found or not yours`. That is
  the correct behaviour for an own-scoped rule.
- **Generator:** `security/cases.ts` sets the direct-rpc expectation as
  `r.principal === 'signed-in' ? 'allow' : 'deny'`. That looks only at the principal and ignores
  the row scope. The oracle itself gives `admits(c, 'Task', 'update', 'norole', 'base') === false`.
- **Why other packs pass:** facility's `P-Reservation.update.Technician.own/direct-rpc` passes only
  because a second, tenant-scoped grant admits the no-role member
  (`admits(...) === true`).
- **Classification:** a **test-generator defect**. The generated function is right and the test is
  wrong. It still fails with the `projects` experiment applied.
- **Blast radius of the fix:** recomputing all 23 direct-rpc cases across every fixture, untyped
  and typed, with the corrected rule changes **exactly two expectations**: workshop and
  workshop-typed `P-Task.update.Member.own/direct-rpc`, from allow to deny. Every other
  expectation stays the same.

## 3. Proposed minimal changes (not implemented)

### A — facility: serve update-only operations without granting read

Recommended: **A1**, compile update operations whose entity has no read grant to the RPC
transport.

- Generate a `security definer` function `public.<op>(payload jsonb)`, the same shape as the
  existing RPCs (for example `rename_task`).
- **Gate:** the function checks `auth.uid()`, then repeats the **exact** update predicate:
  `has_role('SiteManager') and is_member(site_id)`, or `is_member(site_id)` for Inspection.
- **Columns:** it writes only the grant's fields (`note`; `result`/`notes`).
- **Return value:** it returns `{ "id": … }` only, never the row. The row-image return used by
  readable entities would be an unconfirmed read.
- **Revoke:** table-level `update` is revoked from `authenticated` for these tables. The update
  policy can stay as defence in depth, or be dropped; the PR must state which.
- **Read access:** no SELECT policy is added, and the table-wide `grant select` stays inert,
  because RLS with no SELECT policy still returns no rows.

Rejected as the default: **A2**, a SELECT policy that mirrors the update scope.

- It is the experiment that flips F1/F2, but it gives SiteManagers and Technicians a **read
  permission no person confirmed**: every column, through `select`.
- It is acceptable only if a person adds and confirms a SiteAccess/Inspection read grant through
  the C2 flow. In that case the policy comes from that grant, not from this remediation.

### B — workshop: ownership helpers that do not read through the caller's RLS

Recommended: **B1**, a generated `security definer` ownership helper per entity that appears as
a hop in an ownership chain. This is the same pattern as the existing `is_member` / `has_role`.

```sql
create or replace function public.gs_owns_project(id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."projects" where "projects".id = $1 and member_id = auth.uid())
$$;
revoke all on function public.gs_owns_project(uuid) from public, anon, authenticated;
grant execute on function public.gs_owns_project(uuid) to authenticated;
-- Multi-hop chains resolve inside definer helpers too (gs_owns_task, gs_owns_invoice), so that
-- no intermediate table's RLS decides ownership.
```

- **Policies:** `exists (select 1 from public."projects" p1 …)` is replaced by
  `public.gs_owns_project("tasks"."project_id")`, and likewise for each chain.
- **RPC bodies:** `rename_task`, `complete_task`, `create_invoice` and `open_invoice` already run
  as definer and see `projects`. They switch to the same helper so there is one source of truth.
- **What it reveals:** one boolean, "does the caller own project X". It is true only for the
  caller's own rows. It discloses no column and nothing about other users beyond "not yours",
  which the existing refusals already reveal.
- **Project itself:** gets no policy, so `projects` stays deny-all for direct reads, exactly as
  the contract says.

Rejected as the default: **B2**, an owner SELECT policy on `projects`.

- It flips 11 entries, but it grants Project read (all columns), which no person confirmed.
- It is acceptable only through a confirmed C2 Project read grant.

### C — test generator: direct-rpc expectation from the oracle

In `security/cases.ts`, for direct-rpc on `update`/`delete`:

```ts
expect: admits(c, r.entity, r.action, 'norole', 'base') ? 'allow' : 'deny';
```

- `create` keeps its current expectation: the created row is the caller's own.
- The case's meaning text stays the same.
- This touches no generated SQL, so the change is to the test generator only.

## 4. Security risk assessment

| Change | What could widen                                                                                 | Mitigation / proof required                                                                                                                                                                          | Residual risk |
| ------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| A1     | A definer function bypasses RLS, so a wrong predicate would allow cross-tenant or no-role writes | Predicate generated from the same policy AST as the update policy; `search_path = ''`; execute granted to `authenticated` only; negative matrix §5 (no-role, other-tenant, signed-out, direct-table) | Low           |
| A1     | Returning the row would leak a read                                                              | Returns `{id}` only; a test asserts the response has no other key                                                                                                                                    | Low           |
| B1     | A helper usable as an oracle ("does user own X?")                                                | Bound to `auth.uid()`, no user parameter; answers only about the caller                                                                                                                              | Very low      |
| B1     | Rows become readable that were (wrongly) unreadable                                              | Intended: exactly the confirmed own-scope reads. Other-owner / signed-out cases must stay deny                                                                                                       | Low           |
| C      | A wrong expectation could hide a real allow                                                      | Recomputation shows only one expectation changes (2 pack variants); a manifest diff must show exactly that                                                                                           | Very low      |
| All    | A held operation gets served                                                                     | `takeSeat` (linked-row-unreadable) and `submitReview` (effect-unsupported) stay held: no function emitted (migration has no `take_seat`/`submit_review` today); hold tests in §5                     | Low           |

**Today:** fail-closed only. Authorized users are refused on Supabase while TS/Laravel allow them.
That is a functional and stack-parity defect, not an exposure.

## 5. Positive / negative test matrix

Callers come from the fixed security cast: holder, peer (same shop or another owner), outsider
(other shop), no-role member, guest.

| Area                                  | Positive (must allow)                                                                                        | Negative (must deny)                                                                                                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1 SiteAccess update (A1)             | SiteManager member of the row's site updates `note` through the RPC                                          | no-role member; SiteManager of another site; guest; direct `update` on the table (any caller); writing `site_id` or any non-granted column; any `select` on `site_accesses` (still 0 rows)                                   |
| F2 Inspection update (A1)             | site member updates `result`/`notes` through the RPC                                                         | other-site user; guest; direct table update; non-granted columns; `select` still 0 rows                                                                                                                                      |
| W Task read/create/update/delete (B1) | owner reads, creates (own project), renames/completes, deletes own task                                      | other owner's task (read, update, delete); create on another owner's project; guest; direct-table update where the op is RPC                                                                                                 |
| W Review/Invoice/InvoiceLine (B1)     | owner reads and creates through the 2-hop chain                                                              | other owner's chain; a link pointing at a hidden parent (`invalid-link`)                                                                                                                                                     |
| W3 direct-rpc (C)                     | —                                                                                                            | non-owner signed-in user calling `rename_task` on the holder's task → deny (42501)                                                                                                                                           |
| Direct-table vs function              | function path succeeds for the holder                                                                        | same change on the table refused                                                                                                                                                                                             |
| Linked-row reads                      | owner reads Review whose Task they own                                                                       | Review whose Task belongs to another owner; InvoiceLine via another owner's Invoice                                                                                                                                          |
| Permission revocation                 | —                                                                                                            | after removing the grant (revoked) and recompiling: policy/function absent; previously allowed probe denied; after removing the role from `user_roles` / the membership from `tenant_members` at runtime: denied immediately |
| Holds                                 | —                                                                                                            | `takeSeat` and `submitReview` still held: no function, `op:*/held` case still present, 0 executable paths                                                                                                                    |
| Historical revisions                  | applying the remediation on top of the previous revision's database keeps existing rows and passes the suite | earlier revision files unchanged byte-for-byte; no `drop table`; the reconcile test reports only the policy/function delta                                                                                                   |

## 6. Comparison against the accepted `main` baseline (required in each PR)

For each remediation PR, the diff of every emitted pack against `main` at its merge base must
show:

- **Supabase:**
  - only the intended policy/function/revoke lines in `facility*` (A) or `workshop*` (B);
  - zero changes in every other pack;
  - no new `grant select`, no new `for select` policy, no role added to any grant.
- **Grants:** the C2 grant list and statuses are byte-identical (`proposed` stays `proposed`).
- **Operations:**
  - same ids and same holds;
  - transport changes only for the A1 ops (`grantAccess`, `recordInspection`: table → rpc);
  - these must be listed in the PR.
- **TS/Laravel:** no change for A/B. Their tests already allow and deny correctly.
- **Business rules:**
  - every `[INV-n]` and precondition assertion is unchanged and still passes;
  - C3-C1/C2 triggers are untouched.

## 7. Existing-app migration considerations

- **Delivery:** fixes ship as a **new migration revision**, never by editing an earlier revision.
- **Idempotent statements:** `create or replace function`, `drop policy if exists` /
  `create policy`, `revoke update … from authenticated`.
- **A1 changes the client contract:** the generated client must call the RPC instead of
  `update`. The release note must state that table updates to `site_accesses`/`inspections` stop
  working by design.
- **Rollback is a forward revision:** restore the update grant. Rollback re-introduces only the
  fail-closed state.
- **Existing apps generated from `main`:**
  - they are in the fail-closed state today, so no data exposure needs cleaning up;
  - no data migration is needed;
  - rows are not touched.
- **Grant status:** applying the revision must not change grant status. Confirmation stays a
  person's C2 action.

## 8. Exact retirement tests per ledger entry

An entry leaves `known-gaps.ts` only in the PR that makes it pass. In that PR:

- the core test (`pgtap-security.db.test.ts`), `run.sh` and `security-evidence.ts` must all show
  the entry gone from the ledger **and** passing;
- the exact both-ways match keeps any other entry from silently disappearing.

| Entry   | Retired by                                                                                                                                                                                                                                                           |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | `[P-SiteAccess.update.SiteManager.tenant/allowed]` passes, now probing the RPC. Plus new A1 assertions: direct-table update denied for the holder; non-granted column refused; `select` on `site_accesses` returns 0 rows for the holder; RPC response has only `id` |
| F2      | `[P-Inspection.update.Technician.tenant/allowed]` passes. Plus the same four A1 assertions for `inspections`                                                                                                                                                         |
| W1      | `[P-Task.read.Member.own/allowed]` passes; `/other-owner` and `/signed-out` still pass                                                                                                                                                                               |
| W2      | `[P-Task.create.Member.own/allowed]` passes; create on another owner's project still denied                                                                                                                                                                          |
| W4      | `[P-Task.delete.Member.own/allowed]` passes; `/other-owner` delete still denied                                                                                                                                                                                      |
| W5      | `[P-Review.create.Member.own/allowed]` passes; `/invalid-link` still denied                                                                                                                                                                                          |
| W6–W8   | `[P-Review/Invoice/InvoiceLine.read.Member.own/allowed]` pass; their `/other-owner` still pass                                                                                                                                                                       |
| W9–W12  | pgTAP "the owner sees their own tasks/reviews/invoices/invoice_lines" = 1. Plus a new assertion: a direct `select` on `projects` as the owner still returns 0 rows (Project stays unreadable)                                                                        |
| W3      | `security/cases.ts` change C. The manifest diff shows exactly `P-Task.update.Member.own/direct-rpc: allow → deny` in workshop and workshop-typed. The suite then passes with no SQL change                                                                           |
| All (B) | A hold assertion: `heldOperations(workshop)` is still exactly `{takeSeat, submitReview}`, with no emitted function for either                                                                                                                                        |

## 9. PR boundaries and acceptance criteria

Each PR is opened separately, CI-green, and **not merged without explicit approval**.

1. **R-C — test generator (W3).**
   - Scope: `security/cases.ts`, its unit test, and the ledger line removed.
   - Accept when:
     - the manifest diff is exactly the two expectations above;
     - all packs are green;
     - no generated SQL changes.
2. **R-B — ownership helpers (W1, W2, W4–W12).**
   - Scope: Supabase policy compiler and RPC owner checks, the helper emitter, tests, and 11
     ledger lines removed.
   - Accept when:
     - §5 rows W, linked-row, revocation, holds and historical revisions are green on PG 16 (CI)
       and PGlite;
     - the §6 diff shows only `workshop*` and any other pack with a relation-owned chain. If one
       exists, it must be listed with its own before/after case results;
     - `projects` is still deny-all.
3. **R-A — update-only ops served by RPC (F1, F2).**
   - Scope: transport selection for update ops without a read grant, the RPC emitter, the
     Supabase client, tests, and 2 ledger lines removed.
   - Accept when:
     - §5 rows F are green;
     - TS/Laravel are unchanged and green;
     - the release note covers the client contract change.

4. **R-D — column writes outside the grant's fields (§11).**
   - Scope: Supabase column-grant emitter (`compile/grant-columns.ts` / `compile/rls.ts`), the
     new `field-write` cases under containment, tests.
   - Accept when the §11.4 matrix is green and the §6 diff shows only narrowed
     `grant insert/update (…)` lines.

Order, as approved on 2026-12-13: R-C, then R-B, then R-A, then R-D, each its own reviewed PR.

Two interactions (§11.3) constrain this order:

- **R-B** makes `tasks` rows visible to their owner. Under containment that also makes
  `tasks.project_id` directly writable. So R-B must include the R-D narrowing for every table
  whose rows it makes visible, or it must not merge before R-D.
- **R-A** revokes table `update` on `site_accesses`/`inspections`, which closes the `site_id`
  path for those two tables by itself. R-D still covers every other table.

None of the four releases a hold, confirms a grant, adds a SELECT grant, or starts C3-D2/D3.

## 10. Out of scope (recorded, not fixed here)

- Untyped `facility` has no Supabase security run in CI. It has the same policies, so R-A's
  tests should cover both variants.

## 11. Priority finding: direct column writes outside the grant's fields

Question: can a user change fields outside their explicitly approved grants, and does it
affect other entities or stacks?

Evidence was gathered on 2026-12-13 against `main` at `0d8e043`, with scratch probes on PGlite.
Each probe was a direct `update` on the table as the holder, through the generated
`gs_test.probe`.

### 11.1 With confirmed grants: no

- After a person confirms the grants (C2-C activation), the Supabase column grants equal the
  confirmed grants' fields exactly. Every probe below is refused with `42501`.
- A static check of all 12 fixtures, with every grant confirmed, found **no create/update
  policy whose column grant exceeds its confirmed fields**. For example:
  - SiteAccess update → `note`;
  - Inspection update → `result, notes`;
  - Reservation update → none;
  - Visit update → `reason`;
  - Task update → `title`.

### 11.2 Under containment (grants still `proposed`): yes, on Supabase only

Before any grant is confirmed, which is the state of every fixture and of any app whose grants
no person has confirmed, C2-C keeps C0/C1 containment. The column grants are then
`writableColumns(e)`: every caller-settable column, regardless of the proposed grant's field
list (`grant-columns.ts`: "Without grant fields, nothing changes").

Where a write policy exists and the row is visible to the caller, the Supabase API accepts
writes that no operation exposes and no proposed grant lists:

| Pack     | Table           | Column(s) written directly             | Proposed grant fields | Today                       | If fixed via A2/B2  |
| -------- | --------------- | -------------------------------------- | --------------------- | --------------------------- | ------------------- |
| facility | `reservations`  | `starts_at`, `ends_at`, `equipment_id` | `status`              | **rows:1 (allowed)**        | —                   |
| clinic   | `visits`        | `starts_at`, `ends_at`, `clinic_id`    | `reason`              | **rows:1 (allowed)**        | —                   |
| facility | `site_accesses` | `site_id`                              | `note`                | rows:0 (blocked by cause A) | rows:1              |
| facility | `inspections`   | `site_id`                              | `result`, `notes`     | rows:0 (blocked by cause A) | rows:1 (same shape) |
| workshop | `tasks`         | `project_id`                           | `title`, `status`     | rows:0 (blocked by cause B) | rows:1              |

- **Bounds:** the policy's `with check` still bounds where a row can move. A `site_id`/`clinic_id`
  must still satisfy the scope and link checks, so a row cannot be moved to a site or project the
  caller has no right to. Within that scope, though, fields the operation never writes are
  changeable, for example rescheduling or reassigning a reservation without
  `cancelReservation`'s rules.
- **Not shown:** these probes do not show whether C3-C1 database triggers (capacity, derived
  values) still constrain such writes. R-D must test it.
- **Other stacks:** TypeScript and Laravel are **not affected**.
  - Their handlers write only an operation's declared inputs: `inputValues` in
    `runtime/write.ts` and `Engine::valuesOf` in Laravel.
  - All 17 non-held create/update operations across the fixtures have inputs within their grant's
    fields.
  - So this is a Supabase-only divergence. TS/Laravel reach each column only through the
    operations.
- **Severity:** a priority security issue under containment. It is a direct-API write path wider
  than the proposed grant and wider than the other stacks. It is not a cross-tenant or
  cross-owner leak: the row scope still holds. Existing apps generated from `main` without
  confirmed grants have it.

### 11.3 Interaction with R-A and R-B

- **A2** (rejected) would open `site_accesses.site_id`. **A1** revokes the table update and closes
  it.
- **B1** (recommended) also makes `tasks` rows visible to their owner, so under containment it
  opens `tasks.project_id`, as B2 would. Hence the constraint in §9.

### 11.4 Proposed minimal change R-D (not implemented)

- **Containment:** column grants come from what the stack already serves, not from every
  settable column. Each table gets the union of the inputs of its **non-held, table-transport**
  operations for that action, intersected with `writableColumns(e)`.
  - RPC operations need no column grant: they are `security definer`.
  - A table with no table-transport operation for an action gets no column grant for it.
  - This brings Supabase to exactly what TS/Laravel accept.
- **Confirmed grants:** unchanged. The narrowing to the confirmed fields is already correct
  (§11.1).
- **Never wider:** the result must never be wider than today's grant for any table. It can only
  narrow.
- **Tests (each probed both under containment and with grants confirmed):**
  - **Authorized success:** each table-transport operation's input columns are writable by the
    holder.
  - **Unauthorized denial:** every other settable column, including each link/tenant key
    (`site_id`, `clinic_id`, `project_id`, `equipment_id`), is refused with `42501` for the
    holder, and the other negative callers stay denied.
  - **New `field-write` cases under containment:** today they are generated only when grant
    fields are active (`security/cases.ts`).
  - **Triggers:** C3-C1 triggers still fire for the allowed columns.
  - **Historical migrations:** a new revision applied on top of a previous revision's database
    narrows the grants (`revoke insert, update` then `grant … (cols)` is already the emitted
    pattern), keeps rows, and passes the reconcile test.
  - **Cross-stack:** TS/Laravel packs unchanged and green. A parity table per operation shows
    that the columns writable on Supabase equal the operation inputs on TS/Laravel.
- **Client impact:** a generated client that wrote such a column directly breaks by design. The
  generated clients write only operation inputs, which the PR must confirm.
