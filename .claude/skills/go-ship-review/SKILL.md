---
name: go-ship-review
description: Pre-commit self-review checklist for Go Ship changes. Run before every commit.
---

# Review checklist

- [ ] Every new file is in the correct layer/folder (see `go-ship-architecture`).
- [ ] No UI file contains business logic; no logic file imports UI.
- [ ] No forbidden imports (boundary lint passes).
- [ ] Data shapes come from `packages/schemas`; external input is parsed.
- [ ] No `any`, no inline prompt strings, no hard-coded content that belongs in `packages/content`.
- [ ] Files/functions within size guidance; names follow conventions.
- [ ] Tests added at the right level; loading/empty/error/success states covered for UI.
- [ ] Raw user input never mutated or truncated.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` pass.
- [ ] Docs/ADR updated if behavior or structure changed.
