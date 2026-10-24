import { continueToTechStack, type ServiceContext } from '@go-ship/services';
import { ContinueInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerContinueToTechStack = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'continue_to_tech_stack',
    {
      title: 'Grill Up: continue to Tech Stack',
      description:
        'Stage 2 → 3. Only when the USER chooses "Continue to Tech Stack". Fails while critical gaps remain unless the user explicitly accepts them (acknowledge=true). Returns the structured Product Blueprint for Module 03.',
      inputSchema: ContinueInputSchema.shape,
    },
    (args) => runTool(ctx, continueToTechStack, args),
  );
