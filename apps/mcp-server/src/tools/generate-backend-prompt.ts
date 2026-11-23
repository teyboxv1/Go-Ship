import {
  generateBackendPack,
  PlanBackendInputSchema,
  type ServiceContext,
} from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGenerateBackendPrompt = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'generate_backend_prompt',
    {
      title: 'Backend: generate prompts and files',
      description:
        "Phase 2. The backend pack for the chosen stack (stack.label): files (Supabase: migration + pgTAP tests; TypeScript: server/, Drizzle migration, Vitest tests; Laravel: app/GoShip, migrations, Pest tests \u2014 plus docs/backend-contract.md, docs/openapi.json and the stack's agent skills) and the backend phases to paste one at a time, ending with an optional deploy phase (hosting, env vars, migrations, secrets, health check). If `blocked` is not empty, show those failed checks and stop \u2014 no phases are made until they are fixed. Otherwise offer to write the files into the user's project (Claude Code / Cursor / Codex) or tell them where to put them, then give phase 1. After each phase, ask the user to run stack.testCommand and share the full output.",
      inputSchema: PlanBackendInputSchema.shape,
    },
    (args) => runTool(ctx, generateBackendPack, args),
  );
