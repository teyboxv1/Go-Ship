import { listBuildChecks, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerListBuildChecks = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'list_build_checks',
    {
      title: 'Build check history',
      description: 'All build checks of a project (oldest first) and the last phase that passed.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, listBuildChecks, args),
  );
