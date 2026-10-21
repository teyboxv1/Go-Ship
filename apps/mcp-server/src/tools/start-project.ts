import { startProject, type ServiceContext } from '@go-ship/services';
import { StartProjectInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerStartProject = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'start_project',
    {
      title: 'Start project',
      description:
        'Module 01. Create a project from the first chat message (text and/or attachmentIds). Optional projectType (website | web-application) and language (en | ar). Then call analyze_project — do NOT ask requirement questions yet.',
      inputSchema: StartProjectInputSchema.shape,
    },
    (args) => runTool(ctx, startProject, args),
  );
