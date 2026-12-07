# C2 checkpoint E — permission decisions, confirmation UX and safe grant activation

Branch `c2-grants`, continuing from C2-D (`33a083e`). Scope: people decide each permission in the backend step (web) or through the MCP assistant, through one service that checks ownership and integrity. Decisions activate grants only through the C2-C validator, roles named by permissions are given only by the project owner, and security evidence is shown as separate facts. C3 invariants, C4 capability derivation and C5 trials are out of scope and untouched. No deployment, no database outside throwaway test databases, no paid AI call.

**What a decision is, and what it is not.** A confirmed permission is the owner saying "this is what I want". It is not proof that the rule is enforceable, generated, tested or deployed. The UI and the MCP tool report those as five separate facts and never as one "Verified".

## 1. Where it lives in the product

Product flow: Idea → Grill Up → Tech → Design → Prompt → Build → **Real backend** → backend phases → build check.

- The permission review is a card in the existing backend step (`apps/web/src/features/backend-step`). It sits above the existing decisions card. It is not a separate admin screen.
  - `components/permissions-card.tsx` and `components/permission-item.tsx`: the review itself.
  - `components/evidence-card.tsx`: "What is checked", per operation, shown above the build checks.
  - `hooks/use-permissions.ts`: loading and submitting.
  - `permission-copy.ts`: English and Arabic text. `permission-text.ts`: builds the plain sentence.
- **Tabs:** Needs your decision / Allowed by you / Nobody (by you) / Go Ship cannot build this yet. Each tab shows its count. Items are grouped by table.
- **Each item shows:**
  - the plain question: who, what, which rows, which fields, and conditions;
  - the operations it affects and their state (Go Ship's default rules / allowed by your permissions / held);
  - its risks, in words;
  - what "nobody" would hold;
  - why Go Ship cannot build it, when that applies;
  - an acknowledgement for broad access or for a newly required role;
  - field narrowing;
  - Allow / Fewer fields / Nobody / Undo.
- **Details** are progressive (`<details>`): the id, where it came from, the path, open reasons and who decided it.
- **"Allow the n listed above"** appears per table only for items that need no acknowledgement. Nothing is ever confirmed automatically.
- **After a decision**, a banner lists each operation whose access changed (before → after).
- Verified in the browser preview (English and Arabic/RTL) with a seeded project: confirming G-ddc53360 moved createAppointment from "Go Ship's default rules" to "allowed by your permissions" in a new revision.

## 2. Confirmation service (`packages/services/src/backend-decisions.service.ts`)

`backendDecisions(ctx, {projectId})` and `confirmBackendDecisions(ctx, {projectId, revision, decisions[]})` serve both the web route (`/api/projects/[id]/backend/decisions`) and the MCP tools.

**Authorization**

- `requireProject` runs on the server: a web user reaches only their own projects. Any other project, including owner-less local ones, is NOT_FOUND.
- The local MCP server is the trusted owner on its own machine (`actorId` null).
- Generated role names never authorize anything in Go Ship.

**Integrity (`packages/core/src/backend/decisions/apply.ts`)**

- `revision` must equal the stored latest, or the call fails with CONFLICT. This covers stale pages, concurrent edits and replays.
- Each decision names `grant` + `semantics` + `context`, exactly as shown. The grant must exist, `grantId(g) === g.id`, and both hashes must match the stored contract. Otherwise the call fails with VALIDATION (tampered meaning, changed tables, unknown grant).
- A grant may appear only once per submission. Repeating an already-applied answer is a no-op: no new revision.
- The client never sends a status or a confirmation. The server builds `confirmation {revision, semantics, context, by, at, choice}`. `by` is `user:<id>` on the web and `local-owner:<owner|this-machine>` locally.
- Confirming is refused when Go Ship cannot implement the meaning (`unsupportedReasons`). It is also refused without `acknowledgeBroad` for broad private access, or without `acknowledgeRole` when the role becomes required.
- Narrowing keeps a strict, non-empty subset of the allowed fields. The original is recorded as denied, and the narrower meaning (a new id) as confirmed with choice `narrowed`.

**Storage and history**

- Every change is a new stored revision: same basis, same stored draft, no AI call. A primary-key clash becomes CONFLICT, so concurrent writers never overwrite each other.
- Earlier rows are never rewritten.
- `decisionLog` (append-only, carried forward by `save()`) records each decision with its revision, the revision it was based on, its hashes, choice, result, actor, time and channel.

**When a decision is reopened**

`carryForward` keeps a decision only while its meaning (id) and its context hash still match. When the tables change, the decision becomes a question again. A widened meaning is a new id, so it needs a new decision (`decisions/recompile.test.ts`).

**Undo**

Undoing a decision on an AI-drafted or Go Ship proposal restores that proposal from the stored revisions (`decisions/proposal.ts`), so the question is asked again rather than lost. This was found by the MCP test and fixed in this checkpoint.

## 3. MCP

Two tools call the same service:

- `backend_decisions` (read).
- `confirm_backend_decisions` (submit; returns `records`, `before` and the updated view).

The tool descriptions tell the assistant to ask the user, never to decide for them, to explain acknowledgements before setting them, and never to present "confirmed" as "enforced" or "tested". The server instructions mention the review after `backend_plan`.

## 4. Activation and revocation

- **Activation** still happens only in `activateGrants` (C2-C). It needs:
  - a trustworthy confirmation;
  - a valid meaning and context;
  - an enforceable field policy;
  - every requirement of the operation covered, including secondary writes;
  - no critical hold.
- **Denied ("nobody")** (`grants/denials.ts`): an operation whose requirement is covered only by a denied permission gets a failed `grant-denied` finding and is held (`OPERATION_SCOPED`).
- **Revoked or unconfirmed** permissions grant nothing.
- **Monotonic history.** An operation activated once stays held after its last grant is revoked (`grant-revoked` / `unresolved-permission`), never back to C0 access. Tested on barber createAppointment and on all five workflow operations.

## 5. Role provisioning

Today the generated apps read roles from `user_roles`. No API caller can write that table (C2-D privileges; the runtimes have no route), and sign-up never assigns a role.

C2-E keeps this and makes it explicit:

- Each role a permission names is shown with how it is given: only the owner, from the database or an admin command. Roles that cannot be held by an account (signed-out roles, Go Ship's own caller names, roles the app lacks) are "unavailable", and their permissions are unsupported.
- When confirming would make a role required that C0 did not check (`roleNewlyRequired`), the person must acknowledge that accounts without it, including every new sign-up, lose that access.
- The pack's new **"Giving people a role"** section (`pack/roles.ts`) has the exact `insert into public.user_roles` line for each role that a generated rule from a confirmed permission checks. It appears only once a grant has become a policy, so a confirmed permission that generates nothing changes nothing (C2-A non-activation holds).
- Tenant membership roles are not expanded.

## 6. Held operations (`decisions/held-flows.test.ts`)

Each flow:

1. shows the decision and what it affects;
2. confirms it with the required acknowledgements;
3. revalidates into revision 2;
4. checks each operation's failed codes.

| Fixture             | Decided                                            | Outcome                                                                                                                                     |
| ------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| barber              | G-50be84c7                                         | confirmAppointment generated                                                                                                                |
| perfume             | G-d78b7ffe (Admin reads every Order, acknowledged) | getSalesTotals generated                                                                                                                    |
| marketplace-sellers | G-9af389c5, G-5249e6ee                             | browseListings still held: INV-1 "live listings only" is not tied to a filter (C3)                                                          |
| marketplace-sellers | G-556c151c                                         | makeOffer still held: buyers cannot read the Listing they point at (linked-row-unreadable)                                                  |
| review              | G-c0914194, G-02d732be                             | decideManuscript generated; **assignReviewer stays held**: its second write is unsupported (effect-unsupported), with both grants confirmed |
| review              | G-dcd44b61, G-2bbdf07d                             | listAssigned generated; submitReview held (linked Manuscript unreadable)                                                                    |
| huddle              | five grants                                        | listSignals generated; joinSession, openSession and sendSignal held (linked rows unreadable)                                                |
| grove               | three grants                                       | pledgeSapling held (linked Sapling unreadable); listSaplings needs its signed-out question answered too                                     |
| workflow            | five grants                                        | listDocuments, moveDocument and saveVersion generated; approveVersion and defineState held (linked rows)                                    |

No business logic was invented: every remaining hold is the engine's own finding, with its message shown to the person.

## 7. Historical contracts

- All b5.5 contracts on both stacks and the three b5.4 contracts are upgraded without AI. They show their permissions only as questions: no state is "confirmed", no `decisionLog`, and the fixture files are byte-identical afterwards (`decisions/recompile.test.ts`).
- C0, C1 and C2-A to D projects recompile from the stored draft with their decisions intact (zero AI).
- Activation history and security-update notices are unchanged.
- The hold messages written in C0 still say "(Phase C2)". The question is now offered in the backend step; rewording them would change stored-message snapshots and is left for a later pass.

## 8. Security evidence as separate facts

`operationVerification` lists, per operation:

- **access:** granted / default / held;
- **confirmed by a person:** yes/no;
- **enforceable by Go Ship:** yes/no;
- **security tests:** how many are generated, and how many cases are not applicable, untested, or unsupported behavior;
- **last test run:** `not-recorded` / `suite-passed` / `suite-failed`, from the last imported build check after the revision;
- **deployed database:** always `not-verified`.

Each unsupported case now has a `category` (`security/categories.ts`):

- `not-applicable`: the stack has no such path. Examples: no direct table or database function on an own server, a rule no generated route uses, a column the function sets itself.
- `untested`: the behavior exists and is enforced, but no generated test decides it.
- `unsupported-behavior`: the behavior is not generated yet (a business rule left as TODO).

`security/categories.test.ts` requires every reason on all three stacks to match a deliberate rule; none falls into a category by default. The CI evidence script now prints the unsupported cases per stack by category.

Cases that are "applicable but untested" (no generated test of the stack decides them) stay explicitly unresolved: they are shown per operation and counted in CI, never as passed. Generating runtime tests for them is a follow-up.

## 9. Tests added

- `decisions/apply.test.ts`: nothing confirmed at start, stale revision, tampered semantics or context, unknown grant, duplicate grant, both acknowledgements, provenance and decision log, earlier revision unchanged, duplicate submission is a no-op, narrowing rules, denial holds, revoking the last grant keeps the operation held, undo on an AI-drafted permission.
- `decisions/held-flows.test.ts`: the table in §6, plus revoking everything stays held.
- `decisions/recompile.test.ts`: recompile without AI keeps decisions, widening asks again, 35 historical contracts (32 b5.5, 3 b5.4).
- `decisions/view.test.ts`: sentence and risks, counts, deployed never verified, provisioning, the pack's role section.
- `decisions/same-artifacts.test.ts`: on all three stacks, confirming through the review and then revoking produces the same policies, holds, activation history and database functions as the `barber-grants` / `barber-revoked` fixtures whose packs CI runs (PG16 pgTAP, the TypeScript runtime, Pest). The CI artifact evidence therefore covers decisions made through the review.
- `security/categories.test.ts`: categories on three stacks.
- `apps/mcp-server/test/backend-c2-decisions.test.ts`: the web owner decides, another user gets NOT_FOUND, a web user cannot reach a local project, stale / tampered / changed-context / duplicate / client-sent `confirmed` are rejected, repeats are no-ops, the MCP and service views are identical, no AI call, the earlier row is unchanged, revocation holds.

## 10. Limitations

- Role assignment is manual SQL by the owner. There is no invitation or admin UI (by design, C2-E). An operation that needs a role nobody has works for nobody until the owner assigns it.
- C3 invariants (for example marketplace INV-1) and linked-row read rules still hold the operations listed in §6.
- "Last test run" comes from build checks the user imported. Go Ship never checks a deployed database.

## 11. CI evidence (run 47882253274, commit `3d51a78`)

All four jobs passed: check, postgres (PG16), typescript, laravel.

- `pnpm test`: 132 files, 1262 tests passed.
- PG16 database tests: 23 files, 145 tests passed.
- Security cases executed and passed (none failed, none left unrun):

| Stack      | Passed | Unsupported | Not applicable | Untested | Unsupported behavior |
| ---------- | ------ | ----------- | -------------- | -------- | -------------------- |
| Supabase   | 306    | 31          | 11             | 4        | 16                   |
| TypeScript | 98     | 178         | 99             | 66       | 13                   |
| Laravel    | 98     | 178         | 99             | 66       | 13                   |

The barber-grants and barber-revoked packs run on all three stacks. Per `decisions/same-artifacts.test.ts`, they are what a confirmation and then a revocation through the review generate. No deployed database was checked.
