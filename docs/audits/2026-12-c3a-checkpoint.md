# C3-A: rule kinds, typed contracts and compatibility

Status: implemented on branch `c3-a-kinds` from `main` at `3e64c9a`. Not merged. C3-B to C3-F have not started.

Plan: `2026-12-c3-plan.md` (approved 2026-12-09 with D1 = (b), D2 = (a), D3 = (a), D4 = (a), plus the binding requirements in its §10).

## 1. What C3-A does

- **Schema v4** (`schemas/backend-contract-v4.schema.ts`, `backend-rule-kind.schema.ts`):
  - the current contract is v3 plus typed rules;
  - `Invariant` gains `kind`, `spec` (a discriminated union over the closed set of kinds), `critical`, `typing` (`typed | contract | unresolved`, with basis and reasons), `drafted` (the draft's typed line, verbatim) and `carried`;
  - every name in a spec is a resolved `FieldRef`, table, state, operation or role, never SQL or text that code interprets.
- **Kinds:**
  - `unique` (with an optional state slice), `check`, `exclusion`, `reference`, `immutable`, `transition`, `capacity` (with an explicit `total | remaining` model, quantity, active states and release moves, plan §10.1), `precondition` (count, linked-row state and actor forms, optionally scoped to one state move), `derived` (snapshot or total);
  - `grant` (an authorization rule linked to confirmed C2 grants);
  - `service`, `job` and `external` (implementation contracts).
- **Typing pass** (`core/backend/typing/*`):
  - runs last in `validateContract`, against the final contract and its confirmed grants;
  - a drafted rule is parsed with its kind's grammar and resolved against the contract;
  - a rule with no typed draft (stored before C3) is typed only from Go Ship's own structures;
  - anything that does not resolve is `unresolved`, with a closed decision (`unresolved[]`, id `rule-typing-INV-n`) that says why.
- **Draft:**
  - the prompt (`ai/src/prompts/backend-contract.md`) asks for `kind`, `spec` and `critical` per rule;
  - `ContractDraftAiCallSchema` requires them, while `ContractDraftAiOutputSchema` keeps them optional so stored drafts stay valid;
  - the prompt lineage lists the new hashes, so old drafts are not re-drafted;
  - the fake AI types its rules as `service` contracts.
- **Criticality (plan §10.7):** `critical` is the OR of:
  - C0's structural test;
  - the kind (§1.4);
  - the draft's flag;
  - every stored revision, matched by rule source.

  A critical rule that a new draft dropped is carried forward as `carried`, unresolved, with its old enforcement and location. It holds exactly what it held before.

## 2. What C3-A does not do

- It compiles nothing and releases nothing; no hold reads typing.
- `unenforcedFor`, grant activation, revocation, link holds and rule holds are unchanged.
- C3-B/C compile the kinds; C3-D releases operations, one rule at a time, under plan §10.2.

## 3. Schema migration strategy

| Stored row      | Read as | How                                                                                             |
| --------------- | ------- | ----------------------------------------------------------------------------------------------- |
| v1 (b5.4, b5.5) | v4      | v1 → v2 → v3 → v4 (`readContractContent`)                                                       |
| v2              | v4      | v2 → v3 → v4                                                                                    |
| v3 (C2)         | v4      | `upgradeV3ToV4`: drops a never-written `kind` string, types from structure, sets `upgradedFrom` |
| v4              | v4      | parsed as stored                                                                                |

Rules for every upgrade:

- No step calls the AI, and stored rows are never rewritten.
- The upgrade changes nothing but `invariants` (added fields only; the nine v3 fields are equal) and `unresolved` (typing decisions added).
- `version` and `upgradedFrom` are set. A v1 or v2 row keeps its first version.

## 4. Typing coverage: 41 rules in 17 fixtures

The fixtures stay as pre-C3 drafts. The typed fake drafts are in `test-fixtures-typed.ts`, and the result is pinned in `typing/typing.test.ts`. Totals: **21 typed, 5 contracts, 15 unresolved.**

| Fixture                                         | Rules                                                                                                                                                                                        |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| barber                                          | INV-1 `exclusion`; INV-2 `external` (SMS)                                                                                                                                                    |
| travel                                          | INV-1 `capacity` (remaining `Flight.seatsLeft`, active held/paid); INV-2 `derived` (snapshot `flight.price`); INV-3 `service`                                                                |
| perfume                                         | INV-1 `capacity` (remaining `Perfume.stock`, quantity); INV-2 `derived` (`perfume.price` at order time)                                                                                      |
| marketplace, live-listings, marketplace-sellers | INV-1 unresolved (no confirmed grant carries `status = live`); INV-2 unresolved (no confirmed member grant on Offer)                                                                         |
| coffee                                          | INV-1 unresolved (no confirmed own grant)                                                                                                                                                    |
| clinic                                          | INV-1 `exclusion`; INV-2 `check`                                                                                                                                                             |
| review                                          | INV-1 `unique`; INV-2 `precondition` (count ≥ 2 accepts, only on `in_review>accepted`); INV-3 `check`; INV-4 unresolved (grant); INV-5 `precondition` (actor is not the manuscript's author) |
| huddle                                          | INV-1 `job`; INV-2 `unique`; INV-3 unresolved (no confirmed member grant on Signal)                                                                                                          |
| workflow                                        | INV-1 `immutable`; INV-2 `unique`; INV-3 unresolved (Approval links a version, not a document; `Document.state` has no state machine); INV-4 `unique`                                        |
| grove                                           | INV-1 `unique` partial (`status in active`); INV-2 `check`; INV-3 `job`                                                                                                                      |
| facility                                        | INV-1 `exclusion` (active `booked`); INV-2 unresolved (grant); INV-3 unresolved (Equipment has no status); INV-4 `job`                                                                       |
| workshop                                        | INV-1 `transition` (`todo>review`); INV-2 `check` (`Seat.left >= 0`); INV-3 `transition` (`review>done`)                                                                                     |
| directory, directory-public                     | INV-1 unresolved (no confirmed own grant on Post)                                                                                                                                            |
| practice                                        | INV-1 unresolved (needs a confirmed own grant on each of Booking, Payment, MedicalNote)                                                                                                      |

**With grants confirmed** (marketplace-grants fixture):

- "sellers read own offers" types as a `grant` link to the confirmed shop-member grants;
- "live listings only" stays unresolved and `browseListings` stays held;
- a denied or withdrawn confirmation drops the link.

**Without a typed draft** (stored v3 rows):

- only rules on Go Ship's own unique keys, checks and no-overlap rules type;
- grove's "one active pledge" sits on a link column and stays unresolved: a link is not the rule;
- permission rules never type from structure.

## 5. Unresolved decisions

Each unresolved rule has one closed decision (`rule-typing-INV-n`) naming the reason. With the typed drafts, the 15 are:

- **Authorization (13):** a confirmed grant with the stated scope or slice is needed (C2 confirmation, or C3-D grant links). Marketplace "live listings only" also needs a grant with a typed `status = live` condition.
- **Workflow INV-3:** the spec needs a state machine on `Document.state`, or the rule restated as a count over the current version's approvals.
- **Facility INV-3:** the spec needs an equipment status (or a per-equipment inspection link).

## 6. Evidence

| Check                                                                                                                                                                | Result                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Typecheck (all packages)                                                                                                                                             | pass                                                                                     |
| Lint                                                                                                                                                                 | 0 errors; the warnings are existing file-length warnings in files this PR does not touch |
| Compatibility (`versions/*.test.ts`): b5.5 × 2 stacks, b5.4 × 3, 6 C2 fixtures as v3 rows                                                                            | 616 tests pass                                                                           |
| Kind parsers (`typing/kinds.test.ts`)                                                                                                                                | 10 tests pass                                                                            |
| Typing coverage, holds, criticality, grant links (`typing/typing.test.ts`)                                                                                           | 75 tests pass                                                                            |
| Held operations, typed vs untyped, every fixture                                                                                                                     | identical                                                                                |
| Artifact diff, `main` (`3e64c9a` tree) vs this branch: 17 fixtures × 3 stacks, every generated file, phases, held operations, policies, grants, operations, findings | **0 of 1,755 entries differ** (the compiler version `c2.d` → `c3.a` normalized)          |
| Full test suite, CI                                                                                                                                                  | see the PR                                                                               |

## 7. Known limits

- A typed `grant` link means "confirmed grants carry this scope". Whether those grants are enforceable on the stack for every write path is checked when an operation is released (C3-D, plan §10.3 and §10.6).
- `capacity` checks that a `remaining` counter is given back by every move that leaves the active states. Deletes of active rows are handled when compiled (C3-C).
- In the typed drafts, three Go Ship-added review rules (barber reminders, travel search, perfume checkout) become drafted rules without `needsReview`, so C0 no longer marks them critical by that test. Perfume's stays critical (money). Across revisions of one project, history keeps criticality.
