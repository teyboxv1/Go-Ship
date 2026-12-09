# C2 final acceptance remediation

Branch `c2-grants`, from `58703a4` (C2-E CI evidence). Scope: the defects the C2 final acceptance audit verified (verdict CONDITIONAL GO). No C3 work, no merge, no deployment, no paid AI call. Databases used: throwaway PGlite locally, Postgres 16 in CI.

## 1. Defects and root causes

| # | Defect (audit) | Root cause | Fix |
|---|---|---|---|
| D1 | Confirming one permission locked guests and no-role users out of unrelated operations (barber: `listBarbers` 401/403 after confirming the Appointment grant), and Supabase and the own-server stacks disagreed. | `grantedRole(c, role)` was one switch per role. Once any grant named Customer, every containment policy of Customer (and every operation naming Customer) became role-checked, on every stack. | Role checks are decided per policy (`policyChecksRole`) and per operation (`operationChecksRoles`). Containment policies kept beside a grant are marked `signedIn: true`. The runtime contract carries `policy.checked` and `operation.checkRoles`, and the TypeScript and Laravel runtimes read those flags instead of re-deriving them. No grant widens: the only change is that undecided operations keep their C0/C1 access. |
| D2 | `decideManuscript` (two accepting reviews), `moveDocument` (approved transition), `saveVersion` (immutable versions) and `listSignals` (participants only) became executable when their permissions were confirmed, with the rule present only as a SQL comment. | Grant activation looked at permissions only. Nothing checked whether the operation's business rule had a compiled artifact. | `rules/unenforced.ts` lists, per operation, the rules nothing Go Ship generates enforces: `service` rules on the operation, and table rules C0 found unenforced (`invariant-unenforced`). Activation and validation hold those operations with an operation-scoped `critical-rule-unenforced` finding, whatever the grants say. |
| D3 | 66 TypeScript and 66 Laravel security cases had no runtime test (`untested`). | The generated suites had no tests for owner forgery, path-tenant isolation, role checks on lists and updates, server-field forgery on changes, guest reads or staff-only columns. | New generated tests in both suites (section 5), mapped in the manifest only where the suite contains them. |
| D5 (found during remediation) | Confirming every marketplace permission made `browseListings` live with an unfiltered read of listings for visitors and signed-in users, so draft listings became public although R1 says buyers read live listings only. | Confirmed grants were never checked against row-visibility (`rls`) rules; only C0's containment policies were. | A confirmed read that is wider than an `rls` rule (`sliceAllowed`) holds its operation with `critical-rule-unenforced`. Go Ship never narrows the person's permission itself. |
| D4 | The permission-impact preview showed only the direct operations of a grant, and could not tell "waits for a permission" from "waits for a business rule". | The preview read the grant's own operation list instead of applying the decision. | `previewDecisions` applies the submission with the same code that saves it, on the stored revision, and diffs every operation's state. Each held operation says what it waits for (`heldFor`: permission, rule or other). Web and MCP read the same service. |

## 2. Files and commits

See section 10.

## 3. Partial confirmation: authorization matrix (barber, only the Appointment-create grant confirmed)

| Caller | listBarbers before fix | after fix | createAppointment before | after |
|---|---|---|---|---|
| Guest | refused (401) | allowed (public list) | refused (401) | refused (401) |
| Signed-in, no role | refused (403) | allowed | refused | refused (403) |
| Customer | allowed | allowed | allowed | allowed |
| Barber | refused | allowed | refused | refused |

Same result on Supabase (PGlite and Postgres 16: `decisions/partial-confirmation.db.test.ts`), TypeScript and Laravel (generated `barber-partial` suite, CI). The metamorphic test (`decisions/partial-confirmation.test.ts`) confirms every permission of every sample alone and checks that no undecided operation changes its role check or the rows any caller reaches; it fails on 5 samples without the fix.

## 4. Critical-rule enforcement and hold matrix

| Operation | Rule | Enforced by Go Ship today | State after all permissions confirmed | Route / RPC / handler | Direct table path |
|---|---|---|---|---|---|
| decideManuscript | two accepting reviews (service) | no | held (`critical-rule-unenforced`) | none on any stack | status update refused for every caller |
| moveDocument | move only after approval (service) | no | held | none | state update refused |
| saveVersion | versions are immutable (service) | no | held | none | version update/delete refused, body unchanged |
| listSignals | participants only (rls, unenforced) | no | held | none | signals unreadable, insert refused |
| submitReview, sendSignal, defineState, approveVersion, pledgeSapling | rule on the operation or its table | no | held | none | — |
| reserveEquipment (facility) | INV-3 (service) | no | held once its grants are confirmed | none | — |
| browseListings (marketplace) | R1 buyers read live listings only (rls) | not by the confirmed read (wider than the rule) | held | none | no unfiltered read of listings remains |

Positive controls: authors read and submit manuscripts; editors list documents; signal rows are kept. Evidence: `rules/critical-hold.db.test.ts` (all 3 fail when the hold is switched off).

Residual (reported, not held): `createBooking` (travel INV-2), `renameTask` (workshop INV-3) and `createPost` (directory INV-1) are C0-live operations with service rules that no permission decision touches. Section 13 shows on a real database that none of them can break its rule or a security requirement, so they are deferred to C3 and not held.

## 5. Runtime tests added (TypeScript and Laravel, generated)

- guests see the rows open to guests (public lists)
- a signed-in user without a role sees the rows open to every user (the partial-confirmation regression)
- never creates a row owned by another user (owner forgery: appointments, visits, orders, reservations)
- refuses rows in another shop (create into a store or site the caller is not part of)
- another shop's user never sees or changes its rows (now also for rows that are the shop itself: stores)
- a shop's users see its rows, another shop's users never do (rows reached through a link: store offers)
- refuses users without the role (403) on lists and updates
- never takes fields only the server sets (updates and status moves)
- the owner makes the move; another shop's user cannot (reservations)
- never shows columns kept from callers (`cost_price`, `email`, `mobile`)
- never links a nested parent to another user's row (order address: section 13)
- a role holder sees its own rows, never another user's (own-row reads behind a role: section 13)

Mutation checks on the generated TypeScript runtime: removing the operation role check fails the 4 role tests; removing the tenant condition fails 11 shop tests; no longer stripping staff-only columns fails both field tests. One test, `createListing > refuses rows in another shop`, still passes without the read-side tenant condition: the create's own link check refuses it.

Local TypeScript evidence (all 13 samples and grant fixtures, the CI job's commands): every manifest test ran and passed (0 failed, 0 not executed). The audit counted 66 untested cases per own-server stack; after the acceptance gate (section 13) the count is 8, all P2. Laravel uses the same manifest mapping and mirrored tests; it runs in CI only (no PHP locally).

Remaining untested after C2 (TypeScript; Laravel mirrors it). None was changed to not-applicable. All eight are closed by the P2 follow-up (section 14):

| Severity | Sample | Case | Why it stays untested |
|---|---|---|---|
| P2 | perfume-grants | placeOrder field-write (`address_id`) | no field-write test for creates |
| P2 | barber-grants, barber-partial | confirmAppointment field-write (`barber_id`) | a status move takes no body fields; no test shows it |
| P2 | facility | cancelReservation server-field (`status`, twice) | the status has no third value to forge |
| P2 | facility | cancelReservation invalid-link (`equipment_id`) | a status move sets no link; no test shows it |
| P2 | facility | reserveEquipment, cancelReservation same-tenant-other-owner (allow) | no test shows a peer in the same shop succeeding |

## 6. Permission-impact preview (Web and MCP)

- `preview_backend_decisions` (MCP) and `POST /api/projects/[id]/backend/decisions/preview` (web) call `previewBackendDecisions`. It parses the same input as saving, checks ownership and the revision, writes nothing and makes no AI call.
- Each decision in `backend_decisions` carries `impact`: Allow, Nobody (open permissions) or Undo (decided ones). Fewer fields is previewed on demand from the field picker.
- Barber, after allowing the Appointment grant: Nobody on a Barber-table permission lists `listBarbers` (default → held) and `createAppointment` (granted → held): the transitive case the audit found.
- Workflow: `moveDocument` stays held for its rule (`heldFor: rule`) under every Allow. Facility: Nobody on the Equipment read lists `listEquipment` held for a permission only.
- English and Arabic copy: `impactAllow`, `impactNobody`, `impactUndo`, `impactNarrow`, `impactNone`, `impactUnavailable`, `heldFor_*`.
- Tests: `decisions/preview.test.ts` (Allow and Nobody equal what saving changes for every sample and permission, Undo, fewer fields, rule vs permission, stale revision, nothing stored) and the MCP test (tool equals service, nothing stored, no AI call, stale revision refused, saving changes what the preview listed).

## 7. Existing apps: security migration

`rules/critical-hold-upgrade.db.test.ts` builds revision 1 as the earlier compiler stored it (every permission confirmed, no rule holds) and deploys its migrations:

- review: an editor accepts a manuscript with no review through `decide_manuscript`.
- workflow: a version is rewritten, and a document jumps to any state.
- huddle: a participant reads another session's signal.

Upgrading the stored contract (no AI call) makes revision 2 with a flagged security update naming each newly held operation. Revision 2's migrations, applied to the same database, drop `decide_manuscript`, `move_document` and `save_version` and the policies that allowed the direct paths. Every attempt is then refused for every caller, all rows are kept, and the positive controls still work. Nothing is applied automatically. Stored contracts and applied migrations are not rewritten: the change is a new revision. The workflow and huddle packs were already refused by C0's contract-level block, so only review was deployable before.

## 8. C0, C1 and C2 regressions

- Local, whole repository: `pnpm typecheck` clean, `pnpm lint` 0 errors (7 warnings, none new), `pnpm test` 1297 of 1298 passed. The one failure is `apps/mcp-server/test/host-mode.test.ts`, which also failed locally before this work and passes in CI.
- Every C0, C1 and C2 regression suite passes, including the upgrade tests (b5.4 → current, C2-D forward migration), security mutations, privilege audits and held routes. No stored contract or applied migration was rewritten: the fixtures under `__fixtures__/` are unchanged.
- Expectations that encoded the insecure behaviour were updated, and each update is a stricter hold: `held-flows`, `activate`, `visibility` and the security-mutation survivors.

## 9. CI evidence

Run 47997265601 on `2aef398`: all four jobs passed (check, postgres, typescript, laravel).

- postgres (Postgres 16): `critical-hold.db.test.ts` (3), `critical-hold-upgrade.db.test.ts` (3), `partial-confirmation.db.test.ts` (2) and `visibility.db.test.ts` passed with the other 26 database test files.
- typescript and laravel: in each of the 13 generated samples and grant fixtures, every manifest case ran and passed. Counts are identical on both stacks: 0 failed, 0 not executed, unsupported = 99 not-applicable, 11 untested, 13 unsupported-behaviour.

## 10. Commits

- `e634ab4` C2 remediation: a partial confirmation never changes unrelated access
- `5ab131a` C2 remediation: hold operations whose critical rule nothing enforces
- `7af0275` C2 remediation: permission-impact preview for Web and MCP
- `2aef398` C2 remediation: runtime security tests for the untested high-risk cases

Commits are split by concern. Only the last one is tested as a whole: the generated runtime JSON is synced in `2aef398`.

## 11. Remaining issues

- P0: none known.
- P1: none. The three P1 test gaps are closed and the three C0-live service rules are shown unexploitable and deferred to C3 (section 13).
- P2:
  - the untested cases marked P2 in section 5 (closed after the merge: section 14);
  - the web preview UI was checked by typecheck and component wiring only, not in a browser on this branch.

## 12. Verdicts

- C2 merge: GO (section 13). Merging is not part of this work.
- C3 readiness: ready. Every operation that depends on an unenforced rule is held and named. C3's rule compiler can release them one rule at a time, each with its own evidence.

## 13. Acceptance gate

### P1 runtime test gaps (TypeScript and Laravel, generated)

| Case | Test | Negative proof (mutation on the generated TypeScript runtime) |
|---|---|---|
| perfume, perfume-grants `placeOrder` invalid-link: the order's address is another user's | `placeOrder > never links address to another user's row`: a nested address carrying B's address id (and `address_id` = B's id) is refused or makes a new address; no order points at B's address and B's address is unchanged | resolving the nested address by the forged id instead of creating it fails only this test |
| perfume-grants `getMyProfile` allowed | `getMyProfile > a role holder sees its own rows, never another user's`: two Shoppers; each sees its own profile | — |
| perfume-grants `getMyProfile` other-owner | same test: the peer's profile is not listed, and `?id=<peer>` returns nothing | replacing the own-row condition with `true` fails only this test |

No authorization bypass was found: the strict input schema already refuses smuggled ids, and the read already filters by owner. The manifest maps these cases only where the generated suite contains the tests (`security/runtime-tests.ts`, mirroring both test files), so no classification changed without an executed test.

### Legacy live operations (C3 deferral)

`rules/legacy-live.db.test.ts` deploys each sample's migration on a real database (PGlite locally, Postgres 16 in CI) and attacks the operation through its function and the table API.

| Operation | Uncompiled rule | Can the live operation break it? | Evidence | Decision |
|---|---|---|---|---|
| travel `createBooking` | INV-2 "server computes the total" (service); INV-1 "seats never negative" (transaction) | No. Callers may insert only `flight_id` and `email`; `create_booking` inserts a null total into a NOT NULL column, so every booking is refused (fail closed) until C3 writes the rule. Nothing can update `seats_left`. TypeScript and Laravel leave the handler as a TODO. | `create_booking` with no, 0 or 1 total and direct inserts refused; `seats_left = -1` refused; 0 bookings; flights still readable | defer to C3 (the operation is unusable, not unsafe) |
| directory `createPost` | INV-1 "own posts only" (service) | No. The function sets `member_id` to the caller; the insert grant is `body` only, the insert check is own, and posts have no update or delete policy. | forged `member_id` ignored; forged insert, update, delete and read of B's post refused; guests refused; positive controls pass | defer to C3 (the rule holds structurally) |
| workshop `renameTask` | INV-3 "reviewed before done" (service, on the rename) | No. A rename changes the title only; `status` is server-only; `complete_task` moves review → done only, and the only way into review (`submitReview`) is held. INV-3 is not C0-critical, so Build Check does not list it. | rename with `"status": "done"` leaves `todo`; direct status updates, completing from todo and renaming B's task refused | defer to C3 |

None is a security blocker: each rule is either enforced structurally or the operation fails closed. C3's rule compiler will add the rule's own check; no C3 work was started.

### Verification

See the gate commits and the CI run on the latest pushed commit (reported with the PR).

## 14. P2 follow-up: the eight remaining untested cases

Branch `c2-p2-coverage`, from `main` at `bfa9344` (C2 merged). Four new generated tests, in both the TypeScript and Laravel suites. The manifest (`security/runtime-tests.ts`, with `frozenColumns` and `shopWide` in `runtime-shapes.ts`) names each test only under the condition the test files use.

| Cases | Test | Mutation of the generated TypeScript runtime it catches |
|---|---|---|
| barber-grants, barber-partial `confirmAppointment` field-write (`barber_id`); facility `cancelReservation` invalid-link (`equipment_id`) and server-field (`status`, own and shop rules) | `a move sets only its own field, and never from the request`: one request per forged column, each on a fresh row, with another shop's link, another barber or new dates, plus the move's own field set to its start value. Every other column stays as it was, and the field is the move's target (or unchanged when refused). | M1: the move also writes the columns the request names; fails on both samples. M2: the move takes its field from the request. |
| perfume-grants `placeOrder` field-write (`address_id`) | `never takes address from the request`: the caller's own existing address id is sent with the order; no order points at it | M4: the order uses an address id sent with the request (this also fails `never links address to another user's row`) |
| facility `reserveEquipment` same-tenant-other-owner (allow) | `a shop's user may use rows another user of the shop added` (also generated for marketplace-sellers `createListing`) | M3: shop rows private to one member; fails both allow tests (and the overlap test) |
| facility `cancelReservation` same-tenant-other-owner (allow) | `another user of the shop may make the move` | M3 |

The move test first forged every column in one request. That hid M1 on facility: the mutated runtime wrote the start date before the end date, broke the date check and was refused as a whole. One request per column removes that mask.

No authorization defect was found. The runtime ignores a move's request body, refuses unknown keys on creates, and lets every user of a shop act on its rows where the contract says so.

Local TypeScript evidence (13 samples and grant fixtures): every manifest case ran and passed. Unsupported by kind: 99 not-applicable, 0 untested, 13 unsupported-behaviour. The CI run on the PR head is the record for Laravel.
