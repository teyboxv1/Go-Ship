# C0 task 7 — PGlite SQL gate: feasibility check

Date: 2026-12-04 · Branch `c0-containment` · Decision §10.1(a): gate in the MCP server only, after this check.

## Verdict

**Not added to `packages/services` in C0.** The gate keeps running in tests and CI only
(`compile/compile.db.test.ts` and the new C0 `*.db.test.ts` suites, plus the Postgres 16 CI jobs).
No dependency changed. Services do not run the gate, so no revision is marked
`artifacts_validated` (that status arrives with the C1 status model; C0 has no schema change).

The blocker is memory, not correctness: every sample migrates and its pgTAP suite runs on PGlite,
but one gate run costs about half a gigabyte of resident memory, which is not acceptable inside a
user's MCP server process without the isolation work below.

## Measurements (this machine, Node 24.18, Windows 11, PGlite 0.5.13 + btree_gist)

One fresh in-memory database per sample, as the gate would run it:

| Sample | `PGlite.create` | shims + migration + pgTAP | RSS growth (cumulative) |
| --- | --- | --- | --- |
| barber | 1231 ms (first, cold) | 114 ms | +562 MB |
| travel | 898 ms | 46 ms | +605 MB |
| perfume | 838 ms | 66 ms | +606 MB |
| marketplace | 839 ms | 49 ms | +409 MB (after GC) |
| coffee | 815 ms | 50 ms | +625 MB |
| clinic | 862 ms | 83 ms | +638 MB |

- **Time:** ~0.85 s to create a database (the cold first one 1.2 s), < 0.12 s for the SQL. Within
  the plan's 1–3 s estimate and a 10 s timeout.
- **Memory:** 400–640 MB RSS while an instance is alive; it is released only partly after
  `close()`. This is the deciding number.
- **Package size:** `@electric-sql/pglite` is 26 MB on disk (`pglite.wasm` 9.1 MB, `pglite.data`
  6.2 MB, `initdb.wasm` 0.3 MB, extension tarballs). Nothing would reach the client bundle; the
  web server output and the MCP package would each grow by about 26 MB.

## The checklist from the plan

| Item | Finding |
| --- | --- |
| Runtimes | Root `engines` is `node >=22.5`; the MCP server and the Next.js `nodejs` runtime qualify. Never the Edge runtime. |
| Next.js | `apps/web/next.config.ts` lists only `@anthropic-ai/sdk` in `serverExternalPackages`; PGlite would have to be added so its WASM and data files resolve from `node_modules`. Not done (gate not added). |
| Bundle impact | ~26 MB server-side per app that ships it; 0 client-side. |
| WASM start-up | 0.8–1.2 s per fresh database. A lazily created instance could be reused only by resetting the schema between runs, which weakens isolation. |
| Memory / time limits | Time is fine. Memory is not: one run ≈ 0.4–0.6 GB RSS. Running it in the user's MCP server needs a child process (or worker) with a memory cap that is killed after each run, so the server itself never holds the heap. That is new process-management code and was out of C0's half-day budget. |
| Caching | By `basis` (C0); not needed until the gate exists in services. |
| Isolation | A fresh in-memory database per run; no `COPY … PROGRAM`, `lo_import` or network from SQL; no shared state. Fine. |
| Postgres 16 differences | Single connection (no concurrency evidence), shims for `auth.*` and the API roles, `btree_gist` loaded explicitly. The Postgres 16 CI jobs stay the real check. |

## What it would take (for C1, not C0)

1. Run the gate in a child process (`node:child_process.fork` with `--max-old-space-size`, plus an
   RSS watchdog) from the MCP server only; the web app keeps `not_validated`.
2. One run at a time per process, queued; 10 s timeout; a run that exceeds a limit is
   `not_validated`, never `failed` and never a crash.
3. Cache by basis so a contract is gated once.
4. Ask the user before adding the dependency to `packages/services` (CLAUDE.md: no new dependency
   without asking).
