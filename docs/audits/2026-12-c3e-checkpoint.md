# C3-E checkpoint: test manifest, evidence and Build Check

Status: implemented on branch `feat/c3-e-evidence-manifest` from `main` at `2339e94` (C3-D3 merged). Not merged. C3-F and C4 have not started.

Plan: `2026-12-c3-plan.md` §5 and §6 E, with the owner's decisions of 2026-12-14:

- Local MCP is not a V1 requirement; evidence is independent of MCP, and the MCP code is not expanded.
- Interfaces leave room for a later GitHub integration, which is not built.

## 1. What changed

| Piece                  | Where                                                                                                                           | What it does                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Test manifest          | `core/backend/evidence/manifest.ts`, `bindings.ts`, `files.ts`; schema `backend-evidence.schema.ts`                             | `goship/test-manifest.json` in every pack (all three stacks). See the list below.                                                          |
| Revision in the output | `compile/pgtap.ts`, runtime `tests/backend.test.ts` (TS), `BackendContractTest.php` (Laravel)                                   | Every run reports `[goship rN]` (details below).                                                                                           |
| SHA-256                | `evidence/sha256.ts`                                                                                                            | Pure TypeScript (core has no crypto); checked against `node:crypto`.                                                                       |
| Evidence evaluation    | `evidence/evaluate.ts`, `results.ts`, `readiness.ts`                                                                            | Reads the project files and the pasted output against Go Ship's own manifest for the stored revision; the project's copy is never trusted. |
| Build Check            | `check/evidence-items.ts`, `check/final-message.ts`, `check/run.ts`, `check/tests-item.ts`, `services/backend-check.service.ts` | A `test-binding` item, one item per critical rule, and readiness in the final message. A short count is now `failed`, not `warning`.       |
| CI evidence            | `scripts/security-evidence.ts`, `scripts/backend-samples/emit.ts`                                                               | The existing evidence step also matches each sample's real run to its test manifest (details below).                                       |

**What the manifest records:**

- the revision, the compiler and the revision tag;
- the sha256 (of LF text) of every generated test, Go Ship migration and `contract.json`;
- the expected test count (for pgTAP, the sum of every suite's plan);
- each critical rule with its generation state and bound tests;
- a reference to the security manifest, which stays its own file.

**How each suite reports its revision:**

- pgTAP gains one assertion: the ledger is at revision N.
- The TypeScript and Laravel suites put the tag in the name of their existing revision test.

**What the CI evidence step now checks, for every sample:**

- the run must report the pack's revision;
- the pinned files must be unedited;
- every bound rule must be `reported`.

The workflow file and the local CI runner are unchanged.

## 2. States

**Generation, per rule and stack** (read only from the shipped files):

| State         | Meaning                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bound`       | Its artifact ships (a `goship:INV-n` marker or a `contract.json` rule key) and generated tests carry `[INV-n]`. pgTAP names are exact; TS and Laravel names are built from `contract.json`, so the manifest keeps the tag and the fewest tests a run reports. |
| `unbound`     | The artifact ships, but no test on this stack decides it.                                                                                                                                                                                                     |
| `held`        | The rule is not compiled, and it holds operations.                                                                                                                                                                                                            |
| `unsupported` | The rule is not compiled.                                                                                                                                                                                                                                     |

**Application evidence, per rule:**

| State                  | When                                                                                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reported`             | The user's run named the bound tests and they passed, for this revision, with the files unedited. This is the strongest state Go Ship gives a user's app; it never says "verified". |
| `failed`               | An edited or missing generated file, another revision's output, or a failing bound test.                                                                                            |
| `not_verified`         | A summary-only run, a missing or skipped bound test, no revision in the output, or an unbound rule.                                                                                 |
| `unsupported` / `held` | As in generation.                                                                                                                                                                   |

**Deployment readiness** is `checks_reported` only when all of these hold. Its label is fixed: "Checks reported by you passed. Go Ship did not run them or inspect your deployed database."

- no operation is held;
- every critical rule is `reported`;
- the run names each test, reports this revision, and the files match;
- no test failed and none is missing;
- the SQL gate validated this revision.

Otherwise readiness is `blocked`, with each open item listed. A `repository` source is `not_assessed`: nothing reads a repository yet.

**Commands that name each test:**

- Supabase: `psql "<DB URL from supabase status>" -At -f supabase/tests/…`
- TypeScript: `npx vitest run tests --reporter=junit --outputFile=vitest-results.xml`
- Laravel: `./vendor/bin/pest --log-junit pest-results.xml`

## 3. Acceptance (plan §6 E)

| Criterion                   | Test                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Edited test → failed        | `evidence/evaluate.test.ts` (test file and migration), `check/evidence-check.test.ts` (Build Check, TS)                               |
| Missing name → not_verified | `evaluate.test.ts` (one `[INV-1]` case dropped), `evidence-check.test.ts` (`[INV-2]` absent or skipped)                               |
| Short count → failed        | `evidence-check.test.ts` (test item `failed`), `evaluate.test.ts` (readiness open item), `check.test.ts` (was `warning`)              |
| Wrong revision → failed     | `evaluate.test.ts`, `evidence-check.test.ts`                                                                                          |
| T-INV-1                     | `check/evidence-check.test.ts`: review INV-2, with `[INV-2]` absent, skipped, hash-mismatched, from another revision, or summary-only |
| T-INV-2 coverage gate       | `evidence/coverage.test.ts`, on 24 release runs (Supabase) and 36 runs (TS and Laravel). See the list below.                          |

**What the T-INV-2 gate checks:**

- a bound rule ships its artifact and its tests;
- every typed database rule the release counts as enforced is bound on Supabase;
- no contract with an unbound rule or a held operation can read `checks_reported`, even for a perfect run;
- the coverage is pinned in `__fixtures__/c3-e/coverage.json`.

## 4. Coverage today (`__fixtures__/c3-e/coverage.json`)

- **Supabase:**
  - every compiled critical rule is bound (pgTAP);
  - the rest are held (C3-C2 test-only preconditions) or unsupported (service, job or untyped rules; C3-F contracts).
- **TypeScript and Laravel:**
  - capacity, derived and precondition rules are bound;
  - the database kinds (unique, check, exclusion, reference, immutable, transition) ship in the migration but have **no server-stack test**, so they are `unbound`, and such apps stay `blocked`. Examples: barber INV-1, clinic INV-1/2, grove, workflow, facility INV-1, review INV-1/3, workshop INV-1/3.

## 5. Generated output

- **Every Supabase pack:**
  - one more pgTAP assertion (the revision ledger), so `select plan(N + 1)`;
  - a new `goship/test-manifest.json`.
- **Every TypeScript and Laravel pack:**
  - a new `goship/test-manifest.json`;
  - the revision test's name starts with `[goship rN]`.

Nothing else in any pack changed: no migration, policy, grant or rule logic.

## 6. Limitations

- Evidence is `reported` at most: Go Ship matches names, counts, revision and hashes. It cannot prove that the output was not edited, or that the deployed database matches the folder (fix plan §1.2).
- Own-server stacks have no SQL gate, so their readiness stays `blocked` on artifact validation until C3-F.
- Database rule kinds have no TypeScript or Laravel `[INV-n]` tests yet (the unbound rules in §4).
- TS and Laravel bind rules by tag and a minimum count, not by exact names: their names are built when the suite runs.
- Nothing reads a GitHub repository yet; the `repository` source is the interface only.
- No web checks card yet: Build Check returns the evidence, and the card is UI work left for later.

## 7. Next: C3-F (not started)

Implementation-contract stubs and failing-until-done tests; the generator assurance table; artifact validation for every stack; server-stack `[INV-n]` tests for the database kinds; EN/AR copy; closing T-INV-2 (every critical rule bound, a contract, or unresolved).
