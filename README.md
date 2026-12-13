# Go Ship

AI product-planning platform: **Idea → Requirements Discovery (Grill Up) → tool-optimized frontend implementation prompt.**

See [`docs/PLAN.md`](docs/PLAN.md) for the staged plan and architecture rules, and [`CLAUDE.md`](CLAUDE.md) for coding rules.

## Quick start

```bash
pnpm install
cp .env.example .env          # add ANTHROPIC_API_KEY — Go Ship needs AI (no offline mode)
pnpm check                    # typecheck + lint (incl. layer boundaries) + tests
pnpm ci:local                 # the full CI on this machine, before every PR and merge (docs/local-testing.md)
pnpm dev                      # web app on http://localhost:3000 (sign in with any email + name)
pnpm mcp                      # MCP server on stdio
```

Requires Node ≥ 22.5 and pnpm 10.

## The website flow

Every project shows a step bar: **Idea · Grill Up · Tech · Design · Prompt · Build**. Opening a project from the list goes to its **project home** (status of each step, “View my prompt”).

- **Grill Up** — one question at a time; tap an answer to send it (the first is the recommendation). After the stack is confirmed it stays readable, not editable.
- **Tech** and **Design** — each on its own screen.
- **Prompt** — “Start here” copies the next phase into your tool; tick phases as done; the raw prompt, full prompt and project files are folded away. Length warnings and spec gaps show as notes.
- **Build checks** run only through Claude + the MCP server (they read your project folder); the website explains how to connect it.

## Use Go Ship through MCP (Stage 0.5)

Add this to Claude Desktop's `claude_desktop_config.json` (or `.mcp.json` for Claude Code), with your own absolute path:

```json
{
  "mcpServers": {
    "go-ship": {
      "command": "npx",
      "args": ["tsx", "/ABSOLUTE/PATH/Go-Ship/apps/mcp-server/src/main.ts"],
      "env": { "GO_SHIP_AI_PROVIDER": "anthropic", "ANTHROPIC_API_KEY": "sk-ant-..." }
    }
  }
}
```

AI options (`GO_SHIP_AI_PROVIDER`):

- **`host` — no API key needed (recommended for MCP).** The assistant you are talking to (Claude Code / Claude Desktop) does Go Ship's AI steps: when a tool needs AI it returns the prompt and JSON schema, the assistant answers with `provide_ai_result` and repeats the call. Use `"env": { "GO_SHIP_AI_PROVIDER": "host" }`.
- **`anthropic`** — Go Ship calls the Claude API itself (`ANTHROPIC_API_KEY`). Chosen automatically when a key is set and no provider is given.
- No provider and no key → every AI step stops with **“AI is not configured”** (the app shows a red banner). Go Ship never produces fake output; the offline stand-in client exists only inside automated tests.

The website cannot use `host` (there is no assistant); give it `ANTHROPIC_API_KEY` in `apps/web/.env.local` for real AI.

Then ask Claude: _"Use Go Ship to plan my idea: …"_.
To try tools by hand: `pnpm --filter @go-ship/mcp-server inspect` (MCP Inspector).

| Tool                                                                                                                                       | Stage                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `start_project`, `add_message`, `analyze_project`, `get_conversation`, `refine_idea`, `list_projects`                                      | 1 — Input                                                                                           |
| `extract_blueprint`, `confirm_blueprint`, `get_blueprint`                                                                                  | 1 — AI Understanding & confirmation                                                                 |
| `grill_round`, `grill_answer_round`, `grill_edit_answer`, `edit_blueprint`, `continue_to_tech_stack`, `get_product_blueprint`              | 2 — Grill Up                                                                                        |
| `tech_state`, `tech_answer`, `tech_continue`, `tech_reopen`, `tech_set_detail`, `tech_customize`, `tech_accept`, `get_technical_blueprint` | 3 — Tech Grill                                                                                      |
| `design_options`, `choose_design`                                                                                                          | Design Direction (style, palette, fonts)                                                            |
| `generate_prompt`, `export_project_files`, `follow_up`, `list_follow_ups`                                                                  | 4 — Prompt, project files, iteration                                                                |
| `check_build`, `list_build_checks`                                                                                                         | 5 — Build-check loop: read the project folder after each phase, get findings + the exact fix prompt |
| `provide_ai_result`                                                                                                                        | Host mode (assistant answers AI steps)                                                              |
| `recommend_tool`, `select_tool`                                                                                                            | Legacy tool selection                                                                               |

Build checks read your project folder (read-only, no `node_modules`/`.env`/builds, symlinks never followed) and only run through the local MCP server. Optionally limit readable folders with `GO_SHIP_ALLOWED_ROOTS=/home/me/code:/work`.

Resources: `project://{id}/blueprint`, `project://{id}/raw-input`, `project://{id}/log`.

## Layout

```
apps/web            Next.js — presentation only (features/{components,containers,hooks})
apps/mcp-server     thin MCP wrapper over services
packages/schemas    Zod schemas = single source of truth for data shapes
packages/core       pure business rules (no I/O)
packages/services   use-cases: wire core + ai + db + content
packages/ai         Claude + host clients, prompts/*.md (fake client: tests only)
packages/db         SQLite repositories + migrations
packages/content    question bank, tool profiles, design data (data)
tests/fixtures      sample ideas used by integrity + end-to-end tests
```

## Third-party data

Design Direction uses design data (product types, color palettes, UI styles, font pairings, UX rules) adapted from
[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — MIT License, Copyright (c) 2024 Next Level Builder.
The license is kept at `packages/content/src/design/LICENSE-ui-ux-pro-max.txt`. Re-import with
`node scripts/design-data/import-ui-ux-pro-max.mjs <path-to-its-data-folder>`.
Go Ship additions: WCAG AA contrast enforcement, dark-mode palettes, Arabic font pairing for RTL, matching on the
user's own look & feel words, and a per-project UI/UX skill file exported for the user's AI coding tool.
