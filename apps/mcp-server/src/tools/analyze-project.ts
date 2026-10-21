import { analyzeProject, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerAnalyzeProject = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'analyze_project',
    {
      title: 'Analyze input',
      description:
        'Module 01. Analyze all messages, links and attachments in the background; returns a short acknowledgment to show the user, plus the updated understanding. Then offer: Refine my idea (refine_idea) or Add more details (add_message).',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, analyzeProject, args),
  );
