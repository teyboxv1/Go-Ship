import { addMessage, type ServiceContext } from '@go-ship/services';
import { AddMessageInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerAddMessage = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'add_message',
    {
      title: 'Add more details',
      description:
        'Module 01 "Add More Details": add another user message to the same project conversation, then call analyze_project.',
      inputSchema: AddMessageInputSchema.shape,
    },
    (args) => runTool(ctx, addMessage, args),
  );
