# ADR 001 — Monorepo with strict layers, MCP before UI

**Status:** accepted

## Decision

- pnpm workspace monorepo: `apps/{web,mcp-server}` + `packages/{schemas,core,ai,db,content,services,config}`.
- Dependency direction `schemas ← core ← services ← apps`; `ai`, `db`, `content` used only by `services`. Enforced by ESLint `no-restricted-imports` in `eslint.config.mjs`.
- Internal packages export TypeScript source directly (no build step); Next.js uses `transpilePackages`, the MCP server runs with `tsx`.
- SQLite via Node's built-in `node:sqlite` for the prototype (no native build, one file shared by MCP server and web).
- AI provider is swappable: `GO_SHIP_AI_PROVIDER=fake` (deterministic, offline, used in tests) or `anthropic` (Claude API with structured outputs).
- The MCP server is built first and used to verify the full engine before web screens are added.

## Consequences

- Turborepo was deferred: with no build step, `pnpm -r` is enough. Add it when build caching matters.
- `node:sqlite` is marked experimental in Node 22 (prints a warning). Revisit at MVP (Postgres/Supabase) — only `packages/db` changes.
