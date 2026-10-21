import { getConversation, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGetConversation = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'get_conversation',
    {
      title: 'Get conversation',
      description: 'Messages (verbatim), link analysis status and attachments of a project.',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, getConversation, args),
  );
