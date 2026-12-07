# C2 checkpoint C — enforcement of confirmed grants

Branch `c2-grants`, starting from `3d87f1f` (C2-B). Scope: confirmed, enforceable grants decide access on Supabase (RLS, column grants, database functions), in the TypeScript runtime and in the Laravel runtime. Activation is staged: nothing in the product confirms a grant before C2-E, so existing projects compile exactly as before.

## 1. Staged activation

`activateGrants` (`packages/core/src/backend/grants/activate.ts`) runs at the end of `validateContract`. An operation becomes **active** only when all of these hold:

1. C2-B's `grantReport` marks the operation `executable`. That means no secondary write, no effect or invariant hold, and every caller covered.
2. Every non-optional requirement is covered by a grant that is:
   - `confirmed`, with semantics hash and structural context unchanged;
   - enforceable, with no C2-B gap and no C2-C compile gap (§2);
   - trustworthy: confirmed by a named person, and the choice is `yes` or `narrowed`.

When an operation is active:

- its policies come from its grants;
- C0 `containAccess` keeps deciding every other operation (held and active operations are excluded from containment);
- its `unresolved-permission` / `unresolved-scope` holds are removed;
- an `ok` finding `grant-enforced` names the grants.

If no operation is active, the contract is returned unchanged. That is the case for every sample and unfamiliar fixture, and for every stored project: proposals never activate, and the derived policy grants stay `proposed`.

Field rules are checked on the whole result, and an operation that breaks one is dropped (a fixed-point loop):

- **Read fields** (`readConflicts`): every read policy of a table must return the same columns. Supabase column grants cannot tell app roles apart, so role-dependent read fields would otherwise be widened.
- **Direct writes** (`directWriteConflicts`, Supabase only): the columns a table-transport write accepts must be a subset of each grant's fields.

The ledger records **contract model 3** whenever a policy carries a `grant` (`compiledModel`). Without grants it records model 2, as before.

## 2. What one grant compiles to (`grants/compile-grant.ts`)

| Part                      | Compiled                                                                                            | Gap (grant not enforceable, operation stays held)                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Principal `role`          | That app role, always checked in `user_roles` (`has_role`), even on own rows.                       | An app role named `anon` or `@signed-in`.                                                              |
| Principal `signed-in`     | `@signed-in`: every signed-in user, no role check.                                                  | —                                                                                                      |
| Principal `anonymous`     | `anon` **and** `@signed-in` (grants combine with OR).                                               | —                                                                                                      |
| Scope `all`               | Every row, with condition slices.                                                                   | —                                                                                                      |
| Scope `own`               | The table's own owner path (`self` or `relation`).                                                  | Any other path; a cross-owner path.                                                                    |
| Scope `member`            | The canonical tenant path (`tenant_members` membership).                                            | Another path; **any `memberRole`** (§5).                                                               |
| `equals` / `in` / `state` | One policy per value combination (ORed), at most 8. Text and enum values are written as hex in RLS. | More than 8 combinations; any condition on `own` or `member` scope; `unsupported`; preconditions (C3). |
| Fields (`list`)           | `fields` on the policy (column names).                                                              | — (checked in activation, §1).                                                                         |

`Policy` gains two optional fields, `grant` and `fields`. Policies without them are C0 policies and unchanged.

## 3. Enforcement per stack

- **Supabase RLS.** One policy per grant policy. `@signed-in` maps to `authenticated` with no role check.
- **Supabase column grants** (`compile/grant-columns.ts`):
  - `hiddenColumns` = staff-only columns plus the columns no read policy's fields include;
  - `writeColumns` narrows insert and update grants to the grant fields;
  - insert and update grants are emitted separately when they differ.
- **Database functions.**
  - Row guards and new-row checks include `@signed-in` policies for any signed-in role.
  - Status moves never use `@signed-in`: only the roles that make the move.
  - Nested rows of a transactional create (order lines, address) are each checked against their table's grant create policies (`rpc-nested.ts`). The function runs as its owner, so RLS alone would not check them.
- **TypeScript and Laravel runtimes** read the same `contract.json`, data only, with no runtime code change:
  - the roles map adds `@signed-in: signed-in`;
  - a column's `staffOnly` is `hiddenColumns`;
  - an activated public query whose table has an `anon` grant policy also lists `@signed-in`, as the Supabase table API serves it.

## 4. Trusted identity

- The PostgreSQL roles (`anon`, `authenticated`) are not app roles.
- App-role membership comes only from `user_roles`. Its RLS allows a user to read their own rows and never to write them. A self-grant is tested and refused.
- Membership comes only from `tenant_members`.
- Nothing is read from the client: not a claim, a header, or a request body.
- Overlapping grants combine with OR, row by row. Field sets never widen: §1 refuses differing read columns, and write columns are the intersection the table accepts.

## 5. Held and limitations (for C2-D / C2-E)

| Item                                                          | State                                               | Why / what is needed                                                                                                                                                                                                                                |
| ------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assignReviewer` (review)                                     | **Held**, even with both grants confirmed (tested). | Its secondary write (Assignment create plus Manuscript status move in one transaction) is not generated by any engine. Unlocking it needs the effect engine; until then it stays held.                                                              |
| Membership roles (`memberRole`, owner/viewer inside a tenant) | **Unenforceable, held.**                            | `tenant_members` has no role column, by decision for this checkpoint. C2-E (or later) needs a trusted role-assignment model.                                                                                                                        |
| Sign-up role assignment                                       | Missing.                                            | A grant naming a role requires `user_roles` rows written by the server. Nothing assigns a role at sign-up yet. In a C2-C fixture, a new user without a row is refused. C2-E must design role assignment before grants are confirmed in the product. |
| Role-dependent read fields                                    | Dropped from activation.                            | A read RPC per role (or column masking by role) is not built, so a grant whose read fields differ from the table's other read policies keeps its operation held.                                                                                    |
| Conditions on own/member rows; preconditions                  | Gaps.                                               | Preconditions need C3. Combined scope and condition need runtime support on all three stacks.                                                                                                                                                       |
| Runtime operation roles vs Supabase table semantics           | Partially aligned.                                  | Supabase serves tables by RLS alone. The runtimes check the operation's roles first. Public queries are aligned (`@signed-in` added); others keep their roles.                                                                                      |
| `getSalesTotals` (perfume), `browseListings` (marketplace)    | Held.                                               | No confirmed grant covers them in the fixtures.                                                                                                                                                                                                     |
| T-SEC-2 / T-SEC-4 product checks                              | C2-D.                                               | Confirmation UI and review gates are C2-D/C2-E scope.                                                                                                                                                                                               |

## 6. C1 migrations

Grant changes go through the existing C1 deltas. The test is `migrate/grants.db.test.ts`, which runs one database through four revisions:

| Revision                | `confirm_appointment` function | Update policy | User with no role books | Barber confirms | Model |
| ----------------------- | ------------------------------ | ------------- | ----------------------- | --------------- | ----- |
| r1 C0                   | 0                              | 0             | yes                     | no              | 2     |
| r2 grants confirmed     | 1                              | 1             | no                      | yes             | 3     |
| r3 Barber grant removed | 0                              | 0             | no                      | no              | 3     |
| r4 no confirmed grant   | 0                              | 0             | yes                     | no              | 2     |

- Policies are dropped by name (`<table>_<action>_<pgrole>`) and functions by the existing RPC drop. A removed grant leaves no policy or function behind.
- r4 returns to exact C0 access: the old containment, nothing wider.

## 7. Controlled fixtures (`test-fixtures-grants.ts`, tests and CI only)

| Fixture                     | Confirms                                                                            | Active                                                              | Held                              |
| --------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------- |
| `barber-grants`             | Policy proposals + "Barber updates Appointment.status, every row".                  | `listBarbers`, `createAppointment`, `confirmAppointment` (C0 held). | —                                 |
| `perfume-grants`            | Proposals, with Customer read narrowed to `id`, `fullName`.                         | `browsePerfumes`, `placeOrder`, `getMyProfile`.                     | `getSalesTotals`.                 |
| `marketplace-grants`        | Every proposal on the seller marketplace, plus an `Offer.note` no operation writes. | All but `browseListings`.                                           | `browseListings`.                 |
| `review-grants` (unit only) | Editor creates Assignment; Editor moves Manuscript.status.                          | `decideManuscript`.                                                 | `assignReviewer`, `listAssigned`. |

The first three are emitted and run in CI on all three stacks (`scripts/backend-samples/emit*.ts`), next to the C0 samples.

## 8. Generated artifacts

The 966 artifacts (13 samples × 3 stacks: files, policies, operations, validation, phases and holds) were compared with the C2-A baseline. Exactly 16 differ: the shared TypeScript and Laravel test templates (`tests/backend.test.ts`, `tests/Feature/BackendContractTest.php`), in one place each. The double-booking test now books the second time as another user created like the first (`shopUser(op, 'overlap')`) instead of the fixed user B. Under grants, that user must hold the operation's role. In C0 packs no role is granted, so the behaviour is the same. All policies, SQL, contracts, validation, holds and phases are byte-identical.

## 9. Evidence

The results are recorded in the C2-C acceptance report. They cover:

- unit tests: `grants/activate.test.ts`, `grants/activate-checks.test.ts`, `grants/compile-grant.test.ts`;
- real-database tests: `security-grants.db.test.ts`, `migrate/grants.db.test.ts`, on PGlite locally and Postgres 16 in CI;
- the generated TypeScript, Laravel and pgTAP suites of the three fixtures;
- targeted mutations K1–K18.

### Targeted mutations

Each mutation was applied alone. The runner then ran the grant tests and both C2-C database tests (PGlite) and restored the file byte for byte.

| #   | Mutation                                              | Result                                                                                                                                                                                                                       |
| --- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1  | Grant roles not checked in `user_roles`               | Killed (DB: a user with no role books)                                                                                                                                                                                       |
| K2  | A signed-in grant also serves signed-out visitors     | Killed                                                                                                                                                                                                                       |
| K3  | Grant read fields not hidden                          | Killed (DB: email/mobile returned)                                                                                                                                                                                           |
| K4  | Nested rows not checked against grants                | Killed (unit)                                                                                                                                                                                                                |
| K5  | Direct writes not narrowed to grant fields            | Killed (DB: `Offer.note` written)                                                                                                                                                                                            |
| K6  | Activation ignores trust (who, choice)                | Killed                                                                                                                                                                                                                       |
| K7  | Proposed grants activate (status filter removed)      | Survived, **equivalent**: the operation is `executable` only when C2-B covers each need with confirmed, enforceable grants, and a stale grant on the same need holds the operation (tested). The filter is defence in depth. |
| K8  | A membership role treated as enforceable              | Killed                                                                                                                                                                                                                       |
| K9  | Conditions on own/tenant rows compiled (dropped)      | Killed                                                                                                                                                                                                                       |
| K10 | A status move open to an "every signed-in user" grant | Killed (after adding `activate-checks.test.ts`)                                                                                                                                                                              |
| K11 | Read-field conflicts ignored                          | Killed (after adding `activate-checks.test.ts`)                                                                                                                                                                              |
| K12 | Direct-write conflicts ignored                        | Killed (after adding `activate-checks.test.ts`)                                                                                                                                                                              |
| K13 | Grant text written as a quoted literal                | Killed                                                                                                                                                                                                                       |
| K14 | Non-executable operations activate (secondary write)  | Killed (`assignReviewer` stays held)                                                                                                                                                                                         |
| K15 | `own` not limited to the owner path                   | Killed                                                                                                                                                                                                                       |
| K16 | `member` not limited to the tenant path               | Killed                                                                                                                                                                                                                       |
| K17 | C0 policies kept for activated operations             | Killed (DB)                                                                                                                                                                                                                  |
| K18 | An app role named like a Go Ship caller accepted      | Killed                                                                                                                                                                                                                       |

K4 is killed by a unit test of the generated SQL only. No fixture gives a nested-row grant that refuses a row the caller can write, so the database test proves the positive path (an order with its lines and address) and the role refusal.
