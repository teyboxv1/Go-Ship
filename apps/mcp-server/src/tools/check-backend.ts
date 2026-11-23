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
        "Phase 2. After the user built a backend phase: read their project folder (projectRoot, absolute path, read-only) and check it against the Backend Contract for the chosen stack \u2014 generated migration, runtime and tests in place and unchanged, access rules never turned off (row-level security, policies, query scopes), no secrets in frontend code, TODO business rules finished, no string-built SQL, server-only operations kept on the server, frontend services calling the real backend. Ask the user to run the stack's test command (Supabase: \"supabase test db\"; TypeScript: \"npx vitest run tests\"; Laravel: \"./vendor/bin/pest --log-junit pest-results.xml\" or \"php artisan test\") and pass its full output (TAP, Vitest or Pest output, or a JUnit XML report) as testOutput: without it the tests are \"not_verified\" and the phase cannot pass. Statuses: passed, failed, warning, not_applicable, not_verified. Show check.summary, the failed and not_verified items, then check.fixPrompt (or the next backend phase when it passed).",
      inputSchema: CheckBackendInputSchema.shape,
    },
    (args) => runTool(ctx, checkBackend, args),
  );
