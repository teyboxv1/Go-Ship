---
name: go-ship-feature
description: Step-by-step order for adding a Go Ship feature end-to-end across schemas, core, services, API/MCP and UI. Use when implementing any new capability.
---

# Adding a feature (always in this order)

1. **Spec** — confirm the stage requirement in `docs/`; list inputs, outputs, states, acceptance criteria.
2. **Schema** — add Zod schemas + types in `packages/schemas`. Export from `index.ts`.
3. **Core** — pure functions in `packages/core` + unit tests (happy path, edge cases, invalid input).
4. **Data/AI** — repo methods in `packages/db`, prompt `.md` + parser in `packages/ai`, content in `packages/content` if needed.
5. **Service** — use-case in `packages/services` orchestrating the above; integration test with fake AI + test DB.
6. **Edges** — MCP tool (see `go-ship-mcp-tool`) and API route, both thin.
7. **UI** — `features/<name>/hooks` (calls api-client) → `containers` → presentational `components`. Cover loading, empty, error, success states.
8. **Verify** — run typecheck, lint, tests; run `go-ship-review`.

Never start with UI. MCP must work before the web screen is built.
