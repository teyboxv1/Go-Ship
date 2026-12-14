# V1 (C4/C5): rules the coding agent implements (owner decision, option B)

Base: main `696bf26`. Branch `feat/backend-v1`. Owner decision: approve option B with fail-closed safety boundaries.

## What changed

1. **A code-only rule no longer keeps its action out of an own-server pack.**
   - `rules/agent.ts` sorts the rules Go Ship does not compile (`service` / `job`, located on an action):
     - **required:** every rule except the two below. The action ships, and the runtime refuses it with `501 needs_implementation` (after sign-in and role checks) until its rule file is marked done (TypeScript `server/rules/<op>.ts` `done`, Laravel `Rules/<Op>Rule.php` `DONE`). No executable bypass is generated.
     - **side effect:** a `job` (a notification, an email). It runs after the action, so it never guards it and never blocks it.
     - **marked not critical:** the draft marked it not critical *and* Go Ship's own classification agrees (`drafted.critical === false && !isCritical`). A rule with no draft mark stays required. Go Ship's typed default `critical: false` is not a mark: fail closed.
   - **Supabase** has no stub, so a required rule still holds its action there, as before. The Supabase SQL is byte-identical: only the compiler version string changed in the snapshot.
   - Database rules (`constraint`, `rls`) are unchanged: without an artifact they hold.
2. **The pack says what to build.**
   - Each operation in the runtime contract carries `requires: [INV-n]`, present only when non-empty.
   - The rule file starts with `REQUIRED before <op> runs: …`, names the 501, and tells the agent to name its acceptance tests `[INV-n] …`.
   - The "Business rules" phase (TypeScript and Laravel) says the same.
3. **The generated suites handle refused actions.**
   - A stubbed action gets "is refused until its rules are implemented (501)" plus one todo per required rule. Its other cases, and the isolation, target, capacity, precondition and overlap cases that would call it, wait until the file is done.
   - The security manifest records those cases as `unsupported-behavior` with the reason ("refused (501) until the coding agent implements its rules"). They never count as executed.
4. **Evidence.**
   - New generation `agent`: the rule is in the manifest with `names: []` and `min: 1`. It is `reported` only when a test tagged `[INV-n]` ran and passed in the user's run, and the detail says the coding agent wrote it (reported by the user, never "verified").
   - Every rule that gates an action is in the manifest, critical or not.
   - `ASSURANCE.md` counts "requires implementation by your coding agent".
5. **Backend screen.**
   - "Who enforces each rule" shows each rule in one state: automatically enforced / requires implementation / implemented, not verified / tests reported passing by you (or failed) / blocked for safety.
   - The states are computed in core (`evidence/rule-status.ts`) from the pack's manifest and the latest Build Check.
6. **Prompt.** Notifications and other after-the-action work are `job` rules, never critical. Earlier prompt hashes stay in the lineage, so earlier drafts stay valid.
7. **Migrations.**
   - A link whose delete rule changes but whose target table does not (restrict → cascade) is now a migration step: find the link by column, drop it, re-add it with the new rule. It has a rollback.
   - A change of link target stays blocked.
   - This blocked the live tool-library demo after a re-draft.
8. **Compiler version** `c4.b`: stored revisions recompile from their stored draft, without AI.

## Evidence

- **Core:** 2043 passed, 78 skipped (they need a Postgres server). New tests: `rules/agent.test.ts`, `evidence/rule-status.test.ts`, `migrate/delete-rule.db.test.ts` (PGlite).
- **Updated tests:**
  - `coverage.json` re-pinned. The only changes are the new `agent` key, two own-server rules moving from unsupported to agent (travel INV-2, facility INV-3), and required non-critical rules now listed (review INV-2, workflow INV-3, workshop INV-3).
  - `critical-hold.db.test.ts`: on own-server stacks a service-rule action ships refused instead of held. Supabase is unchanged.
- **Local CI (`pnpm ci:local --only=typescript,laravel`, Postgres 16)**, every generated suite:
  - TypeScript: 269 passed, 3 todo.
  - Laravel Pest: 269 passed, 3 todo.
  - The facility app proves on a real database that `reserveEquipment` is refused (501) while INV-3's rule file is not done.
- **Live demo** (tool library, TypeScript, AI draft):
  - The pack is generated: 56 files, 6 phases.
  - 8 rules are automatically enforced with generated tests.
  - The notification job is "requires implementation" and blocks nothing.
  - The remaining holds wait for the owner's permission decisions. Go Ship never makes those.

## Limits

- A user's own `[INV-n]` tests are only as good as the agent wrote them. Go Ship reports them as "reported by you" and never as proof of production readiness.
- On Supabase a required code-only rule still holds its action (no stub).
- The 501 stub is checked by the generated tests. A user who edits `server/runtime/` can remove it; the manifest's file hashes then mark the run "edited".
