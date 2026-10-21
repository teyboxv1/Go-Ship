import { getBlueprint, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGetBlueprint = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'get_blueprint',
    {
      title: 'Get Blueprint',
      description:
        'Current Blueprint, version history, completeness, Grill Up coverage and answers.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, getBlueprint, args),
  );
