import { createProject, type ServiceContext } from '@go-ship/services';
import { ProjectInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerCreateProject = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'create_project',
    {
      title: 'Create project',
      description:
        "Stage 1. Create a Go Ship project from the user's idea. The idea text is stored exactly as given. Returns the project with its id.",
      inputSchema: ProjectInputSchema.shape,
    },
    (args) => runTool(ctx, createProject, args),
  );
