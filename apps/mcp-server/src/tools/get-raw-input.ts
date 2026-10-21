import { getRawInput, type ServiceContext } from '@go-ship/services';
import { ProjectIdInputSchema } from '@go-ship/schemas';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runTool } from './run';

export const registerGetRawInput = (server: McpServer, ctx: ServiceContext) =>
  server.registerTool(
    'get_raw_input',
    {
      title: 'Get raw input',
      description: 'Return the project input exactly as submitted (integrity check).',
      inputSchema: ProjectIdInputSchema.shape,
    },
    (args) => runTool(ctx, getRawInput, args),
  );
