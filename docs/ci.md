# CI (`.github/workflows/ci.yml`)

One workflow, one required check: **`ci-gate`**. Everything below is CI plumbing; no job changes
what the product or the compiler does.

## Triggers and concurrency

- `push` runs only on `main`; PRs run as `pull_request` (PRs targeting `main`); `workflow_dispatch`
  for manual runs. A PR commit therefore runs once, not twice.
- A new commit on a PR cancels that PR's older run (group `ci-pr-<number>`). Main pushes and manual
  runs get a group per run, so they never cancel or queue-replace anything. No other workflow
  shares these groups.

## Classification (`changes` job, `scripts/ci/classify.mjs`)

`dorny/paths-filter` (SHA-pinned) lists the PR's changed files (renames count as delete + add);
the classifier decides, **fail-closed**:

| mode        | when                                                                                          | jobs                                                                             |
| ----------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `docs`      | every changed file is allow-listed documentation                                              | `docs`                                                                           |
| `marketing` | every changed file is under `apps/marketing/` (allow-listed docs may come along)              | `marketing` (+ `docs` if docs changed)                                           |
| `full`      | anything else, including unknown paths; every `push`/`workflow_dispatch`; ≥3000 changed files | `fast`, `pglite` ×4, `postgres`, `typescript`, `laravel`, `marketing` (+ `docs`) |

Docs allow-list (nothing else counts, `.md` elsewhere is not docs): `docs/**/*.md`, `README.md`,
`AGENTS.md`, `CLAUDE.md`, `.claude/skills/**/*.md`, `.agents/skills/**/*.md`. So
`packages/**` (compiler, prompts, content, the known-gap ledger), `apps/web/**`,
`apps/mcp-server/**`, `tests/**`, fixtures, migrations, lockfiles, root configs, workflows and
`scripts/**` are always `full`.

If the path-filter step fails, or the file list is unreadable, the run is classified `full`
(all jobs run) **and** `ci-gate` fails, so a classifier problem can never pass silently.

A real marketing app that adds dependencies also changes `pnpm-lock.yaml`, so that PR is `full`.

## Jobs

- **fast** – `pnpm typecheck`, `pnpm lint`, Vitest on every file except `*.db.test.ts`, the web
  build. Also records the full Vitest file list (`vitest list --filesOnly`) for the inventory proof.
- **pglite (1–4)** – every `*.db.test.ts` on PGlite (no `TEST_DATABASE_URL`, exactly as
  `pnpm test` runs them). Files are split by `scripts/ci/db-shards.mjs`: the list Vitest collects,
  weighted by the measured durations in `scripts/ci/db-test-weights.json`, heaviest first into the
  lightest shard (ties by path). Vitest's own `--shard` hashes paths and was badly skewed (195 s vs
  69 s for four shards). New files without a weight get the median weight; they are never dropped.
- **postgres**, **typescript**, **laravel** – unchanged (real PostgreSQL 16, all DB tests, all
  mutation checks, the Laravel migration chain); they only gained `needs: changes` and the `full`
  condition.
- **marketing** – lint, typecheck, test, build of `apps/marketing` when it exists; a no-op otherwise.
- **docs** – changed docs are valid UTF-8, have no conflict markers, and relative links resolve.
- **ci-gate** (`if: always()`, `scripts/ci/gate.mjs`) – knows which jobs the classification
  requires and fails on: a required job that failed, was cancelled, was skipped or is missing; any
  job that ran and did not succeed; classifier failure; and, in `full`, an inventory that does not
  prove every collected Vitest file ran exactly once (fast + all shards, each shard exactly its
  plan, every shard reported, no failed case). It prints what ran, why, the case totals and every
  skipped case to the job summary.

## Caching

`actions/setup-node` caches the pnpm store keyed on `pnpm-lock.yaml`. The laravel job keeps its
Composer download cache (package archives only, resolution is fresh each run). Generated backends,
security evidence and Vitest results are never cached.

## Maintenance

- **Shard count**: change `DB_SHARD_COUNT` and the `pglite` matrix list together (the job checks
  `strategy.job-total` against it; the gate checks every shard reported).
- **Rebalance**: download the `vitest-pglite-*` artifacts of a green `main` run and run
  `node scripts/ci/db-weights.mjs "run <id>" reports/vitest-pglite-*/report.json`.
- **Branch protection**: require only `ci-gate` on `main` (the old `check` job no longer exists).

## Measured (December 2026, PR #27)

|                   | before (one `check` job + 3)                   | after                                        |
| ----------------- | ---------------------------------------------- | -------------------------------------------- |
| full PR wall time | 11.4–14.8 min, run twice (push + pull_request) | 3.7–4.5 min, run once                        |
| docs-only PR      | full suite, twice                              | ~0.5 min (`changes`, `docs`, `ci-gate`)      |
| marketing-only PR | full suite, twice                              | ~0.7 min (`changes`, `marketing`, `ci-gate`) |
| PGlite DB tests   | ~8.6 min serial inside `check`                 | 4 shards, ~2.5–3.5 min each (job)            |

The critical path of a full run is now the unchanged `postgres` job (~3–3.8 min); the shards and
`fast` finish around it. Faster would need splitting the postgres job, which is out of scope.
