import { selectTool, SelectToolInputSchema, type ServiceContext } from '@go-ship/services';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerSelectTool = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'select_tool',
    {
      title: 'Select AI coding tool',
      description: "Stage 3. Save the user's chosen AI coding tool (any id from recommend_tool).",
      inputSchema: SelectToolInputSchema.shape,
    },
    (args) => runTool(ctx, selectTool, args),
  );
