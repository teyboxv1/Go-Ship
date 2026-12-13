# R-D — Supabase direct-write column permissions

Date: 2026-12-13. Branch `r-d-column-permissions`, from `main` at `0d8e043` (C3-D1 merged). It does not depend on PR #20, #21 or #22.
Status: implementation PR, **not merged**. Merging needs explicit approval.

## 1. The finding

On `main`, a generated Supabase migration granted `authenticated` INSERT and UPDATE on **every caller-settable column of every table** (`writableColumns`: every non-id, non-server-only, non-owner column). That happened while grants were still proposed, under containment. Confirmed grants narrowed this only to the grant's field list, never to what an operation accepts. Row-level policies decided *which rows*, but nothing decided *which columns* beyond that.

Direct `insert`/`update` statements could therefore set fields that no operation lets the caller set:

- move a reservation's or a visit's time;
- re-point a visit to another clinic;
- re-point a task to another project;
- change an access or inspection's site;
- create rows behind a held operation, such as offers, workshop reviews or seat takings;
- create rows that only a database function may create, such as perfume orders.

**Correction to PR #20 §11.2.** That section said that every non-held create/update operation's inputs fall inside its grant fields. The check behind it read `o.inputs`, which does not exist, so it was vacuous. The field is `o.input`. The correct inventory of non-held table-transport writes is short (§3), and every other column was over-granted.

## 2. The rule

`compile/direct-columns.ts` adds `directWriteColumns(c, entity, action)`. A column is writable directly only if all of these hold:

1. A **non-held** operation with transport `table`, effect `create`/`update` and this target entity declares it as an input (`o.input`).
2. It is **also** inside `writeColumns`, the confirmed-grant field list. A proposed grant never adds a field, and with no confirmed grant the containment default applies (it is narrowed by rule 1).
3. It is not `id`, not server-only, not the self-owner column, and not server-controlled (`serverControlledColumns`: C3-C1 trigger-maintained counters and similar).

4. **Per actor, never the union.** Every role that a write policy of the table admits must have its own direct operation accepting the column. Every signed-in user is the one database role `authenticated`, so a column grant reaches everyone the row policies admit. A union of inputs would let one role set another role's fields. A direct operation whose own inputs then cannot all be granted is **held** with `direct-fields-unenforced` (`validate/direct-fields.ts`, the last validation step, Supabase only), never left live and refused. This complements the C2 rule (`grant-fields-unenforced`), which compares *grant fields*. This rule compares *operation inputs*, which differ even when the grants agree. No shipped pack is affected (§9.1).

Operations that use the `rpc` (security definer function), `edge` or `http` transport need no column grant, so they open nothing directly. A revoked grant leaves the operation held, so it opens nothing either.

Only `grantsFor` in `compile/rls.ts` uses the new rule. Policy SQL, `linkCheckSql`, the security oracle and the C2 grant activation still use `writeColumns`, so **no policy, function, trigger or revoke statement changes**. The migration keeps:

```sql
revoke insert, update on <table> from anon, authenticated;
```

before the column grants. That table-level revoke also removes earlier column grants, which is what narrows an existing database (§6).

`pgtap-surface.ts` `tableStatement` takes a trailing `attempt` flag. Deny-expected and held-operation probes still write the full grant-level column list, so every negative case is generated **byte-identically to main**. Allow-expected probes write only the direct columns.

## 3. What stays writable (12 sample applications, both grant states)

| App | Direct write after R-D (same in proposed and confirmed) | Operation |
|---|---|---|
| clinic | `visits` update `reason` · `reviews` insert `visit_id, stars, comment` | changeVisitReason, addReview |
| review | `manuscripts` insert `title, abstract` | submitManuscript |
| facility | `site_accesses` update `note` · `inspections` update `result, notes` | grantAccess, recordInspection |
| workshop | `tasks` insert `project_id, title` · `tasks` update `title` | createTask, frobTask |
| barber, travel, perfume, marketplace, coffee, huddle, workflow, grove | nothing (all writes go through functions or are held) | — |

Grant fixtures: `marketplace-grants` and `marketplace-sellers` keep `listings`/`stores` updates through updateListing/updateStore.

### Before/after access matrix (`authenticated`, from each generated migration; `anon` has no write grant before or after)

Each cell reads `table: insert columns / update columns`; `—` means none.

| App | State | Direct-write columns on main (table: insert / update) | After R-D |
|---|---|---|---|
| barber | proposed | appointments: barber_id starts_at ends_at / barber_id starts_at ends_at; barbers: name / name | none |
| barber | confirmed | appointments: barber_id starts_at ends_at / barber_id starts_at ends_at; barbers: name / name | none |
| travel | proposed | bookings: flight_id email / flight_id email; flights: origin destination depart_date price seats_left / origin destination depart_date price seats_left | none |
| travel | confirmed | bookings: flight_id email / flight_id email; flights: origin destination depart_date price / origin destination depart_date price | none |
| perfume | proposed | addresses: city street / city street; customers: full_name email mobile / full_name email mobile; order_items: order_id perfume_id quantity / order_id perfume_id quantity; orders: address_id / address_id; perfume_tags: perfume_id tag_id / perfume_id tag_id; perfumes: name price published cost_price / name price published cost_price; tags: label / label | none |
| perfume | confirmed | addresses: city street / city street; customers: full_name email mobile / full_name email mobile; order_items: perfume_id quantity / order_id perfume_id quantity; orders: — / address_id; perfume_tags: perfume_id tag_id / perfume_id tag_id; perfumes: name price published cost_price / name price published cost_price; tags: label / label | none |
| marketplace | proposed | listings: title price store_id / title price store_id; offers: listing_id amount / listing_id amount; stores: name / name | none |
| marketplace | confirmed | listings: title price store_id / title price store_id; offers: listing_id amount / listing_id amount; stores: name / name | none |
| coffee | proposed | customers: name email / name email; menu_items: name price category / name price category; order_lines: order_id menu_item_id quantity / order_id menu_item_id quantity | none |
| coffee | confirmed | customers: name email / name email; menu_items: name price category / name price category; order_lines: order_id menu_item_id quantity / order_id menu_item_id quantity | none |
| clinic | proposed | clinics: name / name; reviews: visit_id stars comment / visit_id stars comment; visits: clinic_id starts_at ends_at reason / clinic_id starts_at ends_at reason | reviews: visit_id stars comment / —; visits: — / reason |
| clinic | confirmed | clinics: name / name; reviews: visit_id stars comment / visit_id stars comment; visits: clinic_id starts_at ends_at reason / reason | reviews: visit_id stars comment / —; visits: — / reason |
| review | proposed | assignments: manuscript_id due_at / manuscript_id due_at; evidence_files: review_id url / review_id url; manuscripts: title abstract / title abstract; reviews: manuscript_id verdict comments score / manuscript_id verdict comments score | manuscripts: title abstract / — |
| review | confirmed | assignments: manuscript_id due_at / manuscript_id due_at; evidence_files: review_id url / review_id url; manuscripts: title abstract / title abstract; reviews: manuscript_id verdict comments score / manuscript_id verdict comments score | manuscripts: title abstract / — |
| huddle | proposed | presences: session_id joined_at / session_id joined_at; rooms: name / name; sessions: room_id ends_at / room_id ends_at; signals: session_id kind payload / session_id kind payload | none |
| huddle | confirmed | presences: session_id joined_at / session_id joined_at; rooms: name / name; sessions: room_id ends_at / room_id ends_at; signals: session_id kind payload / session_id kind payload | none |
| workflow | proposed | approvals: version_id decision / version_id decision; document_versions: document_id body number / document_id body number; documents: title workflow_id state / title workflow_id state; workflow_states: workflow_id name position / workflow_id name position; workflows: name / name | none |
| workflow | confirmed | approvals: version_id decision / version_id decision; document_versions: document_id body number / document_id body number; documents: title workflow_id state / title workflow_id state; workflow_states: workflow_id name position / workflow_id name position; workflows: name / name | none |
| grove | proposed | groves: name / name; pledges: sapling_id since / sapling_id since; saplings: grove_id species planted_on / grove_id species planted_on | none |
| grove | confirmed | groves: name / name; pledges: sapling_id since / sapling_id since; saplings: grove_id species planted_on / grove_id species planted_on | none |
| facility | proposed | equipments: name site_id / name site_id; inspections: result notes site_id / result notes site_id; reservations: equipment_id starts_at ends_at / equipment_id starts_at ends_at; site_accesses: note site_id / note site_id; sites: name / name | inspections: — / result notes; site_accesses: — / note |
| facility | confirmed | equipments: name site_id / name site_id; inspections: result notes site_id / result notes; reservations: equipment_id starts_at ends_at / —; site_accesses: note site_id / note; sites: name / name | inspections: — / result notes; site_accesses: — / note |
| workshop | proposed | invoice_lines: invoice_id amount / invoice_id amount; invoices: project_id note / project_id note; projects: name / name; reviews: task_id verdict / task_id verdict; seat_takings: seat_id / seat_id; seats: project_id / project_id; tasks: project_id title / project_id title | tasks: project_id title / title |
| workshop | confirmed | invoice_lines: amount / invoice_id amount; invoices: project_id note / project_id note; projects: name / name; reviews: task_id verdict / task_id verdict; seat_takings: seat_id / seat_id; seats: project_id / project_id; tasks: project_id title / title | tasks: project_id title / title |

## 4. Requested security matrix — where each item is proven

All of these run as the real `authenticated` role, using the generated `gs_test.probe` (which sets the role and JWT claims and rolls back). They run against the generated migration, in **both** the proposed and the all-confirmed grant state, on PGlite (core `test`) and on PostgreSQL 16 in CI (`TEST_DATABASE_URL`, `db` job). Locally they also ran on PostgreSQL 18.

| Requirement | Test |
|---|---|
| Facility: declared `note`/`result, notes` updates succeed; `starts_at`, `ends_at`, `equipment_id`, `site_id` refused (42501); `status` only via `cancel_reservation` | `direct-columns-probes.db.test.ts` › facility |
| Clinic: `reason` writable; `starts_at`, `ends_at`, `clinic_id` refused; no direct insert into `visits` (bookVisit is a function) | › clinic |
| Workshop: `project_id` refused; `title`/createTask succeed; another owner's task still rows:0 (ownership kept); `take_seat` absent and `seat_takings` insert refused (takeSeat held); `seats.left` refused | › workshop |
| INSERT / UPDATE with undeclared columns denied | probes (`status` on insert, mixed `set` lists) and the matrix |
| Broad table-level privilege cannot bypass | matrix asserts no table-level INSERT/UPDATE for `authenticated` or `anon` in all 24 states; a mutation adds one and is caught |
| Revoked grants keep no write surface | `barber-revoked` fixture: zero INSERT/UPDATE column privileges (probes) plus `directWriteColumns` unit test |
| Direct RPCs cannot bypass column protections | `cancel_reservation` with an extra `startsAt` key: `starts_at` unchanged (`rows:1;same`). Functions are unchanged by R-D (byte-identical bodies). |
| Triggers cannot introduce unauthorized side effects | no trigger changed. Server-controlled columns (trigger-maintained counters) are excluded from grants and probed (`seats.left`). |
| Existing permitted operations keep working | positive probes above, plus the unchanged generated pgTAP security suites (24 of them, every assertion passes or matches the ledger) |
| Exact write surface for all 12 apps × 2 states | `direct-columns-matrix.db.test.ts`: the catalog (`information_schema.column_privileges`) equals an expectation stated from the contract, not from the compiler |
| Deliberate permission-widening mutations | `direct-columns-mutation.db.test.ts`: a table-level UPDATE grant, one undeclared column re-granted (`site_accesses.site_id`), and the whole pre-R-D rule restored. Each is detected by the matrix, and the widened write succeeds (`rows:1`), which proves the probes would see it. |
| Existing application upgrade | matrix › r1 baseline, plus main's wider grants, then the generated r1 → r2 delta: the catalog equals the R-D surface and the ledger is at r2 |

To read the facility and workshop declared writes as success (`rows:1`), the probes add, **in the test database only**, the read policy whose absence is the known gap (causes A/B, PR #20). Without that policy the same declared write is `rows:0`, and that is asserted too. No SELECT policy is added to any generated migration.

## 5. Generated security cases that change

The negative cases and their statements are unchanged. Eleven allow-expected cases can no longer be generated, because the only path they used was a direct write that R-D closes. They become `unsupported`, with the reason "a new row needs …, which this caller may not set":

| Pack | Case | Why it existed on main |
|---|---|---|
| marketplace-grants | G-556c151c/allowed, G-bcf3c7fb/allowed, G-bcf3c7fb/same-tenant-other-owner | direct insert into `offers`; makeOffer is held (linked-row-unreadable) |
| marketplace-sellers | P-Offer.create.Buyer.own/allowed, P-Offer.create.Buyer.tenant/allowed, P-Offer.create.Buyer.tenant/same-tenant-other-owner | same |
| perfume | P-Order.create.Shopper.own/allowed, P-Address.create.Shopper.own/allowed | orders and addresses are created by placeOrder (function); there is no table operation |
| review-typed | P-Review.create.Reviewer.own/allowed | submitReview is held |
| workshop-typed | P-Review.create.Member.own/allowed | submitReview is held (see §7) |

Plan counts: marketplace-grants 56 → 53, marketplace-sellers 56 → 53, perfume 29 → 27, review-typed 18 → 17, workshop-typed 54 → 53.

In `clinic`/`clinic-typed` `test.sql`, the P-Visit.update allowed probe now updates `reason` instead of `clinic_id`.

## 6. Effects on new and existing applications

- **New applications:** the generated migration grants only §3. TypeScript and Laravel packs are byte-identical to main (all samples and fixtures emitted and compared).
- **Existing Supabase applications:** a deployed database keeps its wider grants until it applies its next generated revision. The baseline is ledgered and does nothing on a database already at that revision. The next delta re-applies the access section: the table-level `revoke insert, update` removes the old column grants, then the narrow grants are applied. This is proven on a real database (§4, upgrade row). Row data is untouched: there is no schema change. Nothing is pushed to any deployed database by this PR.
- **Migration files:** only `grant insert (…)`/`grant update (…)` lines change across all packs. That is 86 insert and 3 update lines removed, and 4 insert and 9 update lines added (narrowed). There are no policy, function, revoke or trigger changes. Historical migrations and rollbacks are untouched.
- **Supabase snapshot** (`supabase-snapshot.test.ts.snap`): only grant lines change (40 removed, 4 added).

## 7. Known-gap ledger: one entry no longer executes (decision for review)

`workshop-typed P-Review.create.Member.own/allowed` was a ledgered known gap: it failed on main because `reviews` had no read policy. After R-D it **cannot run at all**, because its only path, a direct insert into `reviews`, is closed (submitReview is held).

It is **not verified and not fixed**. It is moved, explicitly, from `cases` to a new `notExecuted` list in `security/known-gaps.ts`, with its exact reason. `pgtap-security.db.test.ts` asserts that it is still generated as `unsupported` with exactly that reason. If a later change makes it executable again, the test fails and the entry must come back to `cases`.

No other ledger entry changes. Executed KNOWN GAP count on main: 14 → 13 here.

PR #22 (R-C) edits the same file for a different entry, so a small textual merge is expected when both land.

## 8. Existing tests whose expectations change (and why each is intended)

Each of these tests asserted that a direct table write **succeeded** through a path R-D closes: an operation that is a database function, or one that is held. No negative assertion was removed. Where a test was really checking a database-side guard behind the grant (a trigger or a linked-row `WITH CHECK`), it now first asserts the privilege refusal. It then re-adds main's grant **in that test database only** and asserts that the guard still refuses (defence in depth).

| Test | Before | After |
|---|---|---|
| `security-bypass` (barber, marketplace) | the table insert "as the function would" succeeded | refused by privilege (`createAppointment`, `createListing` are functions) |
| `security-bypass` (perfume), `rules/legacy-stock` | "own address alone (grant allows it)" succeeded | refused (only placeOrder, a function or held, uses the Address grant) |
| `security-grants` › offers | a buyer's direct offer succeeded with a read rule added | refused by privilege (makeOffer held). With main's grant re-added: live allowed, draft, `note` and no-role refused, as before. |
| `security-links` › equipment, address | direct reservation and order inserts: own allowed, other's refused | both refused by privilege. With main's grant re-added, the linked-row check still refuses the other shop's or user's row. |
| `invariants/trusted-write` | INV-1 trigger refused the direct order line | privilege refuses first. With main's grant re-added, INV-1 still refuses. |
| `preconditions/review`, `preconditions/mutation` | INV-5 trigger refused the direct review, and the mutant without the trigger was detected | privilege refuses first. The trigger test and mutant now run with main's grant re-added, so the mutant is still detected. |
| `migrate/grants` (r1 → r9 delta chain) | customer table insert Y in r1, r2, r7, r8 | `-` in every revision (a real chain of deltas on one database) |
| `rules/critical-hold-upgrade` › workflow | r1 "vulnerable before": rewrite and state jump | the jump is already refused at r1 (moveDocument is a function); the rewrite still demonstrates the old hole |
| `rules/legacy-live` › directory | a plain `posts` insert succeeded | refused by privilege (createPost is a function); `create_post` remains the positive control |
| `grants/activate` | emitted SQL granted `offers (listing_id, amount)` | the grant-level surface (`writeColumns`) is asserted instead. No `offers` insert is emitted in either state (makeOffer held). |

### Mutation-testing survivors (`security-mutations.db.test.ts`)

- **linked-row:** marketplace, marketplace-grants, marketplace-sellers and perfume now survive. Their only link checks are `WITH CHECK` conditions on tables that no API role may write any more (the linking operation is held). The removed condition is unreachable, so these are equivalent mutants.
- **field-restriction:** coffee is no longer applicable (it has no column grant left to widen). Perfume now survives: only the `grant select (…)` widening still applies, and the generated suite never reads the hidden `cost_price` column. **This detection gap was already there**: on main it was masked because the write widening killed the mutant. It is recorded as a survivor with that reason and proposed as a follow-up, not fixed here.

## 9. Final acceptance gate (2026-12-13)

### 9.1 Cross-operation column authorization: found and fixed

- **Found:** on a synthetic contract (`test-fixtures-desk.ts`), Writer sets `Card.title` (retitleCard, addCard) and Tagger sets `Card.label` (labelCard, fileCard). Both see every card, and both have confirmed grants for every field, so the C2 grant-field rule lets them through. Before this fix, the migration granted `insert (board_id, title, label), update (title, label)` to `authenticated`, and the UPDATE policy admitted `has_role('Writer') or has_role('Tagger')`. A writer could change the label, and a tagger the title, by borrowing the other operation's column grant.
- **Fixed:** the per-actor rule (§2 point 4).
- **Tests** (`direct-columns-actors.db.test.ts`, real database, as each role, UPDATE and INSERT):

| State | Holds | Grant on `cards` | Writer | Tagger / no role |
|---|---|---|---|---|
| both confirmed, every field | the 4 write ops: `direct-fields-unenforced` | none | every write refused (42501) | refused |
| mutation: union grant restored | — | `insert (board_id,title,label), update (title,label)` | **can set label** (`rows:1`) | **tagger can set title** |
| proposed only | the 4 write ops: `unresolved-permission` | none | refused | refused |
| taggers' grants revoked in a later revision | labelCard, fileCard (and addCard: board list unreadable) | `update (title)` | title `rows:1`; label, both, inserts refused | `rows:0` or refused |
| taggers never confirmed | same | `update (title)` | same | same |
| control: one role owns both ops | none | `insert (board_id,title,label), update (title,label)` | every write `rows:1` | `rows:0` / RLS |

- **Behaviour vs main:** the matrix test now states the per-actor rule independently and checks the catalog for the desk fixtures as well. The grant matrix for all 12 apps is byte-identical to before the fix, and so is every emitted Supabase, TypeScript and Laravel pack.

### 9.2 Legacy migration safety

- **Source database:** main's own r1 migrations, emitted from a clean worktree at `0d8e043` (`__fixtures__/r-d-main`, with SHA-256 checksums; that emit equals an independent emit of the same tree).
- **Test** (`direct-columns-legacy.db.test.ts`, run for facility, clinic and workshop):
  - Install main's r1 and the fixture rows. The broad grant is present: `reservations.starts_at`, `visits.clinic_id` and `tasks.project_id` are writable.
  - Apply the generated r1 → r2 delta. Effective privileges equal the R-D surface, row counts are unchanged, and the declared writes succeed.
  - Apply the r2 rollback. The ledger returns to r1 and the privileges stay narrow (the rollback never re-creates a grant).
  - Re-apply r2, then apply r3 (every grant confirmed). The privileges equal the confirmed surface, and the historical column is still not writable.
- **What "effective" covers:** `has_column_privilege` reflects column grants, table grants, PUBLIC and inherited roles. An explicit ACL scan also shows no INSERT/UPDATE to PUBLIC, and `anon` has none. No historical migration is rewritten.

### 9.3 Known gaps and the not-executed entry

- **Ledger:** 9 executed known-gap case ids (13 `KNOWN GAP` pgTAP assertion lines in the Postgres 16 job, since some cases assert more than once: 11 workshop, 2 facility) plus 1 `notExecuted` case id (workshop `P-Review.create.Member.own/allowed`). Before R-D: 10 executed case ids.
- **Evidence:** that case's status is `unsupported` with `tests: []`, category `not-applicable`. It is never executed-passed: the evidence script counts unsupported separately.
- **Held operation and bypasses:** submitReview is held. `submit_review` does not exist, and no generated function writes `reviews`. A direct insert into `reviews` is refused by privilege: the containment INSERT policy remains, but no column is granted. Both are asserted in the probe test.
- **Status changes are detected:** a test asserts the case is still unsupported with exactly the recorded reason. Altering the recorded reason makes the workshop suite fail (demonstrated, then reverted). If the case were generated again and failed, the exact-match ledger would report an unexpected failure.
- **Negatives:** all 399 deny-expected cases generated on main are still generated. The only status changes are the 10 allow-expected cases in §5.
- **Linked-row mutation survivors, each individually:**

| Pack | Rule (`WITH CHECK`) | Reachable by an executable path? |
|---|---|---|
| barber, barber-grants, barber-partial | `appointments.barber_id` → barbers (insert) | No direct column grant. createAppointment is a function with no link-check raise. Survives on main too (barbers readable by all). |
| travel | `bookings.flight_id` → flights (insert) | No grant; create_booking has TODO lines. Survives on main too (flights readable). |
| clinic | `visits.clinic_id` → clinics (insert, update) | No grant (bookVisit is a function; `clinic_id` is no longer updatable). Survives on main too. |
| marketplace | `offers.listing_id` → listings (insert) | No grant (makeOffer held); no function in the pack. **New.** |
| marketplace-grants, marketplace-sellers | `offers.listing_id` → listings (insert) | No grant (makeOffer held). create_listing and mark_sold carry no "Not found" link check. **New.** |
| perfume | `orders.address_id` → addresses, `order_items.perfume_id` → perfumes (insert) | No grant (placeOrder held untyped); no function in the pack. **New.** |

These are equivalent mutants: no API role holds the column privilege the rule guards. The rules stay in the migration as defence in depth, and the trusted-write, review and linked-row tests re-add main's grant in a test database to show they still refuse.

### 9.4 Proposed, confirmed and revoked

| State | Who is admitted (row policy) | Columns (shared grant) |
|---|---|---|
| proposed (containment) | C0/C1 containment policies (own/tenant rows) | inputs of live direct ops that every admitted role has, within writable columns. **A proposed grant adds nothing** (desk: all held, no grant; clinic: `reason` only, not the proposed `clinic_id`, `starts_at`, `ends_at`). |
| confirmed | the confirmed grants' policies | the same, also within the confirmed grant fields |
| revoked | the operation is held; others keep theirs | nothing for the held operation (barber-revoked: zero write privileges; desk: tagger columns gone) |

An operation declaration is never treated as authorization: it narrows columns and never admits a row or a role. New apps (the matrix, 12 apps × 2 states) and upgraded apps (the legacy chain, including an r3 that confirms grants) end on the same surface.

### 9.5 Hidden cost field

Not changed in R-D. The generated suite never reads `perfumes.cost_price`, so hidden-column protection is **not mutation-verified**. R-D changed no SELECT grant (only `grant insert/update` lines differ), so it introduced no disclosure. The fix is a separate proposed task.

### 9.6 Skipped, unsupported, not executed

- **Unsupported Supabase cases:** 69 on main, 79 with R-D. The +10 are §5, all with the reason "a new row needs …, which this caller may not set": the direct path is closed. The other 69 keep their main reasons:
  - TODO lines in create_booking, place_order, create_invoice and open_invoice (40);
  - rows written only inside a function (7);
  - open to visitors by design (4);
  - no hidden row could be built (7);
  - a function sets the reference itself (3);
  - holds checked on the runtimes (2);
  - a direct path already closed on main (6).
- **Not executed:** the one ledger entry above.
- **Skipped (vitest):** the database tests that need `TEST_DATABASE_URL` skip on PGlite runs; CI runs them on Postgres 16.

### 9.7 PR #22 reconciliation

A trial merge of this branch with `r-c-direct-rpc-oracle` in a scratch worktree merges automatically. The combined ledger keeps #22's retirement (`P-Task.update.Member.own/direct-rpc`) and R-D's `notExecuted` entry. On that merged tree, the security plan, ledger, evidence and direct-rpc tests (`security/`), the generated pgTAP suites against the ledger, the security mutations and every R-D test pass: 19 files, 141 tests, on PGlite and on PostgreSQL 18. Whichever PR lands second should re-run CI on its rebased head.

### 9.8 Row scope × field scope, one role (2026-12-13)

- **Contract** (`test-fixtures-scope.ts`): one role, Editor.
  - editMyCard updates `title` on own cards; moderateCard updates `status` on every card.
  - noteMyCard inserts notes with `text` on own cards; flagCard inserts notes with `flag` on any card.
- **Test** (`direct-columns-scope.db.test.ts`): runs on a real database as editor A, against A's card (KA) and editor B's card (KB).

| State | Holds | Card UPDATE grant | own title | B's status | B's title | B's title+status | note text on B's card / text+flag |
|---|---|---|---|---|---|---|---|
| own + every-row grants confirmed | editMyCard, moderateCard (`unresolved-permission`) | none | refused (42501) | refused (42501) | refused | refused | refused (RLS) |
| own grant changed to title+status | same | none | refused | refused | refused | refused | refused (RLS) |
| every-row grants revoked in a later revision | moderateCard (`direct-fields-unenforced`), noteMyCard (`grant-fields-unenforced`) | `update (title)` | **`rows:1`** | refused (42501) | `rows:0` | refused (42501) | refused (42501) |
| only own grants ever confirmed | same | `update (title)` | **`rows:1`** | refused | `rows:0` | refused | refused |
| mutation: `update (title, status)` + an every-row Editor policy | — | pooled | — | `rows:1` | **`rows:1`** | **`rows:1`** | — |
| control (plain field `priority`): one own grant for both fields | none on cards | `update (title, priority)` | `rows:1` (both fields) | `rows:0` | `rows:0` | — | — |

- **The split cannot be supported safely through the table:**
  - "Own title" plus "every row's status" is not supported by direct table writes, for two reasons. First, `status` is server-set: Go Ship's mass-assignment rule removes it from what callers send, and statuses move only through state transitions or functions. Second, PostgreSQL permissive policies are OR'd per command, not per column.
  - So outcome 2 (A changes B's status) is **held, not live**, and outcome 1 (own title) is live only where no every-row grant for the same role disagrees on fields.
  - Outcomes 3–5 hold in every state.
- **Two mechanisms enforce this:**
  - **C2 (existing):** same-role grants with different fields hold the direct operations.
  - **R-D (this gate):** a direct update left with no field it may set is now held, `direct-fields-unenforced`. Before this, after revocation moderateCard was *live* (`grant-enforced`) but could only ever be refused.
- **Shipped samples:** no shipped contract (12 apps × 2 states, plus 5 grant fixtures) has such an operation, so every emitted pack is unchanged.
- **Default rules:** containment (C0) writes are only own or tenant rows, and an entity has one owner path, so the default rules cannot add an every-row write beside an own-rows grant.

## 10. Appendix — every changed grant, per emitted pack (main → R-D)

| pack | table | privilege | main | R-D |
|---|---|---|---|---|
| barber-grants | `appointments` | insert | barber_id, starts_at, ends_at | none |
| barber-grants | `barbers` | insert | name | none |
| barber-grants | `barbers` | update | name | none |
| barber-partial | `appointments` | insert | barber_id, starts_at, ends_at | none |
| barber-partial | `barbers` | insert | name | none |
| barber-partial | `barbers` | update | name | none |
| barber-revoked | `appointments` | insert | barber_id, starts_at, ends_at | none |
| barber-revoked | `appointments` | update | barber_id, starts_at, ends_at | none |
| barber-revoked | `barbers` | insert | name | none |
| barber-revoked | `barbers` | update | name | none |
| barber-typed | `appointments` | insert | barber_id, starts_at, ends_at | none |
| barber-typed | `appointments` | update | barber_id, starts_at, ends_at | none |
| barber-typed | `barbers` | insert | name | none |
| barber-typed | `barbers` | update | name | none |
| barber | `appointments` | insert | barber_id, starts_at, ends_at | none |
| barber | `appointments` | update | barber_id, starts_at, ends_at | none |
| barber | `barbers` | insert | name | none |
| barber | `barbers` | update | name | none |
| clinic-typed | `clinics` | insert | name | none |
| clinic-typed | `clinics` | update | name | none |
| clinic-typed | `reviews` | update | visit_id, stars, comment | none |
| clinic-typed | `visits` | insert | clinic_id, starts_at, ends_at, reason | none |
| clinic-typed | `visits` | update | clinic_id, starts_at, ends_at, reason | reason |
| clinic | `clinics` | insert | name | none |
| clinic | `clinics` | update | name | none |
| clinic | `reviews` | update | visit_id, stars, comment | none |
| clinic | `visits` | insert | clinic_id, starts_at, ends_at, reason | none |
| clinic | `visits` | update | clinic_id, starts_at, ends_at, reason | reason |
| coffee-typed | `customers` | insert | name, email | none |
| coffee-typed | `customers` | update | name, email | none |
| coffee-typed | `menu_items` | insert | name, price, category | none |
| coffee-typed | `menu_items` | update | name, price, category | none |
| coffee-typed | `order_lines` | insert | order_id, menu_item_id, quantity | none |
| coffee-typed | `order_lines` | update | order_id, menu_item_id, quantity | none |
| coffee | `customers` | insert | name, email | none |
| coffee | `customers` | update | name, email | none |
| coffee | `menu_items` | insert | name, price, category | none |
| coffee | `menu_items` | update | name, price, category | none |
| coffee | `order_lines` | insert | order_id, menu_item_id, quantity | none |
| coffee | `order_lines` | update | order_id, menu_item_id, quantity | none |
| facility-typed | `equipments` | insert | name, site_id | none |
| facility-typed | `equipments` | update | name, site_id | none |
| facility-typed | `inspections` | insert | result, notes, site_id | none |
| facility-typed | `inspections` | update | result, notes, site_id | result, notes |
| facility-typed | `reservations` | insert | equipment_id, starts_at, ends_at | none |
| facility-typed | `reservations` | update | equipment_id, starts_at, ends_at | none |
| facility-typed | `site_accesses` | insert | note, site_id | none |
| facility-typed | `site_accesses` | update | note, site_id | note |
| facility-typed | `sites` | insert | name | none |
| facility-typed | `sites` | update | name | none |
| grove-typed | `groves` | insert | name | none |
| grove-typed | `groves` | update | name | none |
| grove-typed | `pledges` | insert | sapling_id, since | none |
| grove-typed | `pledges` | update | sapling_id, since | none |
| grove-typed | `saplings` | insert | grove_id, species, planted_on | none |
| grove-typed | `saplings` | update | grove_id, species, planted_on | none |
| huddle-typed | `presences` | insert | session_id, joined_at | none |
| huddle-typed | `presences` | update | session_id, joined_at | none |
| huddle-typed | `rooms` | insert | name | none |
| huddle-typed | `rooms` | update | name | none |
| huddle-typed | `sessions` | insert | room_id, ends_at | none |
| huddle-typed | `sessions` | update | room_id, ends_at | none |
| huddle-typed | `signals` | insert | session_id, kind, payload | none |
| huddle-typed | `signals` | update | session_id, kind, payload | none |
| marketplace-grants | `listings` | insert | title, price, store_id | none |
| marketplace-grants | `offers` | insert | listing_id, amount | none |
| marketplace-grants | `offers` | update | listing_id, amount, note | none |
| marketplace-grants | `stores` | insert | name | none |
| marketplace-sellers | `listings` | insert | title, price, store_id | none |
| marketplace-sellers | `offers` | insert | listing_id, amount | none |
| marketplace-sellers | `offers` | update | listing_id, amount | none |
| marketplace-sellers | `stores` | insert | name | none |
| marketplace-typed | `listings` | insert | title, price, store_id | none |
| marketplace-typed | `listings` | update | title, price, store_id | none |
| marketplace-typed | `offers` | insert | listing_id, amount | none |
| marketplace-typed | `offers` | update | listing_id, amount | none |
| marketplace-typed | `stores` | insert | name | none |
| marketplace-typed | `stores` | update | name | none |
| marketplace | `listings` | insert | title, price, store_id | none |
| marketplace | `listings` | update | title, price, store_id | none |
| marketplace | `offers` | insert | listing_id, amount | none |
| marketplace | `offers` | update | listing_id, amount | none |
| marketplace | `stores` | insert | name | none |
| marketplace | `stores` | update | name | none |
| perfume-grants | `addresses` | insert | city, street | none |
| perfume-grants | `addresses` | update | city, street | none |
| perfume-grants | `customers` | insert | full_name, email, mobile | none |
| perfume-grants | `customers` | update | full_name, email, mobile | none |
| perfume-grants | `order_items` | insert | perfume_id, quantity | none |
| perfume-grants | `order_items` | update | order_id, perfume_id, quantity | none |
| perfume-grants | `orders` | update | address_id | none |
| perfume-grants | `perfume_tags` | insert | perfume_id, tag_id | none |
| perfume-grants | `perfume_tags` | update | perfume_id, tag_id | none |
| perfume-grants | `perfumes` | insert | name, price, published, cost_price | none |
| perfume-grants | `perfumes` | update | name, price, published, cost_price | none |
| perfume-grants | `tags` | insert | label | none |
| perfume-grants | `tags` | update | label | none |
| perfume-typed | `addresses` | insert | city, street | none |
| perfume-typed | `addresses` | update | city, street | none |
| perfume-typed | `customers` | insert | full_name, email, mobile | none |
| perfume-typed | `customers` | update | full_name, email, mobile | none |
| perfume-typed | `order_items` | insert | order_id, perfume_id, quantity | none |
| perfume-typed | `order_items` | update | order_id, perfume_id, quantity | none |
| perfume-typed | `orders` | insert | address_id | none |
| perfume-typed | `orders` | update | address_id | none |
| perfume-typed | `perfume_tags` | insert | perfume_id, tag_id | none |
| perfume-typed | `perfume_tags` | update | perfume_id, tag_id | none |
| perfume-typed | `perfumes` | insert | name, price, published, cost_price | none |
| perfume-typed | `perfumes` | update | name, price, published, cost_price | none |
| perfume-typed | `tags` | insert | label | none |
| perfume-typed | `tags` | update | label | none |
| perfume | `addresses` | insert | city, street | none |
| perfume | `addresses` | update | city, street | none |
| perfume | `customers` | insert | full_name, email, mobile | none |
| perfume | `customers` | update | full_name, email, mobile | none |
| perfume | `order_items` | insert | order_id, perfume_id, quantity | none |
| perfume | `order_items` | update | order_id, perfume_id, quantity | none |
| perfume | `orders` | insert | address_id | none |
| perfume | `orders` | update | address_id | none |
| perfume | `perfume_tags` | insert | perfume_id, tag_id | none |
| perfume | `perfume_tags` | update | perfume_id, tag_id | none |
| perfume | `perfumes` | insert | name, price, stock, published, cost_price | none |
| perfume | `perfumes` | update | name, price, stock, published, cost_price | none |
| perfume | `tags` | insert | label | none |
| perfume | `tags` | update | label | none |
| review-typed | `assignments` | insert | manuscript_id, due_at | none |
| review-typed | `assignments` | update | manuscript_id, due_at | none |
| review-typed | `evidence_files` | insert | review_id, url | none |
| review-typed | `evidence_files` | update | review_id, url | none |
| review-typed | `manuscripts` | update | title, abstract | none |
| review-typed | `reviews` | insert | manuscript_id, verdict, comments, score | none |
| review-typed | `reviews` | update | manuscript_id, verdict, comments, score | none |
| travel-typed | `bookings` | insert | flight_id, email | none |
| travel-typed | `bookings` | update | flight_id, email | none |
| travel-typed | `flights` | insert | origin, destination, depart_date, price, seats_left | none |
| travel-typed | `flights` | update | origin, destination, depart_date, price, seats_left | none |
| travel | `bookings` | insert | flight_id, email | none |
| travel | `bookings` | update | flight_id, email | none |
| travel | `flights` | insert | origin, destination, depart_date, price, seats_left | none |
| travel | `flights` | update | origin, destination, depart_date, price, seats_left | none |
| workflow-typed | `approvals` | insert | version_id, decision | none |
| workflow-typed | `approvals` | update | version_id, decision | none |
| workflow-typed | `document_versions` | insert | document_id, body, number | none |
| workflow-typed | `document_versions` | update | document_id, body, number | none |
| workflow-typed | `documents` | insert | title, workflow_id, state | none |
| workflow-typed | `documents` | update | title, workflow_id, state | none |
| workflow-typed | `workflow_states` | insert | workflow_id, name, position | none |
| workflow-typed | `workflow_states` | update | workflow_id, name, position | none |
| workflow-typed | `workflows` | insert | name | none |
| workflow-typed | `workflows` | update | name | none |
| workshop-typed | `invoice_lines` | insert | invoice_id, amount | none |
| workshop-typed | `invoice_lines` | update | invoice_id, amount | none |
| workshop-typed | `invoices` | insert | project_id, note | none |
| workshop-typed | `invoices` | update | project_id, note | none |
| workshop-typed | `projects` | insert | name | none |
| workshop-typed | `projects` | update | name | none |
| workshop-typed | `reviews` | insert | task_id, verdict | none |
| workshop-typed | `reviews` | update | task_id, verdict | none |
| workshop-typed | `seat_takings` | insert | seat_id | none |
| workshop-typed | `seat_takings` | update | seat_id | none |
| workshop-typed | `seats` | insert | project_id | none |
| workshop-typed | `seats` | update | project_id | none |
| workshop-typed | `tasks` | update | project_id, title | title |

## 11. Closure (2026-12-13)

- **Merged:** [PR #23](https://github.com/teyboxv1/Go-Ship/pull/23), approved head `8137c3d`, merge commit `c74e0682976e3b54f0f99af7245beb71e917754c` (parents `0d8e043`, `8137c3d`). Main's tree equals the approved head (`eca7485622b64eb5ce66d319a440e2361ee2f7d9`).
- **CI:**
  - approved head: push 49102705788 and pull request 49102708409, all four jobs green;
  - post-merge main: push 49104600571, all four jobs green (postgres on PG16, typescript, laravel, check).
- **No deployment:** the only workflow (`ci.yml`) has no deploy step and uses no secrets; its migrations run on throwaway CI databases. No production migration was applied.
- **Known gaps preserved:** every unresolved entry in `security/known-gaps.ts` stays. The workshop `P-Review.create.Member.own/allowed` entry moved to `notExecuted` (unsupported with an exact reason, never counted as passed). Nothing was retired.
- **Intentional fail-closed limitation, `direct-fields-unenforced`:** on Supabase, a direct table operation is held when the shared column grant cannot give it exactly its own fields. Two cases trigger it:
  - roles (or one role under different row scopes) that write the same rows accept different fields;
  - a direct update is left with no field the table grants, for example `status` outside a state machine.

  The hold is not a defect to work around by widening grants. Releasing such an operation needs a database function that checks fields and rows itself (separately reviewed).
- **Permanent regressions** (CI, PostgreSQL 16):
  - `direct-columns-scope.db.test.ts`: same role, different row scopes (own title, every card's status; own-card note text, any-card flags), in confirmed, changed, revoked and own-only states, plus the widening mutation ("own OR all" policy with a pooled grant lets an editor retitle another's card);
  - `direct-columns-actors.db.test.ts`: cross-role, with its union-grant mutation;
  - `direct-columns-legacy.db.test.ts`: main's own pre-R-D migrations upgraded, rolled back and revised, checking effective privileges;
  - `direct-columns-matrix.db.test.ts`, `direct-columns-mutation.db.test.ts` and `direct-columns-probes.db.test.ts`.
- **R-C merged after R-D:** [PR #22](https://github.com/teyboxv1/Go-Ship/pull/22), approved head `48fe7ea` (main `c74e068` merged in), merge commit `bb63ffda1892d1ad87ae20ffe4968ec45328c7f0`. Main's tree equals that head (`04e6c6235be95dcb0ef524785a7ee7b433e84313`).
  - CI: the head's push 49107355642 and pull request 49107360512, then post-merge 49109919164; all four jobs green.
  - The diff against `c74e068` is R-C's 5 files only. Generated output differs only in the one workshop case (Supabase security test, manifest and known-gaps text). Migrations, grants, policies and holds are unchanged; TypeScript and Laravel differ in 0 files.
  - The ownership-bypass mutant (`direct-rpc-mutation.db.test.ts`) and every R-D regression pass on Postgres 16.
- **Ledger counts.** A case id can appear on several pgTAP assertion lines, so the two counts differ:

| | before R-D (`0d8e043`) | after R-D (`c74e068`) | after R-C (`bb63ffd`) |
|---|---|---|---|
| executed known-gap case ids | 10 | 9 | 8 |
| not-executed case ids | 0 | 1 | 1 |
| `KNOWN GAP` pgTAP assertion lines (Postgres 16 job) | 14 | 13 | 12 (10 workshop, 2 facility) |

- **Open after R-D and R-C:**
  - workshop and facility policy remediation, in separately reviewed PRs;
  - the hidden `perfumes.cost_price` SELECT-denial test (tracked security-testing task);
  - C3-D2 and C3-D3 stay blocked pending separate approval.
- **CI reliability (for the CI-performance audit):** `compile/test-only/isolation.test.ts` repeatedly times out in local full-suite runs under load (about 7.9 s against vitest's 5 s default). It passes on its own (3/3 and 5/5) and in CI. It scans the source tree, so its runtime grows with the repository.
