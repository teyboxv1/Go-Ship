# Go Ship

AI product-planning platform: **Idea → Requirements Discovery (Grill Up) → tool-optimized frontend implementation prompt.**

See [`docs/PLAN.md`](docs/PLAN.md) for the staged plan and architecture rules, and [`CLAUDE.md`](CLAUDE.md) for coding rules.

## Quick start

```bash
pnpm install
cp .env.example .env          # optional — defaults work offline
pnpm check                    # typecheck + lint (incl. layer boundaries) + tests
pnpm dev                      # web app on http://localhost:3000 (sign in with any email + name)
pnpm mcp                      # MCP server on stdio
```

Requires Node ≥ 22.5 and pnpm 10.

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

Leave out the `env` block to use the offline fake AI. Then ask Claude: _"Use Go Ship to plan my idea: …"_.
To try tools by hand: `pnpm --filter @go-ship/mcp-server inspect` (MCP Inspector).

| Tool                                                                                                  | Stage                               |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `start_project`, `add_message`, `analyze_project`, `get_conversation`, `refine_idea`, `list_projects` | 1 — Input                           |
| `extract_blueprint`, `confirm_blueprint`, `get_blueprint`                                             | 1 — AI Understanding & confirmation |
| `grill_round`, `grill_answer_round`, `grill_edit_answer`                                              | 2 — Grill Up (rounds)               |
| `recommend_tool`, `select_tool`                                                                       | 3 — Tool selection                  |
| `generate_prompt`                                                                                     | 4 — Prompt                          |

Resources: `project://{id}/blueprint`, `project://{id}/raw-input`, `project://{id}/log`.

## Layout

```
apps/web            Next.js — presentation only (features/{components,containers,hooks})
apps/mcp-server     thin MCP wrapper over services
packages/schemas    Zod schemas = single source of truth for data shapes
packages/core       pure business rules (no I/O)
packages/services   use-cases: wire core + ai + db + content
packages/ai         Claude client, fake client, prompts/*.md
packages/db         SQLite repositories + migrations
packages/content    question bank, tool profiles (data)
tests/fixtures      sample ideas used by integrity + end-to-end tests
```
