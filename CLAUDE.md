# Go Ship — rules for AI coding sessions

Read `docs/PLAN.md` (section "Codebase Architecture & Rules") before writing code.

Non-negotiable:

1. UI and logic are never mixed. `apps/web` components are presentational; logic lives in `packages/core` (pure) and `packages/services` (orchestration).
2. Dependency direction: `schemas ← core ← services ← (apps/web api routes | apps/mcp-server)`. Only `packages/db` touches the DB; only `packages/ai` calls the LLM.
3. All data shapes come from `packages/schemas` (Zod). Parse every external input at the boundary.
4. Prompts are `.md` files in `packages/ai/prompts`; questions/tool profiles/templates are data in `packages/content`.
5. TypeScript strict, no `any`, small single-purpose files, tests next to code.
6. Raw user input is stored verbatim and never mutated.

Skills: use `go-ship-architecture` for any new/moved file, `go-ship-feature` for new features, `go-ship-mcp-tool` for MCP tools, `go-ship-grill-up` for Grill Up, `go-ship-ai-prompts` for LLM prompts, and run `go-ship-review` before every commit.
