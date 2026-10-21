import { listProjects, type ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerListProjects = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description: 'List all Go Ship projects, newest first.',
      inputSchema: {},
    },
    () => runTool(ctx, (c) => listProjects(c), {}),
  );
