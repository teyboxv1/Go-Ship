import { listFollowUps, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerListFollowUps = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'list_follow_ups',
    {
      title: 'Iterate: follow-up history',
      description: 'All follow-up prompts for a project, oldest first.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, listFollowUps, args),
  );
