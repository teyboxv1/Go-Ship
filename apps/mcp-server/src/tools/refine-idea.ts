import { refineIdea, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerRefineIdea = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'refine_idea',
    {
      title: 'Refine my idea',
      description:
        'Module 01 → 02. Only when the user explicitly chooses to refine their idea: finalizes input and starts Grill Up. Then call grill_round.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, refineIdea, args),
  );
