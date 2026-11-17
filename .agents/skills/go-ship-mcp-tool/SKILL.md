---
name: go-ship-mcp-tool
description: How to add or change a Go Ship MCP server tool or resource, including schemas, error mapping and contract tests. Use for any work in apps/mcp-server.
---

# MCP tools

A tool file in `apps/mcp-server/src/tools/<tool-name>.ts` contains only:

1. Name (snake_case verb_noun) + one-sentence description written for an LLM caller.
2. Input schema imported from `packages/schemas` (never redefined here).
3. Handler: parse input → call one service → map result to MCP content. No business logic.
4. Error mapping: domain errors → clear MCP error messages (what failed, what to fix). Never return partial success silently.

Register it in `src/tools/index.ts`. Resources (`project://{id}/...`) live in `src/resources/`.

Every tool needs a contract test in `apps/mcp-server/test/` using a scripted MCP client:

- valid input → expected shape
- invalid input → validation error
- unknown project → not-found error
- for `create_project`: round-trip `get_raw_input` returns byte-identical text (long, RTL/Arabic, emoji, lists).

Manually verify with MCP Inspector before marking done. Every call must write to the event log.
