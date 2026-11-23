import {
  chooseBackendStack,
  ChooseBackendStackInputSchema,
  type ServiceContext,
} from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerChooseBackendStack = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'choose_backend_stack',
    {
      title: 'Backend: change the stack (technical users)',
      description:
        'Phase 2. Only when a technical user asks for a different backend stack than Go Ship picked (backend_plan shows pack.stack.options and canChange): records their choice (supabase, typescript or laravel) as a Technical Blueprint user decision. Never offer it to non-technical users — Go Ship picks for them. Then call backend_plan again; the new plan names the new stack and its reasons.',
      inputSchema: ChooseBackendStackInputSchema.shape,
    },
    (args) => runTool(ctx, chooseBackendStack, args),
  );
