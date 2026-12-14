# C3-F checkpoint: final assurance

Base: main `1717626` (C3-E merged). Branch `feat/c3-f-final-assurance`. Tested commit: `a9f6bff`.
Source of truth: C3 plan §F (`2026-12-c3-plan.md`) and fix plan §1.2, §5 and C3 tasks (`2026-12-fix-plan.md`).

## What changed

1. **Database-rule tests on the own-server stacks.**
   - **Shared cases.** The `[INV-n]` cases of typed database rules (unique, check, exclusion, reference, immutable, transition) are now data (`compile/invariants/cases.ts`). They come from the same builders as Supabase's pgTAP; Supabase renders them exactly as before (the snapshot is unchanged).
   - **What ships.** TypeScript and Laravel ship them as `tests/goship-db-rules.json`, with a generated runner:
     - TypeScript: `tests/db-rules.test.ts` (Vitest; PGlite, or real Postgres with `TEST_DATABASE_URL`);
     - Laravel: `tests/Feature/DbRulesTest.php` (Pest).
   - **How cases run.** Each case runs on the fixture rows in its own rolled-back transaction or savepoint.
   - **No invented coverage.** An artifact is included only when its `goship:INV-n` marker ships in that stack's migrations.
   - **Supabase only.** The signed-in direct-path cases need Supabase roles, so they stay in pgTAP.
2. **SQL gate for every stack.**
   - **What it runs.** For a TypeScript or Laravel contract, `validateSql` sends:
     - the stack's own migration files, exactly as the pack ships them;
     - for Laravel, the framework tables a real app creates first: the runtime's users table, cache, jobs, and Sanctum tokens;
     - a pgTAP suite: the ledger is at this revision, and every database-rule case passes.
   - **Where it runs.** On the existing MCP worker. The worker and MCP tools are unchanged.
   - **What it proves.** It executes Go Ship's generated SQL on PGlite. It is not static analysis, and it is not a check of the user's database. Postgres 16 CI stays the real check.
3. **Test identities.**
   - **Exact names.** A result is a rule test only when its name is exactly the manifest name: alone (TAP) or after the runner's file and describe prefix (JUnit).
   - **One result per test.** Results are grouped by name, so a copy counts once and a name with any failing result is failed. Each manifest name takes its own result.
   - **API tests.** Tests named at run time (the API cases) count as distinct passing tagged names beyond the exact names.
   - **Unique names.** Two duplicated pgTAP setup names were renamed, so every rule-test name is unique (asserted by T-INV-2).
   - **`min` field.** It now means the API tests a run must report beyond `names`.
4. **Assurance table.**
   - **What ships.** Every pack ships `goship/ASSURANCE.md`, computed from the test manifest and the generator-assurance table (`evidence/generator-assurance.ts`).
   - **What it says per critical rule:**
     - whether Go Ship compiles its kind;
     - what this pack does with it (enforced, held or manual);
     - its bound tests;
     - whether Go Ship's compiler for that kind is mutation-proven on this stack, naming the test that proves it;
     - "unverified", always. Generating a pack proves nothing about an app, and the file says it is not production-ready.
   - **Prompt wording.** The operations phase no longer prints a test id for every server rule; it points to the assurance table.
5. **Own-server test count.** The manifest's expected count includes the database-rule cases.

## States

| Per rule (pack)    | Meaning                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| enforced           | A generated artifact enforces it, and generated tests carry its tag                                                     |
| enforced, untested | An artifact ships but no generated test (none left after C3-F)                                                          |
| held               | Not compiled; its operations are not shipped                                                                            |
| manual             | Go Ship generates no artifact or test; the user implements and tests it (untyped `service`, `transaction`, `rls` rules) |

Per rule (Build Check, from the user's run): `reported`, `failed`, `not_verified`, `held` or `unsupported`. Go Ship never says verified.

## Coverage (T-INV-2), before and after

| Stack                | Bound      | Unbound    | Held    | Unsupported or manual |
| -------------------- | ---------- | ---------- | ------- | --------------------- |
| Supabase (24 runs)   | 27 → 27    | 0 → 0      | 5 → 5   | 21 → 21               |
| TypeScript (36 runs) | 5 → **27** | 22 → **0** | 13 → 13 | 17 → 17               |
| Laravel (36 runs)    | 5 → **27** | 22 → **0** | 13 → 13 | 17 → 17               |

The own-server suites carry 61 cases across 14 fixtures. Pinned in `__fixtures__/c3-e/coverage.json`.

Evidence from the CI evidence step matched to real runs, before (`0e077ab`) and after (`a9f6bff`):

| Stack                      | Rules reported | `not_verified` | Edited files or revision mismatches |
| -------------------------- | -------------- | -------------- | ----------------------------------- |
| Supabase (PG16)            | 27 → 27        | 0 → 0          | none                                |
| TypeScript (real Postgres) | 9 → **18**     | 9 → **0**      | none                                |
| Laravel (PG16)             | 9 → **18**     | 9 → **0**      | none                                |

## Generator assurance (mutation-proven kinds)

| Stack      | Kinds                                                                         | Proven by                                      |
| ---------- | ----------------------------------------------------------------------------- | ---------------------------------------------- |
| Supabase   | unique, check, exclusion, reference, immutable, transition, capacity, derived | T-INV-3                                        |
| Supabase   | precondition                                                                  | C3-C2 mutation tests                           |
| TypeScript | the six database kinds                                                        | `stacks/db-rule-gate.db.test.ts` (new, PGlite) |
| TypeScript | capacity, precondition                                                        | CI mutation checks                             |
| Laravel    | the six database kinds                                                        | `stacks/db-rule-gate.db.test.ts`               |

Laravel capacity, precondition and derived, and TypeScript derived, are **not** listed: no mutation test proves them on that stack.

## Verification (local, no GitHub Actions)

- **Targeted tests:**
  - evidence and check: 64/64;
  - own-server suite: 62/62 (48 fixture runs, 12 per-kind mutations, coverage of kinds);
  - MCP gate with the real child process, TypeScript and Laravel: 6/6.
- **Affected unit suites, once** (core, services, content, schemas and scripts, without `*.db.test`): 1,924 passed, 0 failed.
- **`pnpm ci:local --only=postgres,typescript,laravel` on `a9f6bff`:** all PASS, 385 s.

  | Job        | Before (`0e077ab`) | After (`a9f6bff`)                       | Runtime |
  | ---------- | ------------------ | --------------------------------------- | ------- |
  | postgres   | 401 tests          | 463 tests; pgTAP 48 suites              | 147 s   |
  | typescript | 249 tests          | 275 tests (the runner on real Postgres) | 95 s    |
  | laravel    | 259 tests          | 288 tests (Pest on PG16)                | 81 s    |

- **Typecheck:** schemas, core, services, content, mcp-server and web are clean. ESLint on changed files is clean.
- **Not run:** the `check` job as one job. Its affected unit scope ran directly; its typecheck and lint scope was run per package.

## Found and not fixed (pre-existing)

- **`huddle-typed` collides with framework tables.** Its `sessions` entity collides with Better Auth's `sessions` (TypeScript) and Laravel's framework `sessions` table. `create table if not exists` skips the app's table, and the migration fails. The new gate reports it as failed; the test pins it. Fixing it needs reserved-name handling in the contract; that is outside C3-F.

## Limitations

- `reported` stays the most a user's app gets. A revision tag and exact names do not authenticate pasted output.
- API-case rules (capacity, derived, precondition on the own-server stacks) are matched by tag plus a distinct-name count, because their names are built at run time. A user-written extra test carrying the tag could still be counted.
- Manual and untyped critical rules (21 on Supabase, 17 per own-server stack) have no generated test. Readiness stays `blocked` while any exists.
- The SQL gate runs only where the host provides it (the local MCP server). Elsewhere it is `not_validated`.
- There is no web checks card and no repository source reading.
