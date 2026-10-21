---
name: go-ship-architecture
description: Go Ship file structure, layering and dependency rules. Use before creating, moving or importing any file in the Go Ship codebase.
---

# Go Ship architecture

Before writing a file, answer: **which layer owns this?**

| It is…                                     | It goes in                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| A data shape / validation                  | `packages/schemas/src/<domain>.schema.ts`                                        |
| Pure business rule (no I/O)                | `packages/core/src/<domain>/`                                                    |
| A use-case combining rules + AI + DB       | `packages/services/src/<name>.service.ts`                                        |
| LLM call, prompt template, output parsing  | `packages/ai/` (prompts as `.md` in `prompts/`)                                  |
| Database read/write                        | `packages/db/src/repos/<entity>.repo.ts`                                         |
| Questions, tool profiles, templates (data) | `packages/content/`                                                              |
| HTTP endpoint                              | `apps/web/src/app/api/.../route.ts` — validate → service → respond, nothing else |
| MCP tool                                   | `apps/mcp-server/src/tools/<tool>.ts` — validate → service → respond             |
| Visual element, no domain knowledge        | `apps/web/src/components/ui/`                                                    |
| Feature UI                                 | `apps/web/src/features/<feature>/{components,containers,hooks}`                  |

Allowed imports: `schemas ← core ← services ← apps`. `ai`, `db`, `content` are used only by `services`.
Forbidden:

- Components importing services, db, ai, or containing `if` rules about the domain.
- `core` doing I/O, reading env, or calling `Date.now()`/random without injection.
- Deep imports into another feature (use its `index.ts`).
- Inline prompt strings in TS code.

Naming: kebab-case files; `*.schema.ts`, `*.service.ts`, `*.repo.ts`, `*.test.ts` beside the file; `useX` hooks; PascalCase components.
Size: aim ≤200 lines/file, ≤40 lines/function; split otherwise.
If a rule must be broken, write an ADR in `docs/adr/` first.
