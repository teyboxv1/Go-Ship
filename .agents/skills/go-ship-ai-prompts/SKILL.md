---
name: go-ship-ai-prompts
description: Rules for writing and changing Go Ship LLM prompt templates and parsing their outputs. Use when touching packages/ai.
---

# AI prompts

- One prompt per file: `packages/ai/prompts/<task>.md` with sections: Role, Context (injected vars), Task, Rules, Output format.
- Output is always JSON matching a Zod schema in `packages/schemas`; parse + validate; on failure retry once with the validation error, then return a typed error.
- Mark every extracted fact `source: "user" | "inferred"`. Never present guesses as user statements.
- Never truncate user input; chunk if too long.
- Keep variables explicit (`{{idea_text}}`); no string building in TS beyond filling the template.
- Each prompt has fixture tests in `tests/fixtures/sample-ideas` (short/vague, long, non-English, contradictory).
- Log model, tokens, latency and raw response for every call.
