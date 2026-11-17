import { checkBackend, type ServiceContext } from '@go-ship/services';
import { CheckBackendInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerCheckBackend = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'check_backend',
    {
      title: 'Check a backend phase',
      description:
        'Phase 2. After the user built a backend phase: read their project folder (projectRoot, absolute path, read-only) and check it against the Backend Contract — generated migration and tests in place, row-level security never turned off, no secret keys in frontend code, TODO business rules finished, no string-built SQL, Edge Functions for server-only operations, services calling the real backend with idempotency keys. Ask the user to run "supabase test db" and pass its full output as testOutput: without it the tests are "not_verified" and the phase cannot pass. Statuses: passed, failed, warning, not_applicable, not_verified. Show check.summary, the failed and not_verified items, then check.fixPrompt (or the next backend phase when it passed).',
      inputSchema: CheckBackendInputSchema.shape,
    },
    (args) => runTool(ctx, checkBackend, args),
  );
