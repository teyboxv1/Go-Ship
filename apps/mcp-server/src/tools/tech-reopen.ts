import { techReopen, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerTechReopen = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'tech_reopen',
    {
      title: 'Tech Grill: back to questions',
      description:
        'Stage 3. The user chose "Back to Questions": allow more optional questions; the stack must be re-confirmed.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, techReopen, args),
  );
