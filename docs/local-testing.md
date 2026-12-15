# Local-first testing (`pnpm ci:local`)

Backend-engine verification is local by default (owner decision, 2026-12-13): the full CI runs on
your own machine. GitHub Actions runs only when the owner asks for an independent hosted run
(`workflow_dispatch`); it is never part of routine development.

```powershell
pnpm ci:local            # = --full: every GitHub CI job, exactly as ci.yml runs it
pnpm ci:local --scoped   # the checks this branch's changes need (or --full when they need it)
pnpm ci:local --plan     # print what --scoped would run and leave out, and why; runs nothing
pnpm ci:local --quick    # typecheck, lint, unit tests (no database server) — about a minute
```

Other options: `--only=check,typescript` (a subset of jobs), `--pg-any` (allow a PostgreSQL other
than 16, which is **not** parity), `--keep` (keep the snapshot folder for debugging),
`--base=<ref>` (what `--scoped`/`--plan` diff against; default `origin/main`, then `main`),
`--at=<commit>` (with `--plan`: replay the diff of a past commit, e.g. a PR head).

## How it works

`scripts/ci-local/` reads `.github/workflows/ci.yml` and runs each job's script steps, in GitHub's
order, with bash (Git Bash on Windows). Nothing is copied out of the workflow, so a step added to
ci.yml (a new mutation check, say) runs locally from then on. The runner refuses to guess: an
unknown `if:`, a `${{ … }}` expression in a script, or an environment variable that points at
GitHub's database service is an error that names the step.

1. **Snapshot.** The code is copied to a temporary git worktree, built from `HEAD` plus your
   uncommitted and untracked (not ignored) files, through a temporary index. Your index, branches,
   stash and git config are untouched. The copy has **LF line endings**, as on GitHub: Git for
   Windows sets `core.autocrlf=true`, and with CRLF files a test that parses a prompt template
   (`apps/mcp-server/test/host-mode.test.ts`) fails and the bash scripts break. The snapshot is
   deleted after the run.
2. **`pnpm install --frozen-lockfile`** in the snapshot (from the pnpm store; fast).
3. **One disposable PostgreSQL server** for the run (below); each job gets its own fresh
   database, `goship_test_<job>`, and the job's `TEST_DATABASE_URL`, `PG*` and `DB_*` variables are
   pointed at it.
4. **The four jobs**, one after another: `check`, `postgres`, `typescript`, `laravel`. A failing
   step stops its job, except steps marked `if: always()` (the security-evidence steps), as on
   GitHub. The next job still runs.
5. **Summary** with per-job status, time and counts (vitest files/tests/skips, pgTAP suites, known
   gaps, Pest tests); logs and `summary.json` are in `.ci-local/` (git-ignored).

Exit code: 0 only when every job passed. A job whose tools are missing is **BLOCKED** (nonzero
exit) with what is missing; it is never skipped silently.

### Test parallelism (vitest workers)

Vitest starts one worker per CPU thread minus one: 3 on GitHub's 4-vCPU runner, but 19 on a
20-thread laptop. Many test files run an in-process PostgreSQL (PGlite) in each worker, so on a
16 GB machine that default runs out of memory. The machine swaps and unrelated tests time out
(measured: 58 node processes holding 13.8 GB, commit charge 31 of 34 GB, ~2,700 pages/s). With the
Docker test database running as well (`--full`), it fails reliably; `--only=check` sometimes
passes.

The runner therefore sets `VITEST_MAX_WORKERS` for every step: one worker per 2 GB of RAM, never
more than vitest's own default (16 GB → 7 workers; GitHub's runner keeps its 3). This only lowers
parallelism: every test, assertion and timeout is unchanged. The run prints the choice
(`vitest workers: …`) and records it as `vitestWorkers` in `.ci-local/summary.json`.

- `GO_SHIP_LOCAL_VITEST_WORKERS=<n>` sets the count yourself (a positive integer).
- An explicit `VITEST_MAX_WORKERS` in your environment always wins.

### Steps that do not run locally

Only these, each replaced by an equivalent check (see `GITHUB_ONLY` in `scripts/ci-local/jobs.ts`):

| ci.yml step                                | Locally                                                    |
| ------------------------------------------ | ---------------------------------------------------------- |
| `pnpm install --frozen-lockfile` (per job) | run once, in the snapshot                                  |
| Install pgTAP in the Postgres container    | the server must already have pgTAP; checked before the job |
| Composer cache folder                      | GitHub cache setup only                                    |

`actions/*` steps (checkout, setup-node, upload-artifact, cache) and `setup-php` are GitHub
plumbing; the evidence JSON files they upload stay in the snapshot's output folders.

## Scoped verification (`--scoped`)

Most PRs touch one area. `--scoped` reads this branch's diff against `main` (commits since the
merge base, plus uncommitted and untracked files: what the snapshot will contain), sorts every
changed path into a scope, and runs only the checks those scopes and their consumers need, in the
same LF snapshot as `--full`. When any path needs the full CI, it runs `--full` instead and says
why. Run `--plan` first to see the choice.

### Scopes

The rules are one ordered table in `scripts/ci-local/scope-areas.ts` (first match wins):

| Scope                         | Paths                                                                                                                                                                                          | Checks                                                                                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| documentation                 | `docs/**`, root `*.md`, `.claude/skills/**`, `.agents/**`, `.gitignore`                                                                                                                        | Prettier on the changed files                                                                                                                                                      |
| marketing frontend            | `apps/marketing/**`, `scripts/check-marketing-bundle.mjs` and its test                                                                                                                         | marketing typecheck, vitest project `marketing`, the bundle-check test, `pnpm --filter @go-ship/marketing build`, `scripts/check-marketing-bundle.mjs`, browser check for UI files |
| NestJS API (M3B)              | `apps/api/**`, `scripts/check-api-bundle.mjs`                                                                                                                                                  | API typecheck, vitest project `api`, `build`, `smoke` (boot the build, `GET /health`), `scripts/check-api-bundle.mjs` (boundaries)                                                 |
| waitlist domain               | `packages/schemas/src/waitlist*.ts`, `packages/{core,services}/src/waitlist/**`, waitlist-only barrel/exports edits                                                                            | typecheck of schemas, core and the waitlist consumers; waitlist tests in schemas, core, services and db; marketing and api projects                                                |
| waitlist database (M4)        | `packages/db/src/waitlist/**`, `scripts/waitlist/**`                                                                                                                                           | typecheck of db and its dependents; the waitlist tests on PGlite **and on a real PostgreSQL 16** (migrations, roles and privileges, security)                                      |
| product frontend              | `apps/web/**`                                                                                                                                                                                  | web typecheck, `pnpm --filter @go-ship/web build`, browser check for UI files                                                                                                      |
| product services              | `packages/{services,db,ai,ingest}/**`                                                                                                                                                          | the changed packages and every dependent (dependency graph): typecheck, their tests (`apps/mcp-server/test` too), the web build                                                    |
| MCP server                    | `apps/mcp-server/**`                                                                                                                                                                           | typecheck, `apps/mcp-server/test`                                                                                                                                                  |
| shared lint config            | `eslint.config.mjs`                                                                                                                                                                            | `pnpm lint` (whole repository)                                                                                                                                                     |
| compiler → **full CI**        | `packages/{core,content,schemas}/**` (outside waitlist), `scripts/backend-samples/**`, `scripts/runtime/**`, security evidence and the known-gap ledger                                        | `pnpm ci:local --full`: the generated backends are proven only by the postgres, typescript and laravel jobs                                                                        |
| full repository → **full CI** | `.github/**`, `docker/**`, `scripts/ci-local/**`, `packages/config/**`, `vitest.config.ts`, root `package.json`, `pnpm-workspace.yaml`, `.gitattributes`, `.npmrc`, **any path no rule knows** | `pnpm ci:local --full`                                                                                                                                                             |

Every scoped run also lints the changed files with ESLint (the config has no type-aware rules, so a
file's lint result depends only on that file) and runs `pnpm install --frozen-lockfile`.

Why core, content and schemas are one "compiler" unit: `core/src/backend` imports core's prompt,
shared, tech, export and grill-up code and the content root, and `core/src/index.ts` re-exports the
backend. A change there can change generated backends, which only the full CI tests.

### Shared dependencies

- **Consumers come from the dependency graph** (`workspace:*` dependencies in each
  `package.json`, `scripts/ci-local/scope-graph.ts`), never a hand-kept list: a change to
  `packages/ai` typechecks and tests ai, services and mcp-server and builds web.
- **A workspace `package.json`** belongs to its package's scope (consumers verified as above). Only
  `exports` keys naming the waitlist changing (the M3/M4 subpaths) counts as the waitlist scope.
- **A package barrel** (`packages/*/src/index.ts`) whose diff only adds or removes
  `export … from './waitlist…'` lines is the waitlist scope, and every consumer of that package is
  typechecked. Any other barrel edit is that package's scope (for schemas: full CI).
- **`pnpm-lock.yaml`** is scoped only when every changed importer block belongs to a package whose
  `package.json` dependencies changed, and outside `importers:` the lockfile only gained entries. A
  changed or removed existing resolution (it may be shared), a root importer change, or an importer
  change without its manifest needs the full CI.

### What is BLOCKED, MANUAL, or not run

- A check whose script or tool does not exist yet (an `apps/api` without a `smoke` script, a
  missing `scripts/check-api-bundle.mjs`, no PostgreSQL 16 for the waitlist DB tests) is
  **BLOCKED**: the verdict is INCOMPLETE and the exit code nonzero. It is never skipped.
- **Browser verification** of a changed marketing or web UI file is listed as **MANUAL**: the agent
  must open the page (preview server, both viewport sizes the change affects) and record the result
  in the PR. The tool cannot do it, and does not count it as passed.
- Every check left out is listed with its reason (`Not run (and why)`), including each `ci.yml`
  job.

### Independent agents

Each agent works in its own git worktree and verifies there; runs do not wait for each other.

- Everything a run writes is its own: the snapshot (a temporary folder per run), the PostgreSQL
  server (a Docker project and free port per process, or a throwaway cluster), its databases, and
  `.ci-local/` of its worktree. Next's `.next/` is built inside the snapshot.
- Only two things are coordinated, through a small registry in the temp folder
  (`goship-ci-runs/<pid>.json`, entries of dead processes are dropped):
  1. **one run per worktree** (two would overwrite the same `.ci-local/`): the second is refused
     with a message;
  2. **heavy runs share memory**: a run that runs vitest over packages, PostgreSQL, or the full CI
     takes `workers / (heavy runs going + 1)` workers (never below 1) when it starts. Light runs
     (docs, marketing-only) neither wait nor reduce anyone's share. An explicit
     `VITEST_MAX_WORKERS` or `GO_SHIP_LOCAL_VITEST_WORKERS` is used as it is.
- There is no global lock. A run already going keeps the workers it started with.

### The evidence

A scoped run writes `.ci-local/scoped-evidence.json` and `.ci-local/scoped-evidence.md` (paste
the `.md` into the PR). It records the commit (and the snapshot commit if uncommitted changes were
included), the base and merge base, every changed file, each selected scope with why and which
files, every check run with its result, time and test counts, and every check excluded with why.
Its verdict is PASS, FAIL or INCOMPLETE, and it always states that it is **not a full CI pass**.

## What each job covers

| Job          | What runs                                                                                                                                                                                                           | Needs                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `check`      | `pnpm typecheck`, `pnpm lint`, `pnpm test` (every unit test and every `*.db.test.ts` on PGlite), `pnpm --filter @go-ship/web build`                                                                                 | Node 22+, pnpm                                                    |
| `postgres`   | compile every sample; apply each migration twice and run its pgTAP + security suites (known-gap ledger matched exactly); Supabase security evidence; the C0 database tests (`.db.test.ts`) on PostgreSQL 16         | PostgreSQL 16 with pgTAP, `psql`                                  |
| `typescript` | generate every sample's TypeScript backend and run its suite on PostgreSQL; TypeScript security evidence; the six mutation checks (tenant leak, snapshot scope, capacity trigger, preconditions, target, isolation) | PostgreSQL 16                                                     |
| `laravel`    | create a Laravel 13 + Sanctum + Pest app; generate every sample's Laravel backend; migrate twice and run each Pest suite; the Laravel mutation checks; the r1 → r2 → r3 migration chain with rollback               | PostgreSQL 16; PHP 8.4, Composer 2, `psql` (or the job container) |

`--quick` runs `pnpm typecheck`, `pnpm lint` and vitest without `*.db.test.ts` files. It is for
fast feedback while you work, not before a push.

## The PostgreSQL test server

Chosen in this order:

1. **`GO_SHIP_LOCAL_PG_URL`**, e.g. `postgres://postgres:postgres@127.0.0.1:5432/postgres`: a
   server you run. It must be on this machine (any other host is refused). The runner creates and
   drops databases on it (`goship_test_*`, `sample_*` and the C0 tests' per-test databases), so
   never point it at a server whose data you care about.
2. **Docker** (when `docker info` works; the CLI is also found in Docker Desktop's install folder
   when it is not on PATH yet): `docker/test-postgres/compose.yml` builds `postgres:16` with
   `postgresql-16-pgtap` (the same packages GitHub installs) as the image
   `goship-ci-postgres:16`, publishes it on a free `127.0.0.1` port (or
   `GO_SHIP_LOCAL_PG_PORT`), keeps its data in tmpfs, and is removed with
   `docker compose down -v` after the run. The password `postgres` exists only in that container.
3. **Local binaries**: `PG_BIN`, or the newest `C:\Program Files\PostgreSQL\<n>\bin`. A throwaway
   cluster is created with `initdb` in the temp folder on a free port (trust auth, `127.0.0.1`
   only), then stopped and deleted. An installed PostgreSQL service and its data are never touched.

PostgreSQL 16 is required for parity (GitHub runs `postgres:16`). With another major version a
job is BLOCKED unless you pass `--pg-any`; the C0 tests then record that version
(`GO_SHIP_REQUIRE_PG`), and the result is not CI parity.

## The job container (tools this machine lacks)

When this machine lacks a job's tools (PHP 8.4 and Composer for `laravel`, `psql` for
`postgres`) and the test database runs in Docker, that job runs in a Linux container instead:
`docker/ci-job` (`goship-ci-job:local`) has what GitHub's runner gives the job — PHP 8.4 with
`pdo_pgsql`/`pgsql`, Composer 2, Node 22, pnpm (via corepack, version from `package.json`), `psql`
and bash. The runner:

1. builds the image (cached after the first run);
2. starts one container on the test database's Docker network, with the snapshot's files
   (`git archive` of the snapshot commit, LF) in `/ci` and `pnpm install --frozen-lockfile` run in
   it (Linux packages, not the Windows `node_modules`);
3. runs each of the job's `ci.yml` steps in it with `docker exec`, unchanged, with the job's
   database variables pointed at the server on that network (`postgres:5432`);
4. copies the job's security evidence out to `.ci-local/<job>-security-evidence.json` and removes
   the container.

Only download caches persist between runs, in the Docker volume `goship-ci-cache` (Composer,
pnpm store, corepack); no test data does. `docker volume rm goship-ci-cache` and
`docker image rm goship-ci-job:local goship-ci-postgres:16` remove everything.

## Installing the prerequisites (Windows)

| Tool                                                                                                | Install                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Node 22+ and pnpm 10                                                                                | `winget install OpenJS.NodeJS.LTS`, then `corepack enable`                                                                                                                                                                                                                           |
| Git for Windows (bash)                                                                              | `winget install Git.Git`                                                                                                                                                                                                                                                             |
| **Docker Desktop** (recommended: PostgreSQL 16 + pgTAP and the job container — nothing else needed) | `winget install Docker.DockerDesktop` (needs WSL 2 and virtualization: `wsl --install --no-distribution`, then a reboot)                                                                                                                                                             |
| or PostgreSQL 16 natively                                                                           | `winget install PostgreSQL.PostgreSQL.16`, or the EDB zip binaries with `PG_BIN` pointing at their `bin`. pgTAP: download the release from pgxn.org/dist/pgtap and copy `pgtap.control` and the generated `pgtap--<version>.sql` into `share\extension` (the extension is plain SQL) |
| PHP 8.4                                                                                             | `winget install PHP.PHP.8.4` (or the windows.php.net zip). In `php.ini` enable `extension=pdo_pgsql`, `pgsql`, `openssl`, `mbstring`, `fileinfo`, `curl`, `zip`                                                                                                                      |
| Composer 2                                                                                          | `winget install Composer.Composer` (or getcomposer.org)                                                                                                                                                                                                                              |

Check with `docker info`, `psql --version`, `php -m` (lists `pdo_pgsql`) and `composer --version`.

## Reading a failure

- `BLOCKED <job> … missing: …`: install what is named, or (PostgreSQL only) set
  `GO_SHIP_LOCAL_PG_URL` / `PG_BIN`. The run still exits nonzero.
- `FAIL <job> … <step>`: the step's output is in `.ci-local/<job>.log`, under `$ <script>`.
- `KNOWN GAP NO LONGER FAILS …` (postgres job): a documented policy gap now passes; update
  `packages/core/src/security/known-gaps.ts` (the ledger) and its audit doc, never the test.
- A mutation step that fails with "the tests do not protect it" means the suite still passed with
  the protection removed: a test lost its teeth.
- `local CI could not run: …` (exit 2): the runner itself could not start (no bash, git error,
  PostgreSQL failed to start); nothing was tested.

## Checking the security coverage

After a full run, `.ci-local/postgres.log` lists every `PASS <sample> (security.test, n
assertions)` and each `KNOWN GAP` line (the ledger: currently the two facility cases), and
`.ci-local/typescript.log` and `.ci-local/laravel.log` show every mutation step; each job's
security evidence is kept as `.ci-local/<job>-security-evidence.json`. Compare the summary with the latest GitHub
run of the same commit: per job, the same test files, the same number of tests and skips, every
mutation step run, and the same known gaps. Equal totals alone do not prove parity.

## Testing policy

- **While developing:** run the targeted tests for what you change (`npx vitest run <files>`, or
  `--only=<job>`), or `pnpm ci:local --scoped`.
- **Before opening a PR:** `pnpm ci:local --plan`, then the verification it names:
  - **scoped** (`pnpm ci:local --scoped`, verdict PASS) when the plan does not require the full CI;
  - **full** (`pnpm ci:local --full`, all four jobs PASS) when the plan requires it, or when the
    PR is one of the cases below whatever the plan says.
    A BLOCKED or skipped job, or an INCOMPLETE scoped run, is not verification.
- **The full CI is required for:**
  1. high-risk shared infrastructure: CI runner and workflow, Docker images, root and shared
     config, `vitest.config.ts`, the lockfile beyond a plainly explained dependency change;
  2. any change the classifier cannot place (unknown paths);
  3. security-sensitive changes: the compiler and generated backends, security evidence, the
     known-gap ledger, and any change to auth, access rules or tenant isolation even when it sits
     in a scoped area (say so in the PR and run `--full`);
  4. major integration milestones and releases (for example closing a C-track phase, M5, a launch);
  5. whenever the scoped checks are not enough for the risk: the author or reviewer may always ask
     for `--full`.
     The full CI is **not** the default for a marketing, docs or isolated API PR.
- **Before merging a PR:**
  1. Check out the exact candidate commit, integrated with the latest target `main`, in a clean
     verification checkout (a worktree).
  2. Run the required verification on it: `pnpm ci:local --scoped` (when the PR is correctly
     classified and the plan does not require full) or `pnpm ci:local --full`.
  3. Confirm nothing changed after that run: the PR head and `main` are still the commits tested.
  4. Write a short local verification report in the PR. For a scoped run, paste
     `.ci-local/scoped-evidence.md`: commit, changed files, scope and why, checks run with results,
     checks excluded with why, and the MANUAL browser result. For a full run: the commit, the base
     `main`, and each job's result and counts.
  5. Merge only after the owner approves.
- A scoped PASS counts **only** for a correctly classified PR, and is reported as "scoped
  verification", **never** as a full CI pass. If a reviewer finds the scope wrong (a path in the
  wrong scope, a missed consumer), fix the rule in `scope-areas.ts` with a test, and the PR needs
  the verification of the corrected plan.
- A passing run from an older commit never counts for a newer one.
- **GitHub Actions** (`workflow_dispatch` on ci.yml) runs only when the owner explicitly asks for
  an independent hosted run. Never start it routinely.

When a hosted run is worth asking for: anything that differs between machines, such as
Linux-only behaviour, a GitHub-side setting, the composer/npm registries at that moment, or a job
this machine reports as BLOCKED.

## Windows troubleshooting

- `bash not found`: install Git for Windows, or set `GO_SHIP_BASH` to its `bin\bash.exe`. The
  `C:\Windows\System32\bash.exe` stub (WSL) is never used.
- Many unrelated tests time out at once (5 s, 60 s): the machine is short of memory. Check the
  `vitest workers:` line; lower it with `GO_SHIP_LOCAL_VITEST_WORKERS` and close heavy apps.
- Odd failures only on Windows: they must not come from line endings, because the snapshot is LF.
  Run with `--keep` and look in the snapshot folder printed at the start.
- `initdb` errors: the temp folder path must be writable; set `TEMP` to a short path.
- Docker `--wait` timeout: start Docker Desktop first; `docker compose -p goship-ci-<pid> down -v`
  removes a database container left by a killed run (Ctrl+C cleans up by itself), and
  `docker rm -f goship-ci-job-<pid>` a job container.
- "Docker Desktop is unable to start" / "virtualization not detected": a reboot is pending after
  the install (WSL's Virtual Machine Platform), or virtualization is off in the BIOS/UEFI.
- A stale snapshot after a crash: `git worktree prune`.
