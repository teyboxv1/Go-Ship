# Local-first testing (`pnpm ci:local`)

Backend-engine verification is local by default (owner decision, 2026-12-13): the full CI runs on
your own machine. GitHub Actions runs only when the owner asks for an independent hosted run
(`workflow_dispatch`); it is never part of routine development.

```powershell
pnpm ci:local            # = --full: every GitHub CI job, exactly as ci.yml runs it
pnpm ci:local --quick    # typecheck, lint, unit tests (no database server) — about a minute
```

Other options: `--only=check,typescript` (a subset of jobs), `--pg-any` (allow a PostgreSQL other
than 16, which is **not** parity), `--keep` (keep the snapshot folder for debugging).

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
  `--only=<job>`).
- **Before opening a PR:** `pnpm ci:local --full`. All four jobs must be PASS. A BLOCKED or
  skipped job is not full verification.
- **Before merging a PR:**
  1. Check out the exact candidate commit, integrated with the latest target `main`, in a clean
     verification checkout.
  2. Run `pnpm ci:local --full` on it.
  3. Confirm nothing changed after that run: the PR head and `main` are still the commits tested.
  4. Write a short local verification report: the commit, the base `main`, and each job's result
     and counts.
  5. Merge only after the owner approves.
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
