# R-B: workshop ownership through an unreadable table (implementation record)

Approved design: `docs/audits/2026-12-r-b-workshop-design.md` (PR #20, commit `7d1b845`). Baseline: main `2d4aa8b`.

## 1. Problem

The own-scope policies of `tasks`, `reviews`, `invoices` and `invoice_lines` checked ownership with a subquery on
`public.projects`. That subquery runs under the caller's row-level security, and `projects` has no policy for the
caller. So it never found a row, and even the owner was refused. This failed closed: nobody else gained anything.

## 2. Change

- `compile/owner-helpers.ts` (new). A policy uses an ownership helper only when two things hold: the entity is owned
  through a parent, and the chain's owner table has no read policy. The helper resolves the chain as the table owner.
  - Schema: `goship_private`. The API does not serve it, and only `authenticated` has `usage`.
  - One helper per parent, e.g. `owns_project(id uuid)`. Each helper is `language sql stable security definer set
    search_path = ''`. It uses schema-qualified names only and has no dynamic SQL. It takes no user parameter; it
    asks `auth.uid()`.
  - Each helper returns one boolean about the caller: a missing row and another user's row both give false.
  - `execute` is revoked from public, anon and authenticated, then granted to `authenticated` only.
- `compile/rls.ts`: own-scope table policies call `policyOwnExpr`, which is the helper when it applies and the
  unchanged `ownExpr` otherwise. `ownExpr` moved to `compile/own-expr.ts` (re-exported) to avoid an import cycle.
- Some things use the plain predicate and are unchanged:
  - database functions (`rpc-guards.ts`; they already run as definer);
  - the TypeScript runtime contract;
  - link checks;
  - column grants;
  - holds.
- `projects` stays deny-all.

## 3. Scope (generated packs vs main `2d4aa8b`)

| Stack | Changed files |
|---|---|
| Supabase | `workshop-typed.migration.sql`: the schema, three helpers, and 10 policies with new predicates. The two workshop known-gap lists are no longer emitted. |
| TypeScript, Laravel | none |

The other 23 Supabase packs, every security test, manifest and grant, and the holds (`submitReview`, `takeSeat`) are
all byte-identical. `owner-helpers.test.ts` asserts that no other sample, plain or typed, gets a helper.

## 4. Access matrix (as the real API roles, `compile/owner-helpers.db.test.ts`)

Callers: A owns project PA; B owns project PB; N is signed in, has no role and owns nothing; G is the guest.

| Probe | Before (main) | After |
|---|---|---|
| A and B read their own tasks, reviews, invoices and invoice lines | 0 rows | own rows only |
| B reads A's rows; N and G read anything | 0 rows | 0 rows |
| A creates a task in PA / updates its title / deletes one | refused / 0 / 0 | 1 / 1 / 1 |
| A creates a task in PB; N or G creates one in PA | refused | refused |
| B updates or deletes A's task | 0 rows | 0 rows |
| A sets `status` or `project_id`; inserts a review or invoice; adds a line to B's invoice; updates projects | refused | refused |
| anyone selects projects | 0 rows | 0 rows |
| `owns_project`/`owns_task`/`owns_invoice` called directly | no function | A: true on own; B: false; missing: false; G: permission denied |

The workshop policies have no role check, before or after: Member is open to every signed-in user. So N is refused
because it owns nothing, not because it lacks a role. R-B keeps every role check as it was.

## 5. Mutations (each caught by a named check)

1. A helper that ignores `auth.uid()`: caught by `read:tasks:other` and `call:other-project`.
2. A helper with a user parameter: caught by `catalog:helpers`.
3. Helpers in `public`: caught by `catalog:exposed` and `catalog:helpers`.
4. An owner SELECT policy on projects (B2): caught by `read:projects:*`.
5. `owns_task` without the project hop: caught by `read:reviews:other` and `call:other-task`.

## 6. Migration safety (`compile/owner-helpers-upgrade.db.test.ts`)

The test starts from main's own workshop migration (`__fixtures__/r-b-main`, SHA-256 in its README) with rows. It
then applies the r2 delta, rolls it back and re-applies it.

- After the first delta, and again after the second, the matrix holds.
- Row counts are unchanged.
- The effective INSERT/UPDATE rights of anon and authenticated, and PUBLIC writes, are identical to main's.
- The rollback moves the ledger back to r1 and re-creates nothing, so the helper policies stay.
- That is the safe state: they admit only the owner's rows, and the recovery notes already say every policy and
  function is the new revision's.
- No historical migration was edited.

## 7. Ledger

| Count | Before R-B | After R-B |
|---|---|---|
| Executed known-gap case IDs | 8 (6 workshop, 2 facility) | 2 (facility) |
| Not-executed case IDs | 1 (workshop Review.create) | 1 (unchanged) |
| KNOWN GAP assertion lines | 12 (10 workshop, 2 facility) | 2 (facility) |

Assertion lines are the six case IDs plus the four "the owner sees their own …" pgTAP tests. The R-D probe that
recorded gap B (`direct-columns-probes.db.test.ts`) now expects the owner's update to reach its row.

## 8. Limitations

- **pg_graphql is not run in CI.** Plain Postgres has no pg_graphql. What its docs say:
  - it reflects schemas through the API `search_path` *and* privileges;
  - stable functions returning scalars become query fields;
  - there is no directive to hide a schema or function.

  `goship_private` is on no API role's search path, so the tests prove the conditions rather than run pg_graphql:
  - the guest has no `usage`;
  - no `owns_*` function exists outside `goship_private`;
  - the schema holds no relation, and `authenticated` cannot create in it.

  Worst case: a project reconfigured to expose the schema would offer `ownsProject(id)` to signed-in users. That
  returns a boolean about the caller's own rows, which the caller can already read.
- **PostgREST** serves only its configured schemas (Supabase default `public`). This was not exercised against a
  live PostgREST.
- **Ownership through readable intermediate tables keeps the plain predicate**, e.g. clinic and perfume. Hardening
  those with helpers would change five more packs; that is recorded in the design as possible later work.
