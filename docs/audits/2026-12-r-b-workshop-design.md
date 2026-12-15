# R-B — workshop ownership through `projects`: revised security design (for approval)

Status: **design only, not implemented.** This revises plan §3 B / §9.2 (`2026-12-c3-policy-remediation-plan.md`). It is checked against main at `bb63ffd`, where R-C (#22) and R-D (#23) are merged.

## 1. What changed since the plan

| Plan assumption | On main `bb63ffd` |
|---|---|
| 14 ledger entries, of which R-B retires 11 (W1, W2, W4–W12) | W3 was retired by R-C. W5 (`P-Review.create`) is now `notExecuted`: submitReview is held, and R-D removed every insert privilege on `reviews`. **R-B can retire 6 case ids (W1, W2, W4, W6, W7, W8) and the 4 pgTAP owner-sees lines (W9–W12).** That takes workshop from 10 to 0 `KNOWN GAP` lines; facility keeps 2 (R-A). W5 stays `notExecuted`. |
| R-B must carry the R-D narrowing, or wait for R-D (§11.3) | Satisfied. R-D is merged. `tasks` grants `insert (project_id, title)`, `update (title)` and `delete`. `project_id` cannot be updated, so making tasks visible opens no re-parenting path. |
| Helpers live in `public` like `has_role` | **Revised:** they live in a schema the API does not expose (§3). |
| Which packs are affected | A scan of all 24 emitted Supabase packs finds that only `workshop-typed` has an ownership chain through a table its callers cannot read (`projects`: RLS on, no policy). The `clinic` (`visits`) and `perfume` (`orders`) chains pass through tables the owner can read. |

## 2. Root cause (unchanged)

The ownership predicates on `tasks`, `reviews`, `invoices` and `invoice_lines` are subqueries through `public.projects`. They run under the caller's own RLS. `projects` has RLS enabled and no policy, so the subquery sees no row and every owner check is false, even for the owner. This **fails closed**: owners are refused and nobody else gains access.

## 3. Proposed design (minimum)

**Ownership helpers.** For each hop of a relation-owned chain whose root owner table the caller cannot read, generate one `security definer` boolean helper. It resolves the whole chain inside the function, so no intermediate table's RLS decides ownership:

```sql
create schema if not exists goship_private;
revoke all on schema goship_private from public, anon;
grant usage on schema goship_private to authenticated;

create or replace function goship_private.owns_project(project_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."projects" p
                  where p.id = owns_project.project_id and p."member_id" = (select auth.uid()))
$$;
create or replace function goship_private.owns_task(task_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."tasks" t join public."projects" p on p.id = t."project_id"
                  where t.id = owns_task.task_id and p."member_id" = (select auth.uid()))
$$;
create or replace function goship_private.owns_invoice(invoice_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."invoices" i join public."projects" p on p.id = i."project_id"
                  where i.id = owns_invoice.invoice_id and p."member_id" = (select auth.uid()))
$$;
revoke all on function goship_private.owns_project(uuid), goship_private.owns_task(uuid),
  goship_private.owns_invoice(uuid) from public, anon;
grant execute on function goship_private.owns_project(uuid), goship_private.owns_task(uuid),
  goship_private.owns_invoice(uuid) to authenticated;
```

**Policies.** Only the predicate changes; the commands, roles and `with check` clauses stay as they are:

| Table | Policies | New predicate |
|---|---|---|
| tasks | read, create, update, delete | `goship_private.owns_project("tasks"."project_id")` |
| invoices | read, create | `goship_private.owns_project("invoices"."project_id")` |
| reviews | read, create | `goship_private.owns_task("reviews"."task_id")` |
| invoice_lines | read, create | `goship_private.owns_invoice("invoice_lines"."invoice_id")` |
| projects | none (stays deny-all) | — |

**What does not change:**
- Column grants (R-D).
- Table-level `revoke`s.
- RPC bodies: `rename_task`, `complete_task`, `create_invoice` and `open_invoice` already run as definer and see `projects`. Leaving them alone keeps the R-C ownership mutant (`direct-rpc-mutation.db.test.ts`) valid unchanged.
- Holds and grant status.

### How each requirement is met

| Requirement | How |
|---|---|
| Trusted identity | `auth.uid()` is read from the verified JWT inside the function. The helpers take **no user parameter**, so a caller can only ask about themselves. |
| Ownership through the project relationship | The chain comes from the contract's `owner.path` (`Task.project → Project.memberId`, `Review.task → Task → Project`, `InvoiceLine.invoice → Invoice → Project`), the same AST that builds today's predicates. |
| No general SELECT on projects | `projects` gets no policy. A direct `select` on `projects` stays at 0 rows for everyone (asserted). |
| No information through arbitrary invocation | The helpers live in `goship_private`. PostgREST serves only its configured schemas (by default `public` and `graphql_public`), so `/rpc` cannot reach them. Whether pg_graphql reflects a schema the role has `USAGE` on is **not assumed**: the R-B PR must test it, and if needed mark the schema with a pg_graphql exclusion comment or expose nothing through it. Even if called, each returns one boolean that is true only for the caller's own row. A missing id and another user's id both return false, so it is no existence oracle. Nothing returns a column. |
| R-D column restrictions | No grant line changes. Newly visible owner rows can be written only in the R-D columns (`tasks.title` update; `tasks.project_id` and `title` on insert, checked by `owns_project`). |
| takeSeat and other holds stay unavailable | The helpers release nothing. `takeSeat` (linked-row-unreadable) and `submitReview` (effect-unsupported) stay held: no `take_seat`/`submit_review` function, no insert privilege on `seat_takings`/`reviews` (asserted). The `seats` policies are untouched. |
| New and historical apps | New apps get the helpers in their baseline. Existing apps get them through the next generated revision delta (§5). |

## 4. Access matrix (workshop-typed, Supabase)

Callers:
- **A** is a Member who owns project P1, task T1, invoice I1 and review R1.
- **B** is another Member who owns P2 and T2.
- **N** is signed in with no role.
- **G** is a guest.

"Before" is main `bb63ffd`, as observed by the generated suite. "After" is the expected result, which must be proven in the R-B PR.

| Probe | A before | A after | B on A's rows (after) | N / G (after) |
|---|---|---|---|---|
| `select` tasks (listTasks) | 0 rows (W1, W9) | T1 only | 0 rows | 0 rows |
| `insert` task into P1 (createTask) | refused 42501 (W2) | rows:1 | into P1: refused (RLS) | refused |
| `update tasks set title` on T1 (frobTask) | rows:0 | rows:1 | rows:0 | refused / 0 rows |
| `update tasks set project_id` | refused (R-D) | refused (R-D) | refused | refused |
| `delete` T1 (removeTask) | rows:0 (W4) | rows:1 | rows:0 | refused |
| `rename_task` / `complete_task` on T1 | allowed (definer) | unchanged | refused (R-C oracle) | refused |
| `select` reviews / invoices / invoice_lines | 0 rows (W6–W8, W10–W12) | own only | 0 rows | 0 rows |
| `insert` into reviews | refused (no grant) | refused (no grant; submitReview held) | refused | refused |
| `insert` into seat_takings, call `take_seat` | refused / no function | unchanged | unchanged | unchanged |
| `select` projects | 0 rows | **0 rows** | 0 rows | 0 rows |
| call `goship_private.owns_project` via `/rpc` (and GraphQL) | — | not exposed (to be proven) | not exposed | not exposed |

## 5. Migration safety

- **Delivery:** a new generated revision. No historical migration is edited. Every statement is idempotent: `create schema if not exists`, `create or replace function`, `drop policy if exists`/`create policy`, `revoke`/`grant`.
- **Data:** none touched. No table, column or constraint changes. Row counts are asserted before and after.
- **Existing apps:** today they fail closed, so there is no exposure to clean up. After the revision, owners see and write exactly their own-scope rows, and nobody else gains anything.
- **Rollback:** the generated rollback never re-creates policies or functions (R-D §9.2). After a rollback the helper-based policies stay. That is acceptable: they admit only the confirmed own-scope rows, and the old predicate admitted nothing. Recovery notes must say so.
- **Ledger:** W1, W2, W4 and W6–W8 leave `known-gaps.ts` in the same PR, with the exact both-ways match. W5 stays `notExecuted`, and facility F1/F2 stay.
- **Other packs:** none change. A test asserts that every non-workshop migration is byte-identical.
- **Alternative not chosen:** helpers for *every* relation hop (clinic, perfume too) would make ownership independent of intermediate read policies everywhere, but it changes 5 more packs' policies. It is recorded as a possible later hardening.

## 6. Tests required in the R-B PR (PostgreSQL 16 in CI)

- **Positive:** A reads, creates, frobs and deletes own tasks; reads own reviews, invoices and invoice lines.
- **Negative:** G and N for every probe; a direct `select` on projects returns 0 rows; `project_id` is never updatable; no insert into reviews or seat_takings; `take_seat`/`submit_review` are absent.
- **Cross-user:** B on every A row, both read and write. A inserting a task into P2, and an invoice line on B's invoice, are both refused.
- **Mutations (must fail):**
  - a helper that ignores `auth.uid()` (`true`);
  - a helper taking a user parameter;
  - helpers in `public` (the API can call them);
  - an owner SELECT policy on `projects` (B2): caught by the 0-row assertion;
  - `owns_task` skipping the project hop.
- **Upgrade:** main's own pre-R-B workshop migration (fixture, as in R-D's legacy test) is upgraded through the delta. Check before and after effective privileges and row counts, then rollback and re-apply.
- **Regression:** every R-D and R-C regression test stays green, and `heldOperations(workshop)` is still exactly `{submitReview, takeSeat}`.

## 7. Recommendation

**GO for implementation after approval of this design.** **NO-GO** for B2 (an owner SELECT policy on projects) and for helpers in `public`.
